import type { Song } from '@/domain/entities/Song';
import { integrationProvenance } from '@/domain/identity/Provenance';
import { mmkv } from '@/state/mmkvStorage';
import { lookupListenBrainzMetadata } from '@/providers/integration/listenbrainz/metadata';
import { currentMusicbrainzClient } from './musicbrainz';
import { resolveMusicIdentity } from './musicIdentityResolver';

jest.mock('@/state/mmkvStorage', () => ({
  mmkv: {
    getString: jest.fn(),
    set: jest.fn(),
    remove: jest.fn(),
  },
}));
jest.mock('./musicbrainz', () => ({ currentMusicbrainzClient: jest.fn() }));
jest.mock('@/providers/integration/listenbrainz/metadata', () => ({
  lookupListenBrainzMetadata: jest.fn(),
}));
jest.mock('@/state/redux/store', () => ({
  __esModule: true,
  default: { getState: () => ({ servers: { activeServerId: null }, listenbrainz: { byServer: {} } }) },
}));
jest.mock('@/state/credentialCache', () => ({ getCredentials: jest.fn(() => ({ })) }));
jest.mock('@/state/redux/selectors/listenbrainzSelectors', () => ({
  listenBrainzCredentialScope: (serverId: string) => ({ kind: 'integration', providerId: `listenbrainz:${serverId}` }),
}));

const song = {
  localId: 'local:song:ext:deezer:one',
  nativeId: 'one',
  provenance: integrationProvenance('deezer'),
  externalIds: {},
  title: 'Esibizionista',
  artist: { name: 'Annalisa', externalIds: {}, localId: 'artist', nativeId: 'artist', cover: { kind: 'none' } },
  album: { title: 'E polo', externalIds: {}, localId: 'album', nativeId: 'album', cover: { kind: 'none' } },
  cover: { kind: 'none' },
  durationSeconds: 209,
  contentKind: 'preview',
  genres: [],
} as unknown as Song;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(mmkv.getString).mockReturnValue(undefined);
});

it('uses a persisted identity cache before live providers', async () => {
  const cachedSong = { ...song, title: 'Cached song', localId: 'cached-song' } as Song;
  const raw = JSON.stringify({
    expiresAt: Date.now() + 60_000,
    value: { artistMbid: '860b2707-6153-4e3a-aa57-74d2b42c55b5', confidence: 'cache' },
  });
  jest.mocked(mmkv.getString).mockReturnValue(raw);

  await expect(resolveMusicIdentity(cachedSong, new AbortController().signal)).resolves.toEqual({
    artistMbid: '860b2707-6153-4e3a-aa57-74d2b42c55b5',
    confidence: 'cache',
  });
  expect(currentMusicbrainzClient).not.toHaveBeenCalled();
  expect(lookupListenBrainzMetadata).not.toHaveBeenCalled();
});

it('falls back to ListenBrainz metadata after a MusicBrainz 503', async () => {
  const fallbackSong = { ...song, title: 'Esibizionista', localId: 'fallback-song' } as Song;
  jest.mocked(currentMusicbrainzClient).mockReturnValue({
    searchRecordingCredit: jest.fn().mockRejectedValue(new Error('MusicBrainz 503')),
  } as any);
  jest.mocked(lookupListenBrainzMetadata).mockResolvedValue({
    recordingMbid: '11111111-1111-4111-8111-111111111111',
    artistMbids: ['860b2707-6153-4e3a-aa57-74d2b42c55b5'],
    artistCreditName: 'Annalisa',
    recordingName: 'Esibizionista',
  });

  await expect(resolveMusicIdentity(fallbackSong, new AbortController().signal, undefined, {
    username: 'listener',
    token: 'secret',
    metadataLookupEnabled: true,
  })).resolves.toEqual({
    recordingMbid: '11111111-1111-4111-8111-111111111111',
    artistMbid: '860b2707-6153-4e3a-aa57-74d2b42c55b5',
    confidence: 'listenbrainz',
  });
  expect(lookupListenBrainzMetadata).toHaveBeenCalledWith(
    expect.objectContaining({ token: 'secret', metadataLookupEnabled: true }),
    expect.objectContaining({ title: 'Esibizionista', artist: 'Annalisa' }),
    expect.anything(),
  );
  expect(mmkv.set).toHaveBeenCalled();
});

it('does not treat a 503 as a negative persistent identity result', async () => {
  const unavailableSong = { ...song, title: 'Esibizionista unavailable', localId: 'unavailable-song' } as Song;
  jest.mocked(currentMusicbrainzClient).mockReturnValue({
    searchRecordingCredit: jest.fn().mockRejectedValue(new Error('MusicBrainz 503')),
  } as any);

  await expect(resolveMusicIdentity(unavailableSong, new AbortController().signal)).resolves.toBeNull();
  expect(mmkv.set).not.toHaveBeenCalled();
});

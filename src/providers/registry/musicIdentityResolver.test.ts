import type { Song } from '@/domain/entities/Song';
import { integrationProvenance } from '@/domain/identity/Provenance';
import { mmkv } from '@/state/mmkvStorage';
import { lookupListenBrainzMetadata } from '@/providers/integration/listenbrainz/metadata';
import * as musicbrainz from '@/providers/integration/musicbrainz';
import { currentMusicbrainzClient } from './musicbrainz';
import { resolveMusicIdentity } from './musicIdentityResolver';
import { getCredentials } from '@/state/credentialCache';
import type { PerServerListenBrainzState } from '@/state/redux/slices/listenbrainzSlice';
import accounts, { disconnect, setUsername } from '@/state/redux/slices/listenbrainzSlice';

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
let mockActiveServer: string | null;
let mockAccount: PerServerListenBrainzState;
const mockListeners = new Set<() => void>();
jest.mock('@/state/redux/store', () => ({
  __esModule: true,
  default: {
    getState: () => ({ servers: { activeServerId: mockActiveServer }, listenbrainz: { byServer: { server: mockAccount } } }),
    subscribe: (listener: () => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
  },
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
  jest.mocked(getCredentials).mockReturnValue({ token: 'test-token' });
  mockActiveServer = 'server';
  mockAccount = { username: 'listener', isAuthenticated: true, metadataLookupEnabled: false, scrobbleEnabled: false };
  mockListeners.clear();
});

const resolvedLookup = {
  recordingMbid: '11111111-1111-4111-8111-111111111111',
  artistMbids: ['860b2707-6153-4e3a-aa57-74d2b42c55b5'],
  artistCreditName: 'Annalisa', recordingName: 'Esibizionista', releaseName: 'E polo',
};

function publicSourceUnavailable() {
  jest.mocked(currentMusicbrainzClient).mockReturnValue({
    ...musicbrainz,
    searchRecordingCredit: jest.fn().mockRejectedValue(new Error('MusicBrainz 503')),
  });
}

it('uses a persisted identity cache before live providers', async () => {
  const cachedSong = { ...song, title: 'Cached song', localId: 'cached-song' } as Song;
  const raw = JSON.stringify({
    expiresAt: Date.now() + 60_000,
    value: { artistMbid: '860b2707-6153-4e3a-aa57-74d2b42c55b5', confidence: 'musicbrainz' },
  });
  jest.mocked(mmkv.getString).mockReturnValue(raw);

  await expect(resolveMusicIdentity(cachedSong, new AbortController().signal)).resolves.toEqual({
    artistMbid: '860b2707-6153-4e3a-aa57-74d2b42c55b5',
    confidence: 'musicbrainz',
  });
  expect(currentMusicbrainzClient).not.toHaveBeenCalled();
  expect(lookupListenBrainzMetadata).not.toHaveBeenCalled();
});

it('falls back to ListenBrainz metadata after a MusicBrainz 503', async () => {
  const fallbackSong = { ...song, title: 'Esibizionista', localId: 'fallback-song' } as Song;
  publicSourceUnavailable();
  mockAccount.metadataLookupEnabled = true;
  jest.mocked(lookupListenBrainzMetadata).mockResolvedValue(resolvedLookup);
  await expect(resolveMusicIdentity(fallbackSong, new AbortController().signal, undefined, 'recording')).resolves.toEqual({
    recordingMbid: '11111111-1111-4111-8111-111111111111',
    artistMbid: '860b2707-6153-4e3a-aa57-74d2b42c55b5',
    confidence: 'listenbrainz',
  });
  expect(lookupListenBrainzMetadata).toHaveBeenCalledWith(
    expect.objectContaining({ token: 'test-token', username: 'listener' }),
    expect.objectContaining({ title: 'Esibizionista', artist: 'Annalisa' }),
    expect.anything(),
  );
  expect(mmkv.set).not.toHaveBeenCalled();
});

it('does not treat a 503 as a negative persistent identity result', async () => {
  const unavailableSong = { ...song, title: 'Esibizionista unavailable', localId: 'unavailable-song' } as Song;
  publicSourceUnavailable();

  await expect(resolveMusicIdentity(unavailableSong, new AbortController().signal)).resolves.toBeNull();
  expect(mmkv.set).not.toHaveBeenCalled();
});

it('uses an existing recording MBID without asking either service', async () => {
  const known = { ...song, externalIds: { mbid: resolvedLookup.recordingMbid } };
  await expect(resolveMusicIdentity(known, new AbortController().signal, undefined, 'recording'))
    .resolves.toMatchObject({ recordingMbid: resolvedLookup.recordingMbid, confidence: 'existing' });
  expect(currentMusicbrainzClient).not.toHaveBeenCalled();
  expect(lookupListenBrainzMetadata).not.toHaveBeenCalled();
});

it('fills a missing recording MBID using public evidence even if the artist is known', async () => {
  const artistMbid = resolvedLookup.artistMbids[0];
  const known = { ...song, durationSeconds: 30, artist: { ...song.artist, externalIds: { mbid: artistMbid } } };
  const searchRecordingCredit = jest.fn().mockResolvedValue({ complete: true, rows: [{
    id: resolvedLookup.recordingMbid, title: song.title, length: 209_000,
    'artist-credit': [{ artist: { id: artistMbid, name: song.artist.name } }],
    releases: [{ title: song.album.title }],
  }] });
  jest.mocked(currentMusicbrainzClient).mockReturnValue({ ...musicbrainz, searchRecordingCredit });
  await expect(resolveMusicIdentity(known, new AbortController().signal, undefined, 'recording'))
    .resolves.toMatchObject({ recordingMbid: resolvedLookup.recordingMbid, artistMbid, confidence: 'musicbrainz' });
  expect(lookupListenBrainzMetadata).not.toHaveBeenCalled();
});

it.each(['absent account', 'absent consent', 'absent token'])('does not send credentials or metadata with %s', async absence => {
  mockAccount.metadataLookupEnabled = absence !== 'absent consent';
  if (absence === 'absent account') mockActiveServer = null;
  if (absence === 'absent token') jest.mocked(getCredentials).mockReturnValue({});
  publicSourceUnavailable();
  await expect(resolveMusicIdentity(song, new AbortController().signal)).resolves.toBeNull();
  expect(lookupListenBrainzMetadata).not.toHaveBeenCalled();
});

it.each(['revocation', 'server switch', 'account switch'])('aborts lookup on %s and discards a late response', async change => {
  mockAccount.metadataLookupEnabled = true;
  publicSourceUnavailable();
  let finish!: (value: typeof resolvedLookup) => void;
  let internalSignal: AbortSignal | undefined;
  jest.mocked(lookupListenBrainzMetadata).mockImplementation((_, __, signal) => {
    internalSignal = signal;
    return new Promise(resolve => { finish = resolve; });
  });
  const pending = resolveMusicIdentity(song, new AbortController().signal);
  for (let i = 0; i < 5 && !finish; i++) await Promise.resolve();
  expect(finish).toBeDefined();
  if (change === 'revocation') mockAccount.metadataLookupEnabled = false;
  if (change === 'server switch') mockActiveServer = 'second';
  if (change === 'account switch') mockAccount.username = 'second';
  mockListeners.forEach(listener => listener());
  expect(internalSignal?.aborted).toBe(true);
  finish(resolvedLookup);
  await expect(pending).resolves.toBeNull();
  expect(mmkv.set).not.toHaveBeenCalled();
});

it('does not use a recording MBID returned without a corroborating release', async () => {
  mockAccount.metadataLookupEnabled = true;
  publicSourceUnavailable();
  jest.mocked(lookupListenBrainzMetadata).mockResolvedValue({ ...resolvedLookup, releaseName: 'Different edition' });
  const result = await resolveMusicIdentity(song, new AbortController().signal, undefined, 'recording');
  expect(result).toMatchObject({ artistMbid: resolvedLookup.artistMbids[0] });
  expect(result?.recordingMbid).toBeUndefined();
});

it('does not ask the authenticated service to break a tie between recordings', async () => {
  mockAccount.metadataLookupEnabled = true;
  const rows = ['one', 'two'].map(id => ({
    id, title: song.title, length: 209_000,
    'artist-credit': [{ artist: { id: resolvedLookup.artistMbids[0], name: song.artist.name } }],
    releases: [{ title: song.album.title }],
  }));
  jest.mocked(currentMusicbrainzClient).mockReturnValue({
    ...musicbrainz,
    searchRecordingCredit: jest.fn().mockResolvedValue({ complete: true, rows }),
  });
  const result = await resolveMusicIdentity(song, new AbortController().signal, undefined, 'recording');
  expect(result?.recordingMbid).toBeUndefined();
  expect(lookupListenBrainzMetadata).not.toHaveBeenCalled();
});

it('preserves the historical opt-in for the same account and clears it on account replacement or disconnect', () => {
  const existing = { byServer: { server: { ...mockAccount, metadataLookupEnabled: true } } };
  expect(accounts(existing, setUsername({ serverId: 'server', value: 'listener' })).byServer.server.metadataLookupEnabled).toBe(true);
  expect(accounts(existing, setUsername({ serverId: 'server', value: 'other' })).byServer.server.metadataLookupEnabled).toBe(false);
  expect(accounts(existing, disconnect({ serverId: 'server' })).byServer.server.metadataLookupEnabled).toBe(false);
});

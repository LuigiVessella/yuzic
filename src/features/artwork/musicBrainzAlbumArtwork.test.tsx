import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import type { Album } from '@/domain/entities/Album';
import { integrationProvenance } from '@/domain/identity/Provenance';
import { makeLocalId } from '@/domain/identity/LocalId';
import { MediaImage } from '@/components/MediaImage';
import { setCoverResolutionContext } from './coverResolution';
import { fetchWithTimeout } from '@/providers/http/fetchWithTimeout';
import { resolveDeezerAlbum } from '@/providers/integration/deezer';
import { mapAlbum } from '@/providers/integration/musicbrainz/mapAlbum';
import { mapRecording } from '@/providers/integration/musicbrainz/mapRecording';
import type { MbReleaseGroup } from '@/providers/integration/musicbrainz';

jest.mock('react-redux', () => ({ useSelector: () => null }));
jest.mock('@/features/theme/useTheme', () => ({
  useTheme: () => ({ colors: { card: '#111111' }, isDarkMode: false }),
}));
jest.mock('@/components/Text', () => {
  const { Text } = require('react-native');
  return { Text };
});
jest.mock('@/components/ThemedHeartCover', () => () => null);
jest.mock('@/components/ThemedRadioCover', () => () => null);
jest.mock('@/providers/http/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));
jest.mock('@/providers/integration/deezer', () => ({
  resolveDeezerAlbum: jest.fn(),
  resolveDeezerArtistByName: jest.fn(),
}));
jest.mock('react-native-turbo-image', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ source }: { source: { uri: string } }) =>
      React.createElement(View, { testID: 'resolved-image', accessibilityLabel: source.uri }),
  };
});

const releaseGroup = (id: string): MbReleaseGroup => ({
  id,
  title: 'Discovery',
  'primary-type': 'Album',
  'first-release-date': '2001-03-07',
  'cover-art-archive': { front: true },
  'artist-credit': [
    { name: 'Daft Punk', artist: { id: '056e4f3e-d505-4dad-8ec1-d04f521cbb56', name: 'Daft Punk' } },
  ],
});

const deezerProvenance = integrationProvenance('deezer');
const deezerCoverUrl = 'https://deezer.example/cover.jpg';
const deezerAlbum: Album = {
  localId: makeLocalId('album', deezerProvenance, 'album-id'),
  nativeId: 'album-id',
  provenance: deezerProvenance,
  externalIds: {},
  title: 'Discovery',
  cover: { kind: 'url', url: deezerCoverUrl },
  artist: {
    localId: makeLocalId('artist', deezerProvenance, 'artist-id'),
    nativeId: 'artist-id',
    externalIds: {},
    name: 'Daft Punk',
    cover: { kind: 'none' },
  },
  year: 2001,
  releaseType: 'album',
  genres: [],
  songIds: [],
};

beforeEach(() => {
  jest.mocked(fetchWithTimeout).mockReset().mockResolvedValue({ ok: false, status: 404 } as Response);
  jest.mocked(resolveDeezerAlbum).mockReset().mockResolvedValue(deezerAlbum);
  setCoverResolutionContext({ artists: [], albums: [], online: true });
});

afterEach(() => {
  setCoverResolutionContext({ backups: [], online: false });
});

it('renders a corroborated Deezer fallback after a MusicBrainz CAA front returns 404', async () => {
  const mbid = 'e0be0716-0d95-3007-a562-e6e86fdbcc37';
  const album = mapAlbum(releaseGroup(mbid), { provenance: integrationProvenance('musicbrainz') });
  setCoverResolutionContext({ backups: ['coverartarchive', 'deezer'], online: true });

  const view = await render(<MediaImage cover={album.cover} size="thumb" />);

  await waitFor(() => {
    expect(view.getByTestId('resolved-image').props.accessibilityLabel).toContain('deezer.example');
  });
  expect(fetchWithTimeout).toHaveBeenCalledWith(
    `https://coverartarchive.org/release-group/${mbid}`,
    expect.objectContaining({ headers: { Accept: 'application/json' } }),
  );
  expect(resolveDeezerAlbum).toHaveBeenCalledWith('Daft Punk', 'Discovery');
});

it('does not request CAA when it is disabled and still renders the enabled Deezer fallback', async () => {
  const mbid = '48140466-cff6-3222-bd55-63c27e43190d';
  const album = mapAlbum(releaseGroup(mbid), { provenance: integrationProvenance('musicbrainz') });
  setCoverResolutionContext({ backups: ['deezer'], online: true });

  const view = await render(<MediaImage cover={album.cover} size="thumb" />);

  await waitFor(() => {
    expect(view.getByTestId('resolved-image').props.accessibilityLabel).toContain('deezer.example');
  });
  expect(fetchWithTimeout).not.toHaveBeenCalled();
  expect(resolveDeezerAlbum).toHaveBeenCalledWith('Daft Punk', 'Discovery');
});

it.each([true, false])('uses the same artwork policy for a recording embedded in one release group (CAA=%s)', async caaEnabled => {
  const mbid = caaEnabled ? '44eb0ecf-daf3-3ca0-927f-f2b21e48bf31' : 'bd3e8b8b-dc9e-4d08-9eb3-4f3d9fd24677';
  const recordingId = 'c0d95d01-45a1-4cd7-8c44-44846dbf3ab1';
  const group = releaseGroup(mbid);
  const song = mapRecording({ id: recordingId, title: 'One More Time', releases: [{ 'release-group': group }] });
  setCoverResolutionContext({ backups: caaEnabled ? ['coverartarchive', 'deezer'] : ['deezer'] });
  const view = await render(<MediaImage cover={song.cover} fallbackCover={song.album.cover} size="thumb" />);
  await waitFor(() => {
    expect(view.getByTestId('resolved-image').props.accessibilityLabel).toContain('deezer.example');
  });
  expect(fetchWithTimeout).toHaveBeenCalledTimes(caaEnabled ? 1 : 0);
  expect(resolveDeezerAlbum).toHaveBeenCalledTimes(1);
  expect(song.externalIds).toEqual({ mbid: recordingId });
  expect(song.album.externalIds).toEqual({ mbid, mbidType: 'release-group' });
});

it('keeps an uncorroborated recording as a placeholder with Deezer artwork enabled', async () => {
  const song = mapRecording({
    id: '2a3a2a3a-1111-2222-3333-444455556666', title: 'One More Time',
    releases: [{ 'release-group': { id: 'a47951a4-5240-38ea-ada1-45b24a9c5fc7', title: 'Discovery' } }],
  });
  setCoverResolutionContext({ backups: ['deezer'] });
  const view = await render(<MediaImage cover={song.cover} size="thumb" />);
  expect(view.queryByTestId('resolved-image')).toBeNull();
  expect(fetchWithTimeout).not.toHaveBeenCalled();
  expect(resolveDeezerAlbum).not.toHaveBeenCalled();
});

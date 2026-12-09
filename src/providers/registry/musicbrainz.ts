/**
 * MusicBrainz as an integration provider.
 *
 * Keyless public API, same as Deezer — a plain declaration, no factory. Every
 * capability calls into the existing `src/providers/integration/musicbrainz`
 * functions and
 * mappers, reusing the exact calls `src/features/sources/registry.ts`'s
 * `musicbrainzSource` already made for the same job.
 */
import * as mb from '@/providers/integration/musicbrainz';
import { settleCatalogueSearch } from './settleCatalogueSearch';
import type { MusicbrainzClient } from '@/providers/integration/musicbrainz';
import { mapAlbum as mapMbAlbum } from '@/providers/integration/musicbrainz/mapAlbum';
import { mapArtist as mapMbArtist } from '@/providers/integration/musicbrainz/mapArtist';
import { mapSong as mapMbSong } from '@/providers/integration/musicbrainz/mapSong';
import { mapRecording } from '@/providers/integration/musicbrainz/mapRecording';
import { sourceColor } from '@/constants/design';
import { integrationProvenance } from '@/domain/identity/Provenance';
import { selectSourceServerUrls } from '@/features/settings/sources/state';
import store from '@/state/redux/store';
import type { IntegrationProvider } from '../contracts/Provider';

const MB_PROVENANCE = integrationProvenance('musicbrainz');
let scopedClient: { url: string; client: MusicbrainzClient } | undefined;

/**
 * The client for the server the user has chosen: their own when they have set
 * an address for it, the shared public one otherwise.
 *
 * Read at the moment of the call, so a change in Settings applies to the next
 * request. Each address owns its cached recording metadata. The public one
 * stays the single shared client whose limiter every call queues behind.
 */
export function currentMusicbrainzClient(): MusicbrainzClient {
  const url = selectSourceServerUrls(store.getState()).musicbrainz?.trim();
  if (!url) { scopedClient = undefined; return mb; }
  if (scopedClient?.url !== url) scopedClient = { url, client: mb.createMusicbrainzClient({ serverUrl: url }) };
  return scopedClient.client;
}

/**
 * Whether a server answers like a MusicBrainz one, asked with the same client
 * the app will use for it — so an address that passes here is one the search
 * will actually work against, `/ws/2` handling and all.
 */
export async function musicbrainzServerAnswers(serverUrl: string): Promise<boolean> {
  try {
    await mb.createMusicbrainzClient({ serverUrl }).searchArtist('a', 1);
    return true;
  } catch {
    return false;
  }
}

export const musicbrainzProvider: IntegrationProvider = {
  kind: 'integration',
  id: 'musicbrainz',
  // No dedicated icon asset exists for MusicBrainz today — see the file
  // report. `icon: 0` matches the broker test's own placeholder convention
  // rather than inventing an asset.
  presentation: { nameKey: 'settings.sources.musicbrainz.name', icon: 0, color: sourceColor.musicbrainz },
  auth: { tier: 'none' },
  capabilities: {
    'catalogue.search': async (query, kinds, signal) => {
      const { songs: recordings, artists, albums: releaseGroups, incomplete } = await settleCatalogueSearch(
        kinds.songs ? currentMusicbrainzClient().searchRecordingByTitle(query, 6, signal) : Promise.resolve([]),
        kinds.artists ? currentMusicbrainzClient().searchArtist(query, 4, signal) : Promise.resolve([]),
        kinds.albums ? currentMusicbrainzClient().searchReleaseGroupByTitle(query, 6, signal) : Promise.resolve([]),
      );
      return {
        incomplete,
        songs: recordings.map(dto => {
          const entity = mapRecording(dto);
          return { entity, subtitle: entity.artist.name };
        }),
        // MusicBrainz names no second line for an artist; for a release group
        // it is the first release year, which is this catalogue's own idea of
        // what distinguishes two records with the same title.
        artists: artists.map(dto => ({ entity: mapMbArtist(dto, MB_PROVENANCE), subtitle: '' })),
        albums: releaseGroups.map(dto => ({
          entity: mapMbAlbum(dto, { provenance: MB_PROVENANCE }),
          subtitle: dto['first-release-date']?.slice(0, 4) ?? '',
        })),
      };
    },
    'catalogue.album': async nativeId => {
      const client = currentMusicbrainzClient();
      const rg = await client.getReleaseGroup(nativeId);
      const tracks = await client.getTracksForReleaseGroup(nativeId);
      const songs = tracks.map(track => mapMbSong(track, { provenance: MB_PROVENANCE, releaseGroup: rg }));
      const album = mapMbAlbum(rg, { provenance: MB_PROVENANCE, songIds: songs.map(s => s.localId) });
      return { album, songs };
    },
    'catalogue.song': async nativeId => mapRecording(await currentMusicbrainzClient().getRecording(nativeId)),
  },
  testConnection: async () => ({ ok: true }),
};

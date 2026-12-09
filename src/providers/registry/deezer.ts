/**
 * Deezer as an integration provider.
 *
 * Keyless public API (`auth: { tier: 'none' }`), same as the source registry
 * it replaces — no client to inject, so this is a plain declaration rather
 * than a factory. Every capability below calls straight into the existing
 * `src/providers/integration/deezer` functions; nothing here talks to the
 * network itself.
 */
import { settleCatalogueSearch } from './settleCatalogueSearch';
import {
  searchDeezerArtists,
  searchDeezerAlbums,
  searchDeezerTracks,
  getDeezerAlbum,
  getDeezerTrack,
} from '@/providers/integration/deezer';
import { normalizeName } from '@/domain/identity/matching';
import { sourceColor } from '@/constants/design';
import type { IntegrationProvider } from '../contracts/Provider';

export const deezerProvider: IntegrationProvider = {
  kind: 'integration',
  id: 'deezer',
  // No dedicated icon asset exists for Deezer today (checked assets/images —
  // only server logos and lidarr/slskd are there). `icon: 0` is the same
  // placeholder the contract's own broker test uses for a provider with no
  // real asset, rather than inventing one.
  presentation: { nameKey: 'settings.sources.deezer.name', icon: 0, color: sourceColor.deezer },
  auth: { tier: 'none' },
  // Its pictures fill gaps through `coverBackups.ts`, not a capability here.
  capabilities: {
    'catalogue.search': async (query, kinds, signal) => {
      const { songs, artists, albums, incomplete } = await settleCatalogueSearch(
        kinds.songs ? searchDeezerTracks(query, 8, signal) : Promise.resolve([]),
        kinds.artists ? searchDeezerArtists(query, 4, signal) : Promise.resolve([]),
        kinds.albums ? searchDeezerAlbums(query, 6, signal) : Promise.resolve([]),
      );
      const profiles = [...new Map(artists.map(artist => [artist.nativeId, artist])).values()];
      const artistRows = profiles.map(entity => {
        const peers = profiles.filter(profile => normalizeName(profile.name) === normalizeName(entity.name));
        if (peers.length === 1) return { entity, subtitle: '' };
        const peerAlbums = albums.filter(album => peers.some(peer => peer.nativeId === album.artist.nativeId));
        const album = peerAlbums.find(candidate => candidate.artist.nativeId === entity.nativeId &&
          !peerAlbums.some(other => other.artist.nativeId !== entity.nativeId &&
            normalizeName(other.title) === normalizeName(candidate.title)));
        return { entity, subtitle: album?.title || `Deezer #${entity.nativeId}` };
      });
      return {
        incomplete,
        songs: songs.map(entity => ({ entity, subtitle: entity.artist.name })),
        artists: artistRows,
        albums: albums.map(entity => ({ entity, subtitle: entity.artist.name })),
      };
    },
    'catalogue.album': async nativeId => getDeezerAlbum(nativeId),
    'catalogue.song': async nativeId => getDeezerTrack(nativeId),
  },
  // Keyless public API, reachable by construction — matches
  // `trivialTestConnection` in the source registry this replaces.
  testConnection: async () => ({ ok: true }),
};

import type { Song } from '@/domain/entities/Song';
import type { CoverSource } from '@/domain/entities/Cover';
import { makeLocalId } from '@/domain/identity/LocalId';
import { parseLocalId } from '@/domain/identity/LocalId';
import { integrationProvenance, serverProvenance } from '@/domain/identity/Provenance';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import type { FavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';
import { Cover } from '@/domain/entities/Cover';

/**
 * Costruisce uno `Song` stub da un Preferito esterno, sufficiente per
 * renderlo nella playlist sintetica Preferiti e nelle righe della raccolta
 * unificata. Non è un'entità completa del server: mancano durata, bitrate e
 * altri campi che l'origine esterna non fornisce o che non sono rilevanti per
 * la vista Preferiti.
 *
 * Il `localId` del Preferito esterno è già un'identità completa
 * (`local:song:ext:{providerId}:{nativeId}` o simile), quindi lo si ri-usa
 * così com'è. `nativeId` e `provenance` vengono re-derivati da esso.
 *
 * Nessun identificativo esterno viene scritto nei campi riservati agli item
 * Jellyfin: `nativeId` è quello del provider esterno, `provenance.origin` è
 * `'integration'`.
 */
export function favoriteExternalToSong(favorite: FavoriteExternal): Song {
  const parsed = parseLocalId(favorite.localId);
  const provenance = parsed
    ? parsed.provenance.origin === 'server'
      ? serverProvenance(parsed.provenance.serverId)
      : integrationProvenance(parsed.provenance.providerId)
    : integrationProvenance('unknown');
  const nativeId = parsed ? parsed.nativeId : favorite.localId;

  const cover: CoverSource = favorite.cover ?? { kind: 'none' };

  const artist: Song['artist'] = {
    localId: makeLocalId('artist', provenance, nativeId),
    nativeId,
    externalIds: favorite.externalIds ?? {},
    name: favorite.artist,
    cover,
  };

  const album: Song['album'] = {
    localId: makeLocalId('album', provenance, nativeId),
    nativeId,
    externalIds: {},
    title: favorite.title,
    cover,
  };

  return {
    localId: favorite.localId,
    nativeId,
    provenance,
    externalIds: favorite.externalIds ?? {},
    title: favorite.title,
    artist,
    album,
    cover,
    durationSeconds: 0,
    contentKind: 'song',
    genres: [],
  };
}

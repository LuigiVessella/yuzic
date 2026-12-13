import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectWantsForActiveServer } from '@/state/redux/selectors/wantsSelectors';
import { selectFavoritesExternalForActiveServer } from '@/state/redux/selectors/favoritesExternalSelectors';
import { addFavoriteExternal } from '@/state/redux/slices/favoritesExternalSlice';
import type { Want } from '@/state/redux/slices/wantsSlice';

/**
 * Migrazione additiva, idempotente e per-server dei vecchi Wants nella vista
 * unificata Preferiti.
 *
 * Per ogni Want del server attivo, se non esiste già un Preferito esterno con
 * lo stesso `localId` sullo stesso server, ne crea uno. I dati originali del
 * Want restano intatti in `wantsSlice` (jobRef, Get, identità, provenienza,
 * stato di riconciliazione): niente viene cancellato, niente viene
 * trasformato in un nuovo Want.
 *
 * La migrazione è idempotente: rieseguirla non crea duplicati, perché
 * controlla l'esistenza nel destination store prima di aggiungere. Se l'utente
 * rimuove il cuore da un elemento migrato, l'elemento non riappare al
 * successivo avvio, perché la nuova importazione trova già assenza nel
 * destination store e non reinserisce.
 *
 * È sicura dopo riavvio e rollback: il nuovo store `favoritesExternal` è
 * persistito (MMKV), ma un rollback che rimuove questo codice non cancella i
 * record già salvati dagli utenti — restano orfani finché una nuova versione
 * non li legge di nuovo.
 */
export function useFavoritesMigration(): void {
  const dispatch = useDispatch();
  const activeServerId = useSelector(selectActiveServerId);
  const wants = useSelector(selectWantsForActiveServer);
  const favoritesExternal = useSelector(selectFavoritesExternalForActiveServer);

  useEffect(() => {
    if (!activeServerId || wants.length === 0) return;

    const favoriteLocalIds = new Set(favoritesExternal.map(f => f.localId));
    let created = 0;
    for (const want of wants) {
      // Solo track, album e artist hanno senso nella raccolta Preferiti.
      if (want.unit !== 'track' && want.unit !== 'album' && want.unit !== 'artist') continue;
      if (favoriteLocalIds.has(want.localId)) continue;
      dispatch(addFavoriteExternal({
        serverId: activeServerId,
        favorite: {
          localId: want.localId,
          externalIds: want.externalIds,
          unit: want.unit,
          title: want.title,
          artist: want.artist,
          cover: want.cover,
        },
      }));
      created += 1;
    }
    // eslint-disable-next-line no-console
    if (created > 0) console.log(`[favoritesMigration] created ${created} favorite(s) for server ${activeServerId}`);
  }, [activeServerId, wants, favoritesExternal, dispatch]);
}

import { musicMatch } from '@/domain/identity/musicIdentity';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ExternalResolutionContext } from './externalResolutionContext';
import { useRouter } from 'expo-router';
import { notify } from '@/components/toast';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import ExternalSourcePickerSheet, { type PickerItem } from '@/components/ExternalSourcePickerSheet';
import { useEnabledExternalSources, useBrowsableExternalSources, type SourceResolvedAlbum, type SourceResolvedArtist } from './registry';
import { CANDIDATES_PER_SOURCE, knownAlbumRoute, knownArtistRoute, pickFrom, type RoutableAlbum, type RoutableArtist } from './resolutionRoutes';
import { useAlbums } from '@/features/album/useAlbums';
import { useArtists } from '@/features/artist/useArtists';
import { matchAlbumToLibrary, matchArtistToLibrary } from '@/features/library/matchToLibrary';
import { normalizeName } from '@/domain/identity/matching';

const NO_SOURCE_TOAST = 'Enable an external source in Settings to browse this content.';

export function ExternalResolutionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const enabledSources = useEnabledExternalSources();
  const browsableSources = useBrowsableExternalSources();
  const { albums } = useAlbums();
  const { artists } = useArtists();

  const albumPickerRef = useRef<BottomSheetModal>(null);
  const artistPickerRef = useRef<BottomSheetModal>(null);
  const [albumPickerItems, setAlbumPickerItems] = useState<PickerItem[]>([]);
  const [artistPickerItems, setArtistPickerItems] = useState<PickerItem[]>([]);

  // Callers that want to bypass the library match (fuzzy false positives)
  // don't come through here — they push albumView/artistView directly with
  // forceExternal, which the unified screens honor.
  const resolveAndNavigateToAlbum = useCallback(async (item: RoutableAlbum, identityOnly = false) => {
    const localMatch = matchAlbumToLibrary(
      { externalIds: item.externalIds, title: item.title, artistName: item.artist.name },
      albums
    );
    if (localMatch && (!identityOnly || musicMatch({
      key: 'browse', kind: 'album', origin: 'external', ids: item.externalIds, title: item.title, artist: item.artist.name,
    }, {
      key: 'library', kind: 'album', origin: 'library', ids: localMatch.externalIds, title: localMatch.title, artist: localMatch.artist.name,
    }))) {
      // /albumView resolves this param by calling the server adapter
      // (useAlbum -> api.albums.get(id)), so it needs the origin's own id,
      // not the on-device localId.
      router.push({ pathname: '/albumView', params: { id: localMatch.nativeId } });
      return;
    }

    // Browsed through a source already: open it there, no search needed.
    const known = knownAlbumRoute(item, browsableSources);
    if (known) {
      router.push({ pathname: '/albumView', params: identityOnly ? { ...known, forceExternal: 'true' } : known });
      return;
    }

    if (enabledSources.length === 0) {
      notify.error(NO_SOURCE_TOAST);
      return;
    }

    // Resolve across all enabled sources
    const { direct, all } = pickFrom<SourceResolvedAlbum>(await Promise.all(
      enabledSources.map(s => s.resolveAlbumCandidates(item.artist.name, item.title, CANDIDATES_PER_SOURCE).catch(() => []))
    ), candidate => normalizeName(candidate.title) === normalizeName(item.title) && normalizeName(candidate.artist) === normalizeName(item.artist.name));

    if (all.length === 0) {
      notify.error('This album could not be found on any enabled source.');
      return;
    }
    if (direct) {
      router.push({ pathname: '/albumView', params: { source: direct.source, albumId: direct.id, artist: direct.artist, title: direct.title } });
      return;
    }
    setAlbumPickerItems(all.map(r => ({ ...r, kind: 'album' as const })));
    albumPickerRef.current?.present();
  }, [albums, enabledSources, browsableSources, router]);

  const resolveAndNavigateToArtist = useCallback(async (item: RoutableArtist, identityOnly = false) => {
    const localMatch = matchArtistToLibrary({ externalIds: item.externalIds, name: item.name }, artists);
    if (localMatch && (!identityOnly || musicMatch({
      key: 'browse', kind: 'artist', origin: 'external', ids: item.externalIds, title: item.name,
    }, {
      key: 'library', kind: 'artist', origin: 'library', ids: localMatch.externalIds, title: localMatch.name,
    }))) {
      // Server adapter identity, same reasoning as the album branch above.
      router.push({ pathname: '/artistView', params: { id: localMatch.nativeId } });
      return;
    }

    // The record says which artist it is: go there rather than asking.
    const known = knownArtistRoute(item, browsableSources);
    if (known) {
      router.push({ pathname: '/artistView', params: { ...known, forceExternal: 'true' } });
      return;
    }

    if (enabledSources.length === 0) {
      notify.error(NO_SOURCE_TOAST);
      return;
    }

    const { direct, all } = pickFrom<SourceResolvedArtist>(await Promise.all(
      enabledSources.map(s => s.resolveArtistCandidates(item.name, CANDIDATES_PER_SOURCE).catch(() => []))
    ), candidate => normalizeName(candidate.name) === normalizeName(item.name));

    if (all.length === 0) {
      notify.error('This artist could not be found on any enabled source.');
      return;
    }
    if (direct) {
      router.push({ pathname: '/artistView', params: { source: direct.source, artistId: direct.id, name: direct.name, forceExternal: 'true' } });
      return;
    }
    setArtistPickerItems(all.map(r => ({ ...r, kind: 'artist' as const })));
    artistPickerRef.current?.present();
  }, [artists, enabledSources, browsableSources, router]);

  /*
   * This provider wraps every tab and reads the whole catalog, so without the
   * memo its value changed identity on each sync and each picker open — and
   * its consumers are six Home shelves plus the Search model. That is the
   * re-render-all-of-Home shape `useStableList` was written to kill,
   * reintroduced one layer above it.
   */
  const value = useMemo(
    () => ({ resolveAndNavigateToAlbum, resolveAndNavigateToArtist }),
    [resolveAndNavigateToAlbum, resolveAndNavigateToArtist],
  );

  return (
    <ExternalResolutionContext.Provider value={value}>
      {children}
      <ExternalSourcePickerSheet
        ref={albumPickerRef}
        items={albumPickerItems}
        onSelect={item => {
          albumPickerRef.current?.dismiss();
          const artist = item.kind === 'album' ? item.artist : '';
          const title = item.kind === 'album' ? item.title : '';
          router.push({ pathname: '/albumView', params: { source: item.source, albumId: item.id, artist, title } });
        }}
      />
      <ExternalSourcePickerSheet
        ref={artistPickerRef}
        items={artistPickerItems}
        onSelect={item => {
          artistPickerRef.current?.dismiss();
          const artistName = item.kind === 'artist' ? item.name : '';
          router.push({ pathname: '/artistView', params: { source: item.source, artistId: item.id, name: artistName, forceExternal: 'true' } });
        }}
      />
    </ExternalResolutionContext.Provider>
  );
}

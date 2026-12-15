import React from 'react';
import { Heart, Bookmark, Play, Download, CloudDownload, ChevronRight, Link, Disc, Mic2 } from 'lucide-react-native';
import type { Song } from '@/domain/entities/Song';
import { iconSize, spacing, statusColor } from '@/constants/design';
import type { ActionDef, BaseActionContext } from '../types';

export interface SongExternalActionContext extends BaseActionContext {
  kind: 'song';
  origin: 'external';
  song: Song;
  t: (key: string, opts?: Record<string, unknown>) => string;
  colors: { secondary: string; placeholder: string };
  canPlay: boolean;
  canPreview: boolean;
  isWanted: boolean;
  /** The library already holds this recording — see `features/library/localFirst`. */
  isInLibrary: boolean;
  /** Whether this external song is a Preferito, saved locally for the active server. */
  isFavoriteExternal: boolean;
  canDownload: boolean;
  canDownloadTrack: boolean;
  /** The bridge in front of this listener acquires on its own, which is a
   *  destination even with no downloader connected (`useHubStatus`). */
  hubGet: boolean;
  handlers: {
    play: () => void;
    preview: () => void;
    toggleFavoriteExternal: () => void;
    toggleWant: () => void;
    openAlbumGet: () => void;
    openTrackGet: () => void;
    goToAlbum: () => void;
    goToArtist: () => void;
  };
}

type Ctx = SongExternalActionContext;
const chevron = (color: string) => React.createElement(ChevronRight, {
  size: iconSize.inline, color, style: { marginLeft: spacing.xs },
});

export const songExternalActions: ActionDef<Ctx>[] = [
  {
    id: 'favorite',
    label: ctx => ctx.t(ctx.isFavoriteExternal ? 'songOptions.actions.unfavorite' : 'songOptions.actions.favorite'),
    icon: ctx => React.createElement(Heart, {
      size: iconSize.loader,
      color: ctx.isFavoriteExternal ? statusColor.favorite : ctx.colors.secondary,
      fill: ctx.isFavoriteExternal ? statusColor.favorite : 'none',
    }),
    visible: () => true,
    invoke: ctx => ctx.handlers.toggleFavoriteExternal(),
  },
  {
    id: 'play',
    label: ctx => ctx.t('songOptions.actions.play'),
    icon: ctx => React.createElement(Play, { size: iconSize.loader, color: ctx.colors.secondary, fill: ctx.colors.secondary }),
    visible: ctx => ctx.canPlay,
    invoke: ctx => ctx.handlers.play(),
  },
  {
    id: 'preview',
    label: ctx => ctx.t('a11y.detail.playPreview'),
    icon: ctx => React.createElement(Play, { size: iconSize.loader, color: ctx.colors.secondary }),
    visible: ctx => ctx.canPreview,
    invoke: ctx => ctx.handlers.preview(),
  },
  // Owning it settles all three of the rows below, the same way the external
  // album sheet's "In Library" row settles Want and Get there: an inert line
  // saying you have it, rather than an offer to acquire it again.
  {
    id: 'inLibrary',
    label: ctx => ctx.t('externalAlbum.menu.inLibrary'),
    icon: () => React.createElement(Link, { size: iconSize.loader, color: statusColor.success }),
    visible: ctx => ctx.isInLibrary,
    enabled: () => false,
    invoke: () => {},
  },
  {
    id: 'want',
    label: ctx => ctx.t(ctx.isWanted ? 'externalAlbum.menu.wanted' : 'externalAlbum.menu.want'),
    // A bookmark, never a second heart: the row above owns the heart, and a
    // want is a different promise — it starts nothing on its own.
    icon: ctx => React.createElement(Bookmark, {
      size: iconSize.loader,
      color: ctx.isWanted ? statusColor.success : ctx.colors.secondary,
      fill: ctx.isWanted ? statusColor.success : 'none',
    }),
    visible: ctx => !ctx.isInLibrary && !!ctx.song.localId,
    invoke: ctx => ctx.handlers.toggleWant(),
  },
  {
    id: 'getSong',
    label: ctx => ctx.t('externalAlbum.menu.getSong'),
    icon: ctx => React.createElement(Download, { size: iconSize.loader, color: ctx.colors.secondary }),
    trailing: ctx => chevron(ctx.colors.placeholder),
    visible: ctx => !ctx.isInLibrary && (ctx.canDownloadTrack || ctx.hubGet),
    invoke: ctx => ctx.handlers.openTrackGet(),
  },
  {
    id: 'get',
    label: ctx => ctx.t('externalAlbum.menu.get'),
    icon: ctx => React.createElement(CloudDownload, { size: iconSize.loader, color: ctx.colors.secondary }),
    trailing: ctx => chevron(ctx.colors.placeholder),
    visible: ctx => !ctx.isInLibrary && !!ctx.song.album.nativeId && (ctx.canDownload || ctx.hubGet),
    invoke: ctx => ctx.handlers.openAlbumGet(),
  },
  // The same two rows the library sheet offers, and they mean the same thing
  // here — with one difference the listener never sees: an external record
  // carries its source's ids, so these resolve through the source rather than
  // asking the server, which has never heard of it. The player's artist tap
  // already does this; a sheet that could not was the odd one out.
  {
    id: 'goToAlbum',
    label: ctx => ctx.t('songOptions.actions.goToAlbum'),
    icon: ctx => React.createElement(Disc, { size: iconSize.loader, color: ctx.colors.secondary }),
    visible: ctx => !!ctx.song.album.nativeId,
    invoke: ctx => ctx.handlers.goToAlbum(),
  },
  {
    id: 'goToArtist',
    label: ctx => ctx.t('songOptions.actions.goToArtist'),
    icon: ctx => React.createElement(Mic2, { size: iconSize.loader, color: ctx.colors.secondary }),
    visible: ctx => !!ctx.song.artist.name,
    invoke: ctx => ctx.handlers.goToArtist(),
  },
];

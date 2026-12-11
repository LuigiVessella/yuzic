import { spacing, stateLayer, typography } from '@/constants/design';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import {
  BottomSheetModal,
  BottomSheetScrollView,
} from '@gorhom/bottom-sheet';
import { useSelector, useDispatch } from 'react-redux';

import { renderBackdrop } from '@/components/BottomSheetBackdrop';
import { useTheme } from '@/features/theme/useTheme';
import { useRadius } from '@/features/theme/useRadius';
import { useTranslation } from 'react-i18next';
import {
  useDownloaderStates,
  type DownloaderId,
  type DownloaderState,
} from '@/features/downloaders/registry';
import { useAlbumTrackLoader, useAlbumSongLoader } from '@/features/downloaders/albumTracks';
import { runGet } from '@/features/downloaders/runGet';
import { useExternalAlbumStatus } from '@/features/downloaders/useExternalAlbumStatus';
import { HUB_CHOICE, useHubGetAction } from '@/features/wants/useHubGetAction';
import { hubItemsFromSongs } from '@/features/wants/hubGet';
import { providerIdentityOf } from '@/providers/integration/externalStreaming/providerIdentity';
import { setDefaultProvider, setDefaultQualityProfileId } from '@/state/redux/slices/downloadersSlice';
import {
  selectDefaultProviderForActiveServer,
  selectDefaultQualityProfileId,
} from '@/state/redux/selectors/downloadersSelectors';
import { selectActiveServer, selectActiveServerId } from '@/state/redux/selectors/serversSelectors';
import { selectIsWanted } from '@/state/redux/selectors/wantsSelectors';
import { setWantJobRef, type WantOrigin } from '@/state/redux/slices/wantsSlice';
import type { Album } from '@/domain/entities/Album';
import type { ExternalIds } from '@/domain/identity/ExternalIds';
import {
  OptionSheetDivider,
  OptionSheetHeader,
  OptionSheetInfoRow,
  OptionSheetRow,
  OptionSheetSectionLabel,
  optionSheetStyles,
  useOptionSheetBackground,
  useOptionSheetContentStyle,
} from './OptionSheetPrimitives';
import RadioMark from './RadioMark';
import { QualityProfileRows, useQualityProfiles } from './QualityProfiles';
import Touchable from '@/components/Touchable';

interface Props {
  album: Album;
  /**
   * When set, the sheet requests this single track instead of the whole album.
   *
   * `externalIds` is what makes a Hub Get possible for it: the hub addresses a
   * track by a provider id rather than by a name. A track want saved before ids
   * were stored, or one typed in by hand, has none, so it can still be fetched by
   * a downloader — which searches by name — and simply goes without the hub row.
   */
  track?: { title: string; artist: string; localId?: Album['localId']; externalIds?: ExternalIds; durationMs?: number };
  /**
   * The want this Get belongs to, when the sheet was opened from one.
   *
   * Normally the sheet infers it — an album Get wires its job back to a want
   * for that album. A track Get had no way to say which want it was for, so a
   * track want's row could never show its job; naming it here is that way.
   */
  wantLocalId?: Album['localId'];
  /**
   * Where a want created by a hub Get came from.
   *
   * A hub Get is recorded on a want, because that is the only thing in the app
   * that survives the response, so confirming one for an entity that was never
   * saved saves it. That is a decision rather than a fact about origin, so the
   * caller that knows where it was tapped says; `manual` is the honest default.
   */
  wantOrigin?: WantOrigin;
  /** Told when the sheet closes, so a caller that mounted it on demand can
   *  unmount it again rather than leaving it in the tree. */
  onDismiss?: () => void;
  sheetRef: React.RefObject<BottomSheetModal | null>;
}

/**
 * The compact acquisition review. Get always opens this, even when a saved
 * default provider exists for the unit — the confirm tap is what starts a
 * job, never a hidden default. Any provider choice made here is a
 * request-only override unless the user explicitly flips "save as default".
 */
const GetReviewSheet: React.FC<Props> = ({ album, track, wantLocalId, wantOrigin, onDismiss, sheetRef }) => {
  const { t } = useTranslation();
  const { colors, palette } = useTheme();
  const rad = useRadius();
  const dispatch = useDispatch();

  const unit: 'album' | 'track' = track ? 'track' : 'album';
  const localId = wantLocalId ?? (track ? track.localId : album.localId);
  const isWanted = useSelector(localId ? selectIsWanted(localId) : () => false);
  const activeServer = useSelector(selectActiveServer);
  const activeServerId = useSelector(selectActiveServerId);
  const savedDefaults = useSelector(selectDefaultProviderForActiveServer);
  const savedDefaultId = unit === 'album' ? savedDefaults.defaultAlbumProvider : savedDefaults.defaultTrackProvider;
  const savedDefaultQualityProfileId = useSelector(selectDefaultQualityProfileId);

  const downloaders = useDownloaderStates();
  const loadAlbumTracks = useAlbumTrackLoader();
  const loadAlbumSongs = useAlbumSongLoader();
  // The hub is a destination in this same review, not a downloader in the
  // registry: it has no queue and no settings of its own, only the bridge the
  // listener configured and what that bridge says it can acquire.
  const hub = useHubGetAction(localId);
  // A track Get is addressed by the provider id the catalogue gave it, so a
  // single track with none has nothing the hub could look up: not a mistyped
  // name, not a title. Hiding the row says that where a toast after the tap
  // would only apologise for it. An album Get loads its tracks on confirmation,
  // so its addressability is not knowable here — and a partly-addressable album
  // is still worth asking for track by track.
  const hubOffered = hub.available && (unit === 'album' || providerIdentityOf(track?.externalIds) !== null);
  const albumStatus = useExternalAlbumStatus(track ? null : album);
  const alreadyRequested = !track && albumStatus.kind !== 'none';
  // A downloader appears only if it can take the unit being asked for. Lidarr
  // has no way to fetch one track; a track-only downloader (SoulSync) takes an
  // album as its tracks, so every connected downloader can take an album.
  const available = downloaders.filter(
    (d) => d.isConnected && !!(track ? d.def.downloadTrack : d.def.downloadAlbum || d.def.downloadTrack)
  );

  // Preselect the saved default only if it's still available for this unit;
  // otherwise leave it unselected — "ask each time".
  const initialSelection = useMemo(
    () => (savedDefaultId && available.some((d) => d.def.id === savedDefaultId) ? savedDefaultId : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute only when the sheet's inputs change, not on every downloader-state tick
    [savedDefaultId, available.map((d) => d.def.id).join(',')]
  );
  const [selectedId, setSelectedId] = useState<DownloaderId | typeof HUB_CHOICE | null>(initialSelection);
  // Keep the selection in step with the sheet's target unit/default when it
  // changes underneath an already-mounted sheet (e.g. reused across rows).
  const [lastInitialSelection, setLastInitialSelection] = useState(initialSelection);
  if (initialSelection !== lastInitialSelection) {
    setLastInitialSelection(initialSelection);
    setSelectedId(initialSelection);
  }

  const [saveAsDefault, setSaveAsDefault] = useState(false);

  const sheetBg = useOptionSheetBackground();
  const sheetContent = useOptionSheetContentStyle();

  const selected = available.find((d) => d.def.id === selectedId) ?? null;
  const isHub = selectedId === HUB_CHOICE;
  const hubBusy = isHub && hub.pending;

  // A quality profile is offered only for an album Get, and only by a
  // downloader that declares profiles. Fetched lazily once that downloader is
  // chosen and pre-filled from the saved default; changing it here is
  // request-only unless "save as default" is checked.
  const profiles = useQualityProfiles(unit, selected, savedDefaultQualityProfileId);

  const handleGet = (downloader: DownloaderState) => {
    if (alreadyRequested) return;
    // The review is over the moment it is confirmed. Everything after this
    // point reports through the toasts, so the sheet has no reason to stay on
    // screen for it — and every reason not to, since a track-only downloader
    // sends an album one track at a time.
    sheetRef.current?.dismiss();

    // Persist the chosen provider as the unit default only when the user
    // explicitly asked for that — a request-only override never writes here.
    if (saveAsDefault) {
      dispatch(setDefaultProvider({ serverId: activeServerId ?? '', unit, provider: downloader.def.id }));
      // The quality profile follows the same explicit toggle — a
      // bumped-for-this-Get profile only becomes the new default when the
      // user asked to keep it, same as the provider itself.
      if (profiles.visible && activeServerId) {
        dispatch(setDefaultQualityProfileId({ serverId: activeServerId, qualityProfileId: profiles.id }));
      }
    }

    void runGet({
      downloader,
      album,
      track,
      qualityProfileId: profiles.visible ? profiles.id : undefined,
      loadTracks: loadAlbumTracks,
      t,
    }).then(started => {
      // Wire the started job back to the want, if this entity is wanted — Get
      // never requires a Want, so this is a no-op otherwise.
      if (started && localId && isWanted && activeServerId) {
        dispatch(setWantJobRef({
          serverId: activeServerId,
          localId,
          jobRef: { downloader: downloader.def.id, requestedAt: Date.now() },
        }));
      }
    });
  };

  /**
   * The same confirmation, sent to the hub.
   *
   * An album is one Get per track and nothing else: the hub's lifecycle moves on
   * a track's provider id, so an album-sized request would have no state to
   * report and no key to recover. The row's badge is derived from the batch, which
   * is why an album can be half-downloaded and say so.
   */
  const handleHubGet = () => {
    if (!localId || hub.pending) return;
    // As with a downloader: the review ends at the confirm tap, and what follows
    // reports through the row and the toasts.
    sheetRef.current?.dismiss();
    void hub.confirm(track
      ? {
        localId,
        unit: 'track',
        title: track.title,
        artist: track.artist,
        album: album.title,
        cover: album.cover,
        origin: wantOrigin ?? 'manual',
        externalIds: track.externalIds,
        durationMs: track.durationMs,
      }
      : {
        localId,
        unit: 'album',
        title: album.title,
        artist: album.artist.name,
        cover: album.cover,
        origin: wantOrigin ?? 'album-page',
        externalIds: album.externalIds,
        tracks: async () => hubItemsFromSongs(album, await loadAlbumSongs(album)),
      });
  };

  const headerTitle = track ? track.title : album.title;
  const headerSubtext = track ? track.artist : album.artist.name;
  const requestingQuery = track
    ? `${track.title} — ${track.artist}`
    : `${album.title} — ${album.artist.name}${album.externalIds?.mbid ? ` (mbid: ${album.externalIds.mbid})` : ''}`;

  return (
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      backdropComponent={renderBackdrop}
      stackBehavior="push"
      handleIndicatorStyle={{ backgroundColor: colors.border }}
      backgroundStyle={[optionSheetStyles.sheetBackground, sheetBg]}
      onDismiss={onDismiss}
    >
      <BottomSheetScrollView style={sheetBg} contentContainerStyle={sheetContent}>
        <OptionSheetHeader cover={album.cover} title={headerTitle} subtitle={headerSubtext} />

        <OptionSheetDivider />

        <OptionSheetInfoRow
          label={t('externalAlbum.review.targetServer')}
          value={activeServer?.serverUrl ?? t('externalAlbum.review.noServer')}
        />

        <OptionSheetDivider />

        <OptionSheetSectionLabel label={t('externalAlbum.download.chooseService')} />

        {available.map((downloader) => {
          const isSelected = selectedId === downloader.def.id;
          return (
            <OptionSheetRow
              key={downloader.def.id}
              label={downloader.def.label}
              description={t(downloader.def.descriptionKey)}
              onPress={() => setSelectedId(downloader.def.id)}
              labelColor={isSelected ? colors.secondary : undefined}
              trailing={<RadioMark selected={isSelected} />}
            />
          );
        })}

        {hubOffered && (
          <OptionSheetRow
            label={t('externalAlbum.review.hub')}
            description={t('externalAlbum.review.hubDescription')}
            onPress={() => setSelectedId(HUB_CHOICE)}
            labelColor={isHub ? colors.secondary : undefined}
            trailing={<RadioMark selected={isHub} />}
          />
        )}

        {/* Quality-profile override slot — request-only unless "save as
            default" is checked below, and drawn only when it applies. */}
        <QualityProfileRows choice={profiles} />

        <OptionSheetDivider />

        <View style={styles.requestingRow}>
          <Text style={[styles.requestingLabel, { color: colors.subtext }]}>
            {t('externalAlbum.review.requesting')}
          </Text>
          <Text style={[styles.requestingValue, { color: colors.secondary }]} numberOfLines={2}>
            {requestingQuery}
          </Text>
          {unit === 'album' && selected && !selected.def.downloadAlbum && (
            <Text style={[styles.requestingLabel, { color: colors.subtext }]}>{t('externalAlbum.review.perTrack')}</Text>
          )}
        </View>

        {selected && (
          <Touchable
            style={styles.saveDefaultRow}
            onPress={() => setSaveAsDefault((v) => !v)}
          >
            <View
              style={[
                styles.checkbox,
                { borderColor: colors.border, borderRadius: rad.card },
                saveAsDefault && { backgroundColor: colors.secondary, borderColor: colors.secondary },
              ]}
            />
            <Text style={[styles.saveDefaultLabel, { color: colors.subtext }]}>
              {unit === 'album'
                ? t('externalAlbum.review.saveAsDefaultAlbums')
                : t('externalAlbum.review.saveAsDefaultTracks')}
            </Text>
          </Touchable>
        )}

        <Touchable
          style={[
            styles.getButton,
            { backgroundColor: colors.secondary, borderRadius: rad.card },
            (!isHub && !selected) || alreadyRequested || hubBusy
              ? styles.getButtonDisabled
              : undefined,
          ]}
          onPress={() => (isHub ? handleHubGet() : selected && handleGet(selected))}
          disabled={(!isHub && !selected) || alreadyRequested || hubBusy}
        >
          {/* Knocked out of the filled button, so it needs the page colour
              itself — `colors.background` is transparent over a background
              image, which left the button with no label at all. */}
          <Text style={[styles.getButtonLabel, { color: palette.background }]}>
            {hubBusy
              ? t('externalAlbum.review.hubRequested')
              : alreadyRequested
              ? albumStatus.kind === 'in_library'
                ? t('externalAlbum.menu.inLibrary')
                : t(`wants.status.${albumStatus.kind}`, { progress: albumStatus.kind === 'downloading' ? albumStatus.progress : undefined })
              : unit === 'album' ? t('externalAlbum.menu.get') : t('externalAlbum.menu.getSong')}
          </Text>
        </Touchable>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
};

export default GetReviewSheet;

const styles = StyleSheet.create({
  requestingRow: {
    marginTop: spacing.sm,
  },
  requestingLabel: {
    ...typography.caption,
    fontWeight: '500',
    marginBottom: spacing.xxs,
  },
  requestingValue: {
    ...typography.rowSubtitle,
  },
  saveDefaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderWidth: 2,
    marginRight: spacing.md,
  },
  saveDefaultLabel: {
    ...typography.rowSubtitle,
  },
  getButton: {
    marginTop: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  getButtonDisabled: {
    opacity: stateLayer.mutedOpacity,
  },
  getButtonLabel: {
    ...typography.rowTitle,
    fontWeight: '600',
  },
});

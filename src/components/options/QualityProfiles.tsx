import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import SpinningLoaderCircle from '@/components/SpinningLoaderCircle';
import { spacing } from '@/constants/design';
import type { DownloaderState, QualityProfile } from '@/features/downloaders/registry';
import { useTheme } from '@/features/theme/useTheme';
import { useIconSize } from '@/features/theme/useIconSize';
import {
  OptionSheetRow,
  OptionSheetSectionLabel,
} from './OptionSheetPrimitives';
import RadioMark from './RadioMark';

/**
 * The quality-profile slot of an acquisition review.
 *
 * Split out of the review sheet because it is a request-scoped override with a
 * fetch attached, and the fetch — not the review — is what made that sheet too
 * long to read. Nothing is persisted here: the chosen id travels back to the
 * caller, which saves it only when the listener explicitly asked to.
 */

/** What the review needs to know about profiles, and nothing more. */
interface QualityProfileChoice {
  /** Whether the section earns its place: an album, from a downloader that
   *  declares profiles. A track Get has no profile to pick, and a downloader
   *  that does not declare them has nothing to list. */
  visible: boolean;
  loading: boolean;
  profiles: QualityProfile[];
  /** The chosen id, seeded from the saved default and reset when the downloader
   *  changes — the same rule the sheet applies to the provider itself. */
  id: number | undefined;
  choose: (id: number) => void;
}

export function useQualityProfiles(
  unit: 'album' | 'track',
  selected: DownloaderState | null,
  savedDefaultId: number | undefined,
): QualityProfileChoice {
  const getQualityProfiles = selected?.def.getQualityProfiles;
  const visible = unit === 'album' && !!getQualityProfiles;
  const [profiles, setProfiles] = useState<QualityProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [id, setId] = useState<number | undefined>(savedDefaultId);

  useEffect(() => {
    if (!visible || !selected || !getQualityProfiles) return;
    setId(savedDefaultId);
    let cancelled = false;
    setLoading(true);
    getQualityProfiles(selected.config)
      .then(list => { if (!cancelled) setProfiles(list); })
      .catch(() => { if (!cancelled) setProfiles([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch when the chosen downloader changes, not on every downloader-state tick
  }, [visible, selected?.def.id, savedDefaultId]);

  return { visible, loading, profiles, id, choose: setId };
}

/**
 * The section as drawn: a heading, a spinner while the profiles are being read,
 * then one radio row each. Empty is rendered as nothing at all — a heading over
 * an empty list reads as a downloader that is broken rather than one that has no
 * profiles to offer.
 */
export function QualityProfileRows({ choice }: { choice: QualityProfileChoice }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icons = useIconSize();
  if (!choice.visible) return null;

  return (
    <>
      <OptionSheetSectionLabel label={t('externalAlbum.review.qualityProfile')} />
      {choice.loading ? (
        <View style={styles.loading}>
          <SpinningLoaderCircle size={icons.row} color={colors.subtext} />
        </View>
      ) : (
        choice.profiles.map(profile => {
          const isSelected = choice.id === profile.id;
          return (
            <OptionSheetRow
              key={profile.id}
              label={profile.name}
              onPress={() => choice.choose(profile.id)}
              labelColor={isSelected ? colors.secondary : undefined}
              trailing={<RadioMark selected={isSelected} />}
            />
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    paddingVertical: spacing.roomy,
    alignItems: 'center',
  },
});

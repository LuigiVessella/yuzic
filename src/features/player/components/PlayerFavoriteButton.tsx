import React from 'react';
import { StyleSheet } from 'react-native';
import { Heart } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import Touchable from '@/components/Touchable';
import { controlSize, iconSize, onDark, spacing, statusColor } from '@/constants/design';
import type { Song } from '@/domain/entities/Song';
import { useSongFavorite } from '@/features/favorites/useSongFavorite';

/**
 * The player's heart, over the *recording* rather than over the row it was
 * opened from.
 *
 * The same song reaches the player four ways — a library track, a Deezer
 * result, a recommendation played through the bridge, a track that arrived by
 * Get and kept the heart it was favorited with. One control therefore has to
 * read one state and write in every place that state is kept, which is what
 * `useSongFavorite` is: the same writer the playing bar, the rows and the
 * option sheets use, so four surfaces cannot disagree about one recording.
 *
 * The state is announced through `accessibilityState` rather than a label that
 * changes with it, which is the app's control-naming rule: a label flipping
 * between "add to" and "remove from" reads aloud as two different buttons.
 */
export default function PlayerFavoriteButton({ song }: { song: Song }) {
  const { t } = useTranslation();
  const { isFavorite, isBusy, toggle } = useSongFavorite(song);

  return (
    <Touchable
      testID="playing-favorite"
      accessibilityRole="button"
      accessibilityLabel={t('a11y.player.favorite')}
      accessibilityState={{ selected: isFavorite, disabled: isBusy }}
      disabled={isBusy}
      feedback="control"
      style={styles.button}
      onPress={() => toggle({
        t,
        favorite: {
          title: song.title,
          artist: song.artist.name,
          cover: song.album.cover.kind === 'none' ? song.cover : song.album.cover,
        },
        addedKey: 'songOptions.toasts.addedToFavorites',
        removedKey: 'songOptions.toasts.removedFromFavorites',
        addedOfflineKey: 'songOptions.toasts.addedToFavoritesOffline',
        removedOfflineKey: 'songOptions.toasts.removedFromFavoritesOffline',
        failedKey: 'songOptions.toasts.updateFavoritesFailed',
      })}
    >
      <Heart
        size={iconSize.large}
        color={isFavorite ? statusColor.favorite : onDark.subtext}
        fill={isFavorite ? statusColor.favorite : 'none'}
      />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: controlSize.minimumTarget,
    minHeight: controlSize.minimumTarget,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
  },
});

import { contentWidth, controlSize, spacing } from '@/constants/design';

export function quickPickGrid(windowWidth: number, textScale = 1) {
  const width = Math.min(windowWidth, contentWidth.readable);
  const columns = width >= 320 * Math.max(1, textScale) ? 2 : 1;
  const tile = (width - spacing.page * 2 - spacing.sm * (columns - 1)) / columns;
  // The artwork and the menu share the card's top row and the label spans the
  // card beneath them, so a narrow tile loses artwork scale rather than text.
  const cover = tile < 170 ? controlSize.compactMediaRowArt - spacing.xs : controlSize.compactMediaRowArt;
  return { width, columns, tile, cover };
}

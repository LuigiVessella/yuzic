import { normalizeName } from '@/domain/identity/matching';
import { recordingVersion, type MusicIdentity } from '@/domain/identity/musicIdentity';
import type { MbRecording } from './index';

/** Artist affinity is a weaker claim than the exact recording. Preserve the
 * structured credits and ask whether their primary artist is consistent. */
export function corroborateArtistSeed(title: string, artist: string, result: { rows: MbRecording[]; complete: boolean }) {
  if (!result.complete) return { outcome: 'incomplete' } as const;
  const normalizeCredit = (name: string) => normalizeName(name.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+/gi, ' & '));
  const seedArtist = normalizeCredit(artist);
  const ids = new Set<string | undefined>();
  for (const row of result.rows) {
    if (row.video || normalizeName(row.title) !== normalizeName(title)) continue;
    const credit = row['artist-credit'] ?? [];
    const primary = credit[0];
    if (!primary) continue;
    const names = credit.map(entry => entry.name ?? entry.artist.name).join(' & ');
    const printed = credit.map((entry, index) =>
      (entry.name ?? entry.artist.name) + (entry.joinphrase ?? (index < credit.length - 1 ? ' & ' : ''))).join('');
    if ([primary.artist.name, primary.name ?? '', names, printed].some(name => normalizeCredit(name) === seedArtist)) {
      ids.add(primary.artist.id);
    }
  }
  if (ids.size > 1) return { outcome: 'ambiguous' } as const;
  const [id] = ids;
  if (id) return { outcome: 'resolved', id } as const;
  return { outcome: ids.size ? 'incomplete' : 'missing' } as const;
}

/** Match catalogue evidence for recommendations. This says nothing about the audio SoulSync selected. */
export function corroborateRecordingSeed(
  seed: MusicIdentity, result: { rows: MbRecording[]; complete: boolean },
  unresolved?: (reason: 'ambiguous' | 'missing' | 'insufficient-evidence') => void,
) {
  if (!result.complete || !seed.artist || !seed.durationSeconds && !seed.album && !seed.ids?.isrc) {
    unresolved?.('insufficient-evidence');
    return null;
  }
  const title = normalizeName(seed.title);
  const artist = normalizeName(seed.artist);
  const album = normalizeName(seed.album ?? '');
  const isrc = seed.ids?.isrc?.toUpperCase();
  const requestedVersion = normalizeName(seed.version ?? recordingVersion(seed.title));
  const plausible = new Map<string, { duration: boolean; album: boolean; isrc: boolean }>();

  for (const recording of result.rows) {
    if (!recording.id || recording.video || normalizeName(recording.title) !== title) continue;
    const credit = recording['artist-credit'] ?? [];
    const names = credit.map((entry, i) =>
      (entry.name ?? entry.artist.name) + (entry.joinphrase ?? (i < credit.length - 1 ? ' & ' : ''))).join('');
    if (normalizeName(names) !== artist && !(credit.length === 1 && normalizeName(credit[0].artist.name) === artist)) continue;
    const selectedVersion = normalizeName(recordingVersion(recording.title) || recordingVersion(`(${recording.disambiguation ?? ''})`));
    if (selectedVersion !== requestedVersion) continue;
    const haveDuration = Boolean(seed.durationSeconds && recording.length && recording.length > 0);
    const duration = haveDuration && Math.abs(recording.length! / 1000 - seed.durationSeconds!) <= 5;
    if (haveDuration && !duration) continue;
    const codes = recording.isrcs?.map(code => code.toUpperCase()) ?? [];
    if (isrc && codes.length && !codes.includes(isrc)) continue;
    const releaseMatches = Boolean(album && recording.releases?.some(release =>
      [release.title, release['release-group']?.title].some(name => name && normalizeName(name) === album)));
    plausible.set(recording.id, { duration, album: releaseMatches, isrc: Boolean(isrc && codes.includes(isrc)) });
  }

  const byIsrc = [...plausible].filter(([, evidence]) => evidence.isrc);
  if (byIsrc.length === 1) return byIsrc[0][0];
  if (plausible.size !== 1) {
    unresolved?.(plausible.size ? 'ambiguous' : 'missing');
    return null;
  }
  const [id, evidence] = [...plausible][0];
  if (!evidence.duration && !evidence.album) unresolved?.('insufficient-evidence');
  return evidence.duration || evidence.album ? id : null;
}

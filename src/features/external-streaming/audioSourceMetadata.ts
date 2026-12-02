import { normalizeName } from '@/domain/identity/matching';
import { recordingVersion } from '@/domain/identity/musicIdentity';

const PRESENTATION = /\s*[([]\s*(?:(?:official\s+)?(?:music\s+video|video|audio|lyrics?|lyric\s+video|visuali[sz]er)|HD|4K)\s*[)\]]$/i;
const FEATURE = /\s*(?:\(\s*(?:feat\.?|ft\.?|featuring)\s+([^)]+)\)|\[\s*(?:feat\.?|ft\.?|featuring|con|with|avec)\s+([^\]]+)\])/i;
const SEPARATORS = [' - ', ': ', ' · ', ' | '];

export function normalizedAudioText(value: string) {
  return normalizeName(value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
    .replace(/[’‘ʼ]/g, "'").replace(/[‐‑‒–—−]/g, '-').replace(/[“”]/g, '"'))
    .replace(/\s+([,.!?])/g, '$1').replace(/[.!?]+$/, '');
}

export function audioCredit(credit: string) {
  return normalizedAudioText(credit.replace(FEATURE, (_match, parenthetical, bracketed) => ' & ' + (parenthetical ?? bracketed))
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+|,\s+|\s+×\s+/gi, ' & ').replace(/\s*&\s*/g, ' & '));
}

export function withAudioFeature(artist: string, featuring: string) {
  const lead = audioCredit(artist);
  const guest = audioCredit(featuring);
  return lead && guest && lead !== guest && !lead.endsWith(` & ${guest}`) ? `${lead} & ${guest}` : lead;
}

export function pairedArtist(title: string, track: string) {
  for (const separator of SEPARATORS) {
    if (title.endsWith(separator + track)) return title.slice(0, -(separator.length + track.length)).trim();
    if (title.startsWith(track + separator)) return title.slice(track.length + separator.length).trim();
  }
  return '';
}

export function audioTitle(original: string, expectedTitle?: string) {
  let title = original.trim();
  while (PRESENTATION.test(title)) title = title.replace(PRESENTATION, '').trimEnd();
  const credit = title.match(FEATURE);
  const featuring = credit?.[1] ?? credit?.[2] ?? '';
  const creditQualifier = credit ? normalizedAudioText(credit[0].trim().slice(1, -1)) : '';
  title = title.replace(FEATURE, '').trimEnd();
  const unqualified = normalizedAudioText(title);
  const bracketed = title.match(/\s*(?:\(([^()]+)\)|\[([^[\]]+)\])$/);
  const suffix = bracketed?.[0] ?? title.match(/\s+[-–—]\s+[^–—-]+$/)?.[0] ?? '';
  const alreadyMatches = expectedTitle && (unqualified === expectedTitle || pairedArtist(unqualified, expectedTitle));
  const version = alreadyMatches ? '' : recordingVersion(suffix);
  if (version) title = title.slice(0, -suffix.length);
  // An unclassified suffix can be a subtitle or alternative title. Keep it in
  // the title and do not use it as an alias without separate catalogue evidence.
  const literalSuffix = version ? '' : normalizedAudioText(bracketed?.[1] ?? bracketed?.[2] ?? '');
  return { original, title: normalizedAudioText(title), version: normalizedAudioText(version), featuring, literalSuffix, creditQualifier };
}

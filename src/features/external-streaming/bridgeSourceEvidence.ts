import { songIdentity } from '@/domain/identity/musicIdentity';
import type { Song } from '@/domain/entities/Song';
import { BridgeError, type BridgeFieldProvenance, type BridgeSelectedSource } from '@/providers/integration/externalStreaming/client';
import { audioCredit, audioTitle, normalizedAudioText, pairedArtist, statedTitleCredit, withAudioFeature } from './audioSourceMetadata';

function isMusicCredit(origin: BridgeFieldProvenance | undefined, selected: BridgeSelectedSource) {
  if (!origin) return selected.metadataOrigin === 'filenameHeuristic';
  return origin !== 'channel';
}

/** The Bridge describes the selected recording. It does not attest its MBID/ISRC. */
export function bridgeSourceEvidence(song: Song, selected: BridgeSelectedSource | null) {
  const ambiguous = (reason: string) => ({ outcome: 'ambiguous', reason } as const);
  const incompatible = (reason: string) => ({ outcome: 'incompatible', reason } as const);
  if (!selected) return ambiguous('missing-source-metadata');

  const expected = songIdentity(song);
  const track = audioTitle(expected.title);
  const artist = withAudioFeature(expected.artist ?? '', track.featuring);
  // A catalogue title can state its own co-credit in a wording the title parser
  // keeps inside the title — `Amica (con Madame)` — while another catalogue
  // files the same recording as `Amica (con Madame) (feat. Madame)`. The source
  // then repeats the expected credit rather than contradicting it, so both
  // spellings of the credit are the identity. A title suffix that is not a
  // credit (`(Part II)`, `(Due vite)`) leaves the expected credit unchanged.
  const stated = statedTitleCredit(track.literalSuffix);
  const credits = stated ? [artist, withAudioFeature(artist, stated)] : [artist];

  if (!artist) return ambiguous('missing-expected-artist');
  if (!track.title) return ambiguous('missing-expected-title');
  if (expected.durationSeconds && selected.durationMs &&
    Math.abs(expected.durationSeconds * 1000 - selected.durationMs) > 5000) return incompatible('duration-mismatch');

  const origin = selected.fieldProvenance;
  const structuredTitle = selected.sourceTitle?.trim();
  const suppliedTitle = structuredTitle || (selected.metadataOrigin !== 'filenameHeuristic' ? selected.displayTitle?.trim() : undefined);
  if (!suppliedTitle) return ambiguous('missing-title');
  if (origin?.title === 'channel') return ambiguous('unconfirmed-title');
  const source = audioTitle(suppliedTitle, track.title);
  const paired = source.title === track.title ? '' : pairedArtist(source.title, track.title);
  if (source.title !== track.title && !paired) {
    return incompatible(structuredTitle ? 'title-mismatch' : 'credit-or-title-mismatch');
  }
  // A legacy display label needs to explicitly pair the title with a credit.
  if (!structuredTitle && !paired) return ambiguous('missing-artist');

  const suppliedVersion = normalizedAudioText(selected.sourceVersion ?? '');
  // Some Bridge responses also copied a literal suffix into version. Count
  // that text once when the full title already classified it elsewhere.
  const duplicatedSuffix = suppliedVersion === source.literalSuffix || suppliedVersion === source.creditQualifier;
  const version = origin?.version === 'titleText' && duplicatedSuffix ? '' : suppliedVersion;
  if (version && source.version && version !== source.version) return incompatible('version-conflict');
  if (origin?.version === 'channel' && version && !source.version) return ambiguous('unconfirmed-version');
  if ((version || source.version) !== track.version) return incompatible('version-mismatch');

  const label = structuredTitle && selected.displayTitle ? audioTitle(selected.displayTitle, track.title) : undefined;
  const pairedLabel = label && pairedArtist(label.title, track.title);
  const labelFeature = label && (label.title === track.title || pairedLabel) ? label.featuring : '';
  if (source.featuring && labelFeature && audioCredit(source.featuring) !== audioCredit(labelFeature)) {
    return incompatible('artist-credit-conflict');
  }
  const featuring = source.featuring || labelFeature;
  const suppliedArtist = selected.sourceArtist?.trim() ?? '';
  const credit = isMusicCredit(origin?.artist, selected) ? withAudioFeature(suppliedArtist, featuring) : '';
  const textCredit = withAudioFeature(paired, featuring);
  if (credit && textCredit && credit !== textCredit) return incompatible('artist-credit-conflict');
  if ((credit || textCredit) && !credits.includes(credit || textCredit)) return incompatible('artist-mismatch');
  const labelCredit = withAudioFeature(pairedLabel || '', featuring);
  if (labelCredit && !credits.includes(labelCredit)) return incompatible('artist-credit-conflict');
  if (label?.version && label.version !== track.version) return incompatible('version-conflict');
  if (featuring && !credits.some(credited => credited.endsWith(` & ${audioCredit(featuring)}`))) return incompatible('artist-mismatch');

  // A channel contributes only when it names the whole credit.
  const channel = origin?.artist === 'channel' ||
    !origin?.artist && selected.metadataOrigin === 'sourceResult' && selected.sourceType === 'youtube';
  const matchingChannel = channel && audioCredit(suppliedArtist.replace(/\s+-\s+Topic$/i, '')) === artist;
  if (!credit && !textCredit && !labelCredit && !matchingChannel) return ambiguous(suppliedArtist ? 'unconfirmed-artist-credit' : 'missing-artist');
  if (!expected.durationSeconds || !selected.durationMs) return ambiguous('missing-duration');
  return { outcome: 'compatible', reason: matchingChannel && !credit && !textCredit && !labelCredit
    ? 'channel-title-and-duration-unverified' : 'text-and-duration-unverified' } as const;
}

type BridgeCompatibility = ReturnType<typeof bridgeSourceEvidence>;

export function bridgeEvidenceFields(result: BridgeCompatibility, selected: BridgeSelectedSource | null) {
  return { ...result, identityStatus: selected?.identityStatus, metadataOrigin: selected?.metadataOrigin,
    titleOrigin: selected?.fieldProvenance?.title, artistOrigin: selected?.fieldProvenance?.artist,
    versionOrigin: selected?.fieldProvenance?.version };
}

export function requireBridgeCompatibility(result: BridgeCompatibility, confirmedAmbiguous = false) {
  if (result.outcome === 'compatible' || (result.outcome === 'ambiguous' && confirmedAmbiguous)) return;
  throw new BridgeError(result.outcome === 'ambiguous' ? 'AMBIGUOUS_SOURCE' : 'INCOMPATIBLE_SOURCE');
}


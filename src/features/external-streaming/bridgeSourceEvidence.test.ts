import type { Song } from '@/domain/entities/Song';
import { normalizeName } from '@/domain/identity/matching';
import { recordingVersion } from '@/domain/identity/musicIdentity';
import type { BridgeSelectedSource } from '@/providers/integration/externalStreaming/client';
import { audioTitle } from './audioSourceMetadata';
import { bridgeEvidenceFields, bridgeSourceEvidence, requireBridgeCompatibility } from './bridgeSourceEvidence';

const song = { title: 'Song', artist: { name: 'Artist' }, album: { title: 'Album' }, contentKind: 'song', durationSeconds: 200,
  externalIds: {}, provenance: { origin: 'integration' } } as Song;
const source: BridgeSelectedSource = {
  selectionId: 'fixture', sourceType: 'unknown', metadataOrigin: 'filenameHeuristic',
  sourceArtist: 'Artist', sourceTitle: 'Song', durationMs: 200_000, identityStatus: 'unverified',
};

it.each([
  [null, 'ambiguous', 'missing-source-metadata'],
  [{ ...source, sourceTitle: undefined }, 'ambiguous', 'missing-title'],
  [{ ...source, sourceArtist: undefined }, 'ambiguous', 'missing-artist'],
  [{ ...source, durationMs: undefined }, 'ambiguous', 'missing-duration'],
  [{ ...source, sourceTitle: 'Cover' }, 'incompatible', 'title-mismatch'],
  [{ ...source, sourceArtist: 'Other' }, 'incompatible', 'artist-mismatch'],
  [{ ...source, sourceVersion: 'Live' }, 'incompatible', 'version-mismatch'],
  [{ ...source, durationMs: 230_000 }, 'incompatible', 'duration-mismatch'],
  [source, 'compatible', 'text-and-duration-unverified'],
] as const)('classifies source evidence %# without treating catalogue metadata as audio identity', (metadata, outcome, reason) => {
  expect(bridgeSourceEvidence(song, metadata)).toEqual({ outcome, reason });
});

const video: BridgeSelectedSource = { ...source, sourceType: 'youtube', metadataOrigin: 'sourceResult',
  fieldProvenance: { title: 'videoTitle', artist: 'channel' } };

it.each(['musicCatalog', 'providerCatalog'] as const)('accepts matching %s credits independently of the display label', origin => {
  expect(bridgeSourceEvidence(song, { ...source, displayTitle: 'Browse label', metadataOrigin: 'sourceResult',
    fieldProvenance: { title: origin, artist: origin } })).toEqual({ outcome: 'compatible', reason: 'text-and-duration-unverified' });
});

it.each([
  [{ ...video, sourceArtist: 'Uploader' }, 'ambiguous', 'unconfirmed-artist-credit'],
  [{ ...video, sourceArtist: undefined }, 'ambiguous', 'missing-artist'],
  [{ ...video, sourceArtist: 'Artist - Topic' }, 'compatible', 'channel-title-and-duration-unverified'],
  [{ ...video, sourceTitle: 'Artist - Song [Official Audio]', sourceArtist: 'Uploader' }, 'compatible', 'text-and-duration-unverified'],
  [{ ...video, sourceTitle: 'Other - Song', sourceArtist: 'Artist' }, 'incompatible', 'artist-mismatch'],
  [{ ...video, sourceTitle: 'Artist - Song (Live)' }, 'incompatible', 'version-mismatch'],
  [{ ...video, sourceTitle: 'Artist - Song (2015 remaster)' }, 'incompatible', 'version-mismatch'],
  [{ ...video, sourceTitle: 'Artist - Song (Cover)' }, 'incompatible', 'version-mismatch'],
  [{ ...video, sourceTitle: 'Artist - Song (Club Remix)' }, 'incompatible', 'version-mismatch'],
  [{ ...video, sourceTitle: 'Artist - Song', durationMs: 245_000 }, 'incompatible', 'duration-mismatch'],
  [{ ...video, sourceTitle: 'Artist - Song (Live)', sourceVersion: 'Studio' }, 'incompatible', 'version-conflict'],
  [{ ...video, fieldProvenance: undefined, sourceArtist: 'Uploader' }, 'ambiguous', 'unconfirmed-artist-credit'],
  [{ ...video, metadataOrigin: undefined, sourceArtist: 'Uploader', sourceTitle: 'Artist - Song' }, 'compatible', 'text-and-duration-unverified'],
  [{ ...video, fieldProvenance: { artist: 'providerCatalog' }, sourceTitle: 'Other - Song' }, 'incompatible', 'artist-credit-conflict'],
  [{ ...video, fieldProvenance: { artist: 'providerCatalog' }, displayTitle: 'Other - Song' }, 'incompatible', 'artist-credit-conflict'],
  [{ ...video, displayTitle: 'Other - Song' }, 'incompatible', 'artist-credit-conflict'],
  [{ ...video, sourceTitle: undefined, displayTitle: 'Song' }, 'ambiguous', 'missing-artist'],
] as const)('considers video metadata and field provenance independently %#', (metadata, outcome, reason) => {
  expect(bridgeSourceEvidence(song, metadata)).toEqual({ outcome, reason });
});

it('uses complete featuring credits from the title or structured catalogue', () => {
  const seed = { ...song, artist: { ...song.artist, name: 'Artist feat. Guest' } };
  const catalogue = { ...video, sourceArtist: 'Artist & Guest', fieldProvenance: { artist: 'musicCatalog' as const } };
  expect(bridgeSourceEvidence(seed, catalogue).outcome).toBe('compatible');
  expect(bridgeSourceEvidence(seed, { ...video, sourceArtist: 'Uploader', sourceTitle: 'Artist - Song (feat. Guest)' }).outcome)
    .toBe('compatible');
  expect(bridgeSourceEvidence(seed, { ...video, sourceArtist: 'Artist', sourceTitle: 'Song' }).outcome).toBe('ambiguous');
});

it('preserves old paired labels and accepts exact live editions without conflating them', () => {
  const old = { selectionId: 'old', sourceType: 'unknown', displayTitle: 'Artist - Song',
    durationMs: 200_000, identityStatus: 'unverified' } as const;
  expect(bridgeSourceEvidence(song, old).outcome).toBe('compatible');
  expect(bridgeSourceEvidence({ ...song, title: 'Song (Live)' }, { ...old, displayTitle: 'Artist - Song (Live)' }).outcome)
    .toBe('compatible');
  expect(bridgeSourceEvidence({ ...song, title: 'Cover Me' }, { ...old, displayTitle: 'Artist - Cover Me' }).outcome)
    .toBe('compatible');
});

it.each([
  { kind: 'case and spacing', original: '  À   demain (River Song) ', normalized: 'à demain (river song)',
    version: '', supplied: 'À demain (River Song)', outcome: 'compatible' },
  { kind: 'alternate language title', original: 'À demain (River Song)', normalized: 'à demain (river song)',
    version: '', supplied: 'River Song', outcome: 'incompatible' },
  { kind: 'subtitle', original: 'Song (Part II)', normalized: 'song (part ii)',
    version: '', supplied: 'Song', outcome: 'incompatible' },
  { kind: 'musical edition', original: 'Song (Live in Rome)', normalized: 'song (live in rome)',
    version: 'Live in Rome', supplied: 'Song', outcome: 'incompatible' },
] as const)('distinguishes original and normalized titles for $kind without changing policy', row => {
  expect(normalizeName(row.original)).toBe(row.normalized);
  expect(recordingVersion(row.original)).toBe(row.version);
  expect(bridgeSourceEvidence({ ...song, title: row.original }, { ...source, sourceTitle: row.supplied }).outcome).toBe(row.outcome);
});

it('records controlled provenance without the private source labels', () => {
  const selected = { ...video, sourceArtist: 'Uploader fixture', displayTitle: 'Private label fixture' };
  const evidence = bridgeSourceEvidence(song, selected);
  expect(() => requireBridgeCompatibility(evidence)).toThrow('AMBIGUOUS_SOURCE');
  expect(() => requireBridgeCompatibility(evidence, true)).not.toThrow();
  const fields = bridgeEvidenceFields(evidence, selected);
  expect(fields).toEqual(expect.objectContaining({
    outcome: 'ambiguous', reason: 'unconfirmed-artist-credit', artistOrigin: 'channel', identityStatus: 'unverified',
  }));
  expect(JSON.stringify(fields)).not.toMatch(/Uploader fixture|Private label fixture/);
});

const requested = { ...song, title: 'La dernière chanson (Due vite)', artist: { ...song.artist, name: 'Marco Mengoni' } };
const catalogue = { ...video, sourceArtist: 'Marco Mengoni', fieldProvenance: { title: 'musicCatalog', artist: 'musicCatalog' } } as const;

it.each([
  ['La dernière chanson (Due vite)', 'compatible', 'text-and-duration-unverified'],
  ['LA DERNIÈRE CHANSON (DUE VITE)', 'compatible', 'text-and-duration-unverified'],
  ['La dernière chanson', 'incompatible', 'title-mismatch'],
  ['Due vite', 'incompatible', 'title-mismatch'],
  ['La dernière chanson (Due vite) [con Julien Lieb]', 'incompatible', 'artist-mismatch'],
  ['La dernière chanson (Due vite) (Live)', 'incompatible', 'version-mismatch'],
  ['La dernière chanson (Due vite) [Dance Remix]', 'incompatible', 'version-mismatch'],
] as const)('classifies the Hub title %s by its actual credit and edition', (sourceTitle, outcome, reason) => {
  const evidence = bridgeSourceEvidence(requested, { ...catalogue, sourceTitle });
  expect(evidence).toEqual({ outcome, reason });
  if (outcome === 'incompatible') expect(() => requireBridgeCompatibility(evidence, true)).toThrow('INCOMPATIBLE_SOURCE');
});

it('keeps the parenthetical title and ignores its duplicate reported as a title-derived version', () => {
  const selected = { ...catalogue, sourceTitle: requested.title, sourceVersion: 'Due Vite',
    fieldProvenance: { ...catalogue.fieldProvenance, version: 'titleText' as const } };
  expect(bridgeSourceEvidence(requested, selected).outcome).toBe('compatible');
  expect(bridgeSourceEvidence(requested, { ...selected, sourceTitle: 'La Dernière Chanson' }).reason).toBe('title-mismatch');
  expect(bridgeSourceEvidence(requested, {
    ...selected, fieldProvenance: { ...catalogue.fieldProvenance, version: 'musicCatalog' },
  }).reason).toBe('version-mismatch');
  expect(audioTitle(requested.title)).toMatchObject({
    original: requested.title, title: 'la derniere chanson (due vite)', literalSuffix: 'due vite', version: '',
  });
});

it('preserves a guest credited only in the source label and accepts the correct collaboration', () => {
  const selected = { ...catalogue, sourceTitle: requested.title, displayTitle: `${requested.title} [con Julien Lieb]` };
  expect(bridgeSourceEvidence(requested, selected).reason).toBe('artist-mismatch');
  const duet = { ...requested, artist: { ...requested.artist, name: 'Marco Mengoni feat. Julien Lieb' } };
  expect(bridgeSourceEvidence(duet, selected).outcome).toBe('compatible');
  const sourceTitle = `${requested.title} [con Julien Lieb]`;
  expect(bridgeSourceEvidence(requested, { ...catalogue, sourceTitle, sourceVersion: 'con Julien Lieb',
    fieldProvenance: { ...catalogue.fieldProvenance, version: 'titleText' } }).reason).toBe('artist-mismatch');
});

it('normalizes display punctuation and diacritics while retaining title parentheses', () => {
  const expected = { ...song, title: 'L’été (With a Friend) [Part II]' };
  expect(audioTitle(expected.title).title).toBe("l'ete (with a friend) [part ii]");
  expect(bridgeSourceEvidence(expected, { ...source, sourceTitle: "L'ETE (WITH A FRIEND)  [Part II]!" }).outcome).toBe('compatible');
  expect(bridgeSourceEvidence(expected, { ...source, sourceTitle: "L'ETE (WITH A FRIEND)" }).outcome).toBe('incompatible');
});

it('keeps letters that differ by a combining mark outside the Latin script', () => {
  const expected = { ...song, title: 'ばら' };
  expect(bridgeSourceEvidence(expected, { ...source, sourceTitle: 'ばら' }).outcome).toBe('compatible');
  expect(bridgeSourceEvidence(expected, { ...source, sourceTitle: 'はら' }).outcome).toBe('incompatible');
});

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

it('accepts equivalent Instant Crush credits and rejects a conflicting catalogue artist', () => {
  const requested = { ...song, title: 'Instant Crush', artist: { ...song.artist, name: 'Daft Punk, Julian Casablancas' },
    durationSeconds: 337 };
  const selected = { ...video, sourceTitle: requested.title, durationMs: 334_000,
    fieldProvenance: { title: 'musicCatalog', artist: 'musicCatalog' } } as const;
  expect(bridgeSourceEvidence(requested, { ...selected, sourceArtist: 'Daft Punk feat. Julian Casablancas' }).outcome)
    .toBe('compatible');
  expect(bridgeSourceEvidence(requested, { ...selected, sourceArtist: 'Daft Punk & Another Artist' })).toEqual({
    outcome: 'incompatible', reason: 'artist-mismatch',
  });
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

// TASK A2 — a romance-language catalogue states a duet inside the title
// (`Amica (con Madame)`) while the served file repeats the same guest as
// `(feat. Madame)`. The repeated credit is the same person, so it corroborates
// the identity instead of conflicting with it; a credit the expected identity
// never states still conflicts.
const duet = { ...song, title: 'Amica (con Madame)', artist: { ...song.artist, name: 'Annalisa' },
  album: { ...song.album, title: 'Amica' }, durationSeconds: 232 } as Song;
const served = (title: string, sourceArtist = 'Annalisa'): BridgeSelectedSource => ({
  selectionId: 'amica', sourceType: 'unknown', metadataOrigin: 'sourceResult',
  fieldProvenance: { title: 'musicCatalog', artist: 'musicCatalog' },
  sourceArtist, sourceTitle: title, displayTitle: title, durationMs: 233_000, identityStatus: 'unverified',
});

it('accepts a source that repeats the co-credit the requested title already states', () => {
  expect(bridgeSourceEvidence(duet, served('Amica (con Madame) (feat. Madame)'))).toEqual({
    outcome: 'compatible', reason: 'text-and-duration-unverified',
  });
  // The same credit reached through a filename-derived label rather than catalog fields.
  expect(bridgeSourceEvidence(duet, { ...served('Amica (con Madame) (feat. Madame)'),
    metadataOrigin: 'filenameHeuristic', fieldProvenance: undefined }).outcome).toBe('compatible');
  // An identity whose artist field already carries the guest is unaffected.
  expect(bridgeSourceEvidence({ ...duet, artist: { ...duet.artist, name: 'Annalisa feat. Madame' } },
    served('Amica (con Madame) (feat. Madame)')).outcome).toBe('compatible');
});

it.each([
  ['a different guest', 'Amica (con Madame) (feat. Other)'],
  ['the solo version', 'Amica'],
  ['the live edition', 'Amica (con Madame) (feat. Madame) (Live)'],
  ['a remix edition', 'Amica (con Madame) (feat. Madame) (Club Remix)'],
] as const)('still refuses %s of a duet whose title states its own credit', (_kind, sourceTitle) => {
  const evidence = bridgeSourceEvidence(duet, served(sourceTitle));
  expect(evidence.outcome).toBe('incompatible');
  expect(() => requireBridgeCompatibility(evidence, true)).toThrow('INCOMPATIBLE_SOURCE');
});

it('refuses the duet audio when the library asked for the solo recording', () => {
  expect(bridgeSourceEvidence({ ...duet, title: 'Amica' }, served('Amica (con Madame) (feat. Madame)')))
    .toEqual({ outcome: 'incompatible', reason: 'title-mismatch' });
});

// An accessory credit is only ever corroborated by the expected identity, and a
// parenthetical that is not a credit is never read as one.
const courmayeur = { ...song, title: 'Courmayeur', artist: { ...song.artist, name: 'Madame' }, durationSeconds: 210 } as Song;
const accessory = (title: string): BridgeSelectedSource => ({ ...served(title, 'Madame'), sourceTitle: title, displayTitle: title, durationMs: 210_000 });

it.each([
  ['an uncorroborated guest', 'Courmayeur (feat. Guè)', 'artist-mismatch'],
  ['a producer suffix', 'Courmayeur (prod. Marnix)', 'title-mismatch'],
  ['another edition', 'Courmayeur (feat. Guè) (Live)', 'version-mismatch'],
] as const)('rejects %s on a title that does not state it', (_kind, sourceTitle, reason) => {
  expect(bridgeSourceEvidence(courmayeur, accessory(sourceTitle))).toEqual({ outcome: 'incompatible', reason });
});

it('accepts the accessory credit once the expected identity states it', () => {
  expect(bridgeSourceEvidence({ ...courmayeur, artist: { ...courmayeur.artist, name: 'Madame feat. Guè' } },
    accessory('Courmayeur (feat. Guè)')).outcome).toBe('compatible');
  expect(bridgeSourceEvidence({ ...courmayeur, title: 'Courmayeur (con Guè)' },
    accessory('Courmayeur (con Guè) (feat. Guè)')).outcome).toBe('compatible');
});

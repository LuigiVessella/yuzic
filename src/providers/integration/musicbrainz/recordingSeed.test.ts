import type { MusicIdentity } from '@/domain/identity/musicIdentity';
import type { MbRecording } from './index';
import { corroborateArtistSeed, corroborateRecordingSeed } from './recordingSeed';

const seed: MusicIdentity = {
  kind: 'song', origin: 'external', key: 'seed', title: 'Esibizionista', artist: 'Annalisa', durationSeconds: 209,
};
const row: MbRecording = { id: 'one', title: seed.title, length: 209200, 'artist-credit': [{ artist: { name: 'Annalisa' } }] };
const pick = (...rows: MbRecording[]) => corroborateRecordingSeed(seed, { rows, complete: true });

it('uses a unique credit and duration match without choosing a wrong artist or live edition', () => {
  expect(pick({ ...row, id: 'live', disambiguation: 'live' }, { ...row, id: 'other', length: 240_000 }, row)).toBe('one');
});

it('leaves two plausible recordings or an incomplete result unresolved', () => {
  expect(pick(row, { ...row, id: 'two', length: undefined })).toBeNull();
  expect(corroborateRecordingSeed(seed, { rows: [row], complete: false })).toBeNull();
});

it('does not discard additional artist credits to force a match', () => {
  expect(pick({ ...row, 'artist-credit': [...row['artist-credit']!, { artist: { name: 'Other' } }] })).toBeNull();
});

const collaboration: MbRecording = {
  id: 'single', title: 'A song', length: 200_000, 'artist-credit': [
    { artist: { id: 'primary', name: 'Lead' }, joinphrase: ' feat. ' },
    { artist: { id: 'featured', name: 'Guest' } },
  ],
};

it.each(['Lead', 'Lead feat. Guest', 'Lead & Guest'])('resolves the same principal artist across versions for %s', artist => {
  const rows = [collaboration, { ...collaboration, id: 'album', length: 204_000 }];
  expect(corroborateArtistSeed('A song', artist, { rows, complete: true })).toEqual({ outcome: 'resolved', id: 'primary' });
  expect(corroborateRecordingSeed({ ...seed, title: 'A song', artist: 'Lead feat. Guest', durationSeconds: 201 },
    { rows, complete: true })).toBeNull();
});

it('rejects attributions to homonymous primary artists and incomplete results', () => {
  const rows = [collaboration, { ...collaboration, id: 'homonym', 'artist-credit': [
    { artist: { id: 'homonym', name: 'Lead' }, joinphrase: ' feat. ' }, collaboration['artist-credit']![1],
  ] }];
  expect(corroborateArtistSeed('A song', 'Lead', { rows, complete: true })).toEqual({ outcome: 'ambiguous' });
  expect(corroborateArtistSeed('A song', 'Lead', { rows, complete: false })).toEqual({ outcome: 'incomplete' });
});

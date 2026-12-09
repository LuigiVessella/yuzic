import type { RecommendationCandidate } from '@/domain/playback/RecommendationCandidate';
import { serverProvenance } from '@/domain/identity/Provenance';
import { makeLocalId } from '@/domain/identity/LocalId';
import { entityKey } from '@/features/listening/listenerKey';
import { UNINFORMED_MODEL } from '@/features/listening/listenerModel';
import { rankContextDiscovery } from './contextRanking';
import { candidateSong } from './recommendationSong';

function row(n: number, artist: string): RecommendationCandidate {
  return {
    recordingIds: { mbid: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` },
    provider: 'tag-fixture', title: `Track ${n}`, album: `Album ${artist}`, artist, rank: n - 1,
  };
}
const preferred = row(1, 'Artist A');
const external = [preferred, row(2, 'Artist A'), row(3, 'Artist A'), row(4, 'Artist B'), row(5, 'Artist C')];
const policy = { model: UNINFORMED_MODEL, exclude: [], resolve: candidateSong, artistKeyOf: () => undefined };
const personal = [
  { ...preferred, provider: 'personal-fixture' },
  { ...row(6, 'Artist D'), provider: 'personal-fixture', rank: 0 },
].map(candidate => ({ candidate, song: candidateSong(candidate)! }));

it('keeps tag relevance, deduplicates CF votes, prefers a local copy and records external provenance', () => {
  const provenance = serverProvenance('jellyfin-no-moods');
  const owned = { ...candidateSong(preferred)!, nativeId: 'owned', localId: makeLocalId('song', provenance, 'owned'), provenance };
  const result = rankContextDiscovery('energy', external, personal, {
    ...policy, resolve: candidate => candidate.recordingIds.mbid === preferred.recordingIds.mbid ? owned : candidateSong(candidate),
  });
  expect(result.songs[0]).toBe(owned);
  expect(new Set(result.songs.map(song => song.artist.name)).size).toBe(3);
  expect(result.songs.filter(song => song.artist.name === 'Artist A')).toHaveLength(2);
  expect(result.songs.map(song => song.title)).not.toContain('Track 6');
  expect(result.externalCount).toBe(3);
  expect([...result.sourcesBySong.get(owned.localId)!]).toEqual(['tag-fixture', 'personal-fixture']);
});

it('ranks new external recordings in an empty library and adds CF only when supplied by the consent-gated observer', () => {
  const withoutConsent = rankContextDiscovery('discovery', external, [], policy);
  const withConsent = rankContextDiscovery('discovery', external, personal, policy);
  expect(withoutConsent.externalCount).toBe(4);
  expect(withConsent.externalCount).toBe(5);
  expect(withConsent.songs.map(song => song.title)).toContain('Track 6');
});

it('prefers an unfamiliar recording in Discovery when the other ranking evidence is equal', () => {
  const known = row(1, 'Artist A');
  const novel = { ...row(2, 'Artist B'), rank: known.rank };
  const history = { ...policy, played: (song: ReturnType<typeof candidateSong>) => song?.title === known.title };
  expect(rankContextDiscovery('energy', [known, novel], [], history).songs[0].title).toBe(known.title);
  expect(rankContextDiscovery('discovery', [known, novel], [], history).songs[0].title).toBe(novel.title);
});

it('applies listener affinity and removes a recording with strong rejection evidence', () => {
  const rejected = candidateSong(preferred)!;
  const result = rankContextDiscovery('relax', external, [], {
    ...policy, artistKeyOf: song => song.artist.name,
    model: {
      ...UNINFORMED_MODEL, informed: true,
      rejectionOf: key => key === entityKey(rejected) ? 0.9 : 0,
      affinityOf: key => key === 'Artist B' ? 1 : 0,
    },
  });
  expect(result.songs.map(song => song.title)).not.toContain(rejected.title);
  expect(result.songs.findIndex(song => song.artist.name === 'Artist B')).toBeLessThan(
    result.songs.findIndex(song => song.artist.name === 'Artist C'),
  );
});

it('counts spelling and guest-credit variants under the same known lead artist', () => {
  const leadId = '401c1a5d-56e7-434d-b07e-a14d4e7eb83c';
  const variants = ['Artist A', 'Artist A, Guest', 'Main Artist A']
    .map((artist, index) => ({ ...row(index + 1, artist), artistMbids: [leadId] }));
  const result = rankContextDiscovery('energy', [...variants, row(4, 'Artist B')], [], policy);
  expect(result.songs.filter(song => song.artist.externalIds.mbid === leadId)).toHaveLength(2);
  expect(result.songs).toHaveLength(3);
});

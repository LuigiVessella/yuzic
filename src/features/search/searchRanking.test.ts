import {
  compareResults,
  dedupeAndSort,
  dedupeResults,
  findTopResult,
  resultKey,
  type SearchResult,
} from './searchRanking';

function result(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    id: 'id-1',
    title: 'In Rainbows',
    subtext: 'Radiohead',
    cover: { kind: 'none' } as SearchResult['cover'],
    type: 'album',
    source: 'local',
    isDownloaded: false,
    ...overrides,
  };
}

const QUERY = 'in rainbows';

function titlesOf(results: SearchResult[]): string[] {
  return results.map(item => item.title);
}

describe('resultKey', () => {
  it('separates the same id across sources', () => {
    // The library and Deezer both return an album with id "1"; they are not
    // the same result.
    expect(resultKey(result({ id: '1', source: 'local' })))
      .not.toBe(resultKey(result({ id: '1', source: 'external' })));
  });

  it('separates the same id across types', () => {
    expect(resultKey(result({ id: '1', type: 'song' })))
      .not.toBe(resultKey(result({ id: '1', type: 'album' })));
  });
});

describe('dedupeResults', () => {
  it('collapses two copies of the same result', () => {
    const results = [result({ id: '1' }), result({ id: '1' })];

    expect(dedupeResults(results)).toHaveLength(1);
  });

  it('keeps the downloaded copy over the streamed one', () => {
    // An offline-playable result is strictly more useful.
    const streamed = result({ id: '1', isDownloaded: false });
    const downloaded = result({ id: '1', isDownloaded: true });

    expect(dedupeResults([streamed, downloaded])[0].isDownloaded).toBe(true);
  });

  it('keeps the downloaded copy regardless of arrival order', () => {
    const streamed = result({ id: '1', isDownloaded: false });
    const downloaded = result({ id: '1', isDownloaded: true });

    expect(dedupeResults([downloaded, streamed])[0].isDownloaded).toBe(true);
  });

  it('leaves genuinely distinct results alone', () => {
    const results = [
      result({ id: '1', type: 'song' }),
      result({ id: '1', type: 'album' }),
      result({ id: '1', source: 'external' }),
    ];

    expect(dedupeResults(results)).toHaveLength(3);
  });
});

describe('compareResults', () => {
  it('puts library results before external ones', () => {
    const local = result({ source: 'local' });
    const external = result({ source: 'external' });

    expect(compareResults(local, external, QUERY)).toBeLessThan(0);
    expect(compareResults(external, local, QUERY)).toBeGreaterThan(0);
  });

  it('puts downloaded before streamed within the same source', () => {
    const downloaded = result({ isDownloaded: true });
    const streamed = result({ isDownloaded: false });

    expect(compareResults(downloaded, streamed, QUERY)).toBeLessThan(0);
  });

  it('ranks source above downloaded state', () => {
    // A downloaded external result is not a thing, but the ordering must not
    // let any external result outrank a library one.
    const localStreamed = result({ source: 'local', isDownloaded: false });
    const externalDownloaded = result({ source: 'external', isDownloaded: true });

    expect(compareResults(localStreamed, externalDownloaded, QUERY)).toBeLessThan(0);
  });

  it('puts an exact title match first', () => {
    const exact = result({ title: 'In Rainbows' });
    const partial = result({ title: 'In Rainbows Disk 2' });

    expect(compareResults(exact, partial, QUERY)).toBeLessThan(0);
  });

  it('puts a title containing the query above one that does not', () => {
    const contains = result({ title: 'In Rainbows Live' });
    const other = result({ title: 'Kid A' });

    expect(compareResults(contains, other, QUERY)).toBeLessThan(0);
  });

  it('orders songs, then albums, then artists, then playlists', () => {
    const song = result({ type: 'song' });
    const album = result({ type: 'album' });
    const artist = result({ type: 'artist' });
    const playlist = result({ type: 'playlist' });

    expect(compareResults(song, album, 'genre')).toBeLessThan(0);
    expect(compareResults(album, artist, 'genre')).toBeLessThan(0);
    expect(compareResults(artist, playlist, 'genre')).toBeLessThan(0);
  });

  it('falls back to alphabetical so equal results keep a stable order', () => {
    // Without this, results of equal rank could reshuffle between keystrokes.
    const a = result({ title: 'Amnesiac' });
    const b = result({ title: 'Kid A' });

    expect(compareResults(a, b, QUERY)).toBeLessThan(0);
    expect(compareResults(b, a, QUERY)).toBeGreaterThan(0);
  });

  it('treats an identical pair as equal', () => {
    expect(compareResults(result(), result(), QUERY)).toBe(0);
  });

  it('matches titles case-insensitively', () => {
    const shouty = result({ title: 'IN RAINBOWS' });
    const other = result({ title: 'Kid A' });

    expect(compareResults(shouty, other, QUERY)).toBeLessThan(0);
  });
});

describe('dedupeAndSort', () => {
  it('keeps the canonical In Rainbows release group and specific edition separately', () => {
    const group = result({ id: 'group', source: 'external', externalSource: 'musicbrainz',
      externalIds: { mbid: '6e335887-60ba-38f0-95af-fae7774336bf', mbidType: 'release-group' } });
    const edition = result({ id: 'edition',
      externalIds: { mbid: '1a33443c-3fff-450f-8298-efbc65659d32', mbidType: 'release' } });
    expect(dedupeAndSort([group, edition], 'In Rainbows')).toEqual([edition, group]);
  });

  it.each(['song', 'album'] as const)('recovers the credited Esibizionista %s when the MBID agrees', type => {
    const externalIds = type === 'album' ? { mbid: 'same', mbidType: 'release' as const } : { mbid: 'same' };
    const local = result({ id: 'owned', type, title: 'Esibizionista', subtext: 'Unknown Artist',
      artistName: 'Unknown Artist', externalIds });
    const credited = result({ ...local, id: 'catalogue', source: 'external', externalSource: 'musicbrainz',
      artistName: 'Annalisa', subtext: 'Annalisa' });
    const other = result({ ...credited, id: 'homonym', artistName: 'Other', externalIds: { ...externalIds, mbid: 'other' } });
    const ordered = dedupeAndSort([local, other, credited], 'Esibizionista');
    expect(ordered).toHaveLength(2);
    expect(ordered[0]).toMatchObject({ id: 'owned', artistName: 'Annalisa', subtext: 'Annalisa' });
    expect(dedupeAndSort([local, other], 'Esibizionista')[0].id).toBe('homonym');
  });

  it('prioritizes the exact artist and its tracks for an artist-shaped query', () => {
    const artist = result({ id: 'artist', title: 'Daft Punk', type: 'artist', source: 'external' });
    const track = result({ id: 'track', title: 'Around the World', artistName: 'Daft Punk', type: 'song', source: 'external' });
    const homonym = result({ id: 'homonym', title: 'Daft Punk', artistName: 'Another Artist', type: 'song' });
    const ordered = dedupeAndSort([homonym, track, artist], 'Daft Punk');
    expect(ordered).toEqual([artist, track, homonym]);
    expect(findTopResult(ordered, 'Daft Punk')).toBe(artist);
  });

  it('merges a recording incrementally while keeping the first row key and the downloaded reference', () => {
    const first = result({ source: 'external', type: 'song', id: 'outside', externalSource: 'deezer',
      title: 'Roads', artistName: 'Portishead', albumTitle: 'Dummy', durationSeconds: 308, externalIds: { isrc: 'ISRC-1' } });
    const owned = result({ type: 'song', id: 'owned', title: 'Roads', artistName: 'Portishead', albumTitle: 'Dummy',
      durationSeconds: 307, externalIds: { isrc: 'ISRC-1' }, isDownloaded: true });
    const merged = dedupeAndSort([...dedupeAndSort([first], 'roads'), owned, first], 'roads');
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: 'owned', isDownloaded: true });
    expect(resultKey(merged[0])).toBe(resultKey(first));
  });

  it('keeps remixes and reused ISRCs apart, as well as release groups and editions', () => {
    const original = result({ type: 'song', title: 'Flower In A Hurricane', artistName: 'Justice',
      durationSeconds: 212, externalIds: { isrc: 'shared' } });
    const remix = { ...original, id: 'remix', title: 'Flower In A Hurricane (Live Remix)', source: 'external' as const };
    const release = result({ id: 'album', externalIds: { mbid: 'id', mbidType: 'release' } });
    const group = result({ id: 'group', source: 'external', externalIds: { mbid: 'id', mbidType: 'release-group' } });
    expect(dedupeResults([original, remix, release, group])).toHaveLength(4);
  });

  it('places a pertinent external recording ahead of an unrelated library result', () => {
    const external = result({ title: 'Napule è', source: 'external', type: 'song', artistName: 'Pino Daniele' });
    const local = result({ title: 'Other', type: 'song' });
    expect(dedupeAndSort([local, external], 'napule e pino daniele')[0]).toBe(external);
  });

  it('applies the whole cascade in order', () => {
    const results = [
      result({ id: '1', title: 'Kid A', source: 'external' }),
      result({ id: '2', title: 'In Rainbows Live', source: 'local' }),
      result({ id: '3', title: 'In Rainbows', source: 'local', isDownloaded: true }),
      result({ id: '4', title: 'Amnesiac', source: 'local' }),
    ];

    expect(titlesOf(dedupeAndSort(results, QUERY))).toEqual([
      'In Rainbows',       // downloaded, and an exact match
      'In Rainbows Live',  // library, contains the query
      'Amnesiac',          // library, no match, alphabetically first
      'Kid A',             // external last
    ]);
  });

  it('de-duplicates before ordering', () => {
    const results = [
      result({ id: '1', title: 'In Rainbows', isDownloaded: false }),
      result({ id: '1', title: 'In Rainbows', isDownloaded: true }),
    ];

    const sorted = dedupeAndSort(results, QUERY);

    expect(sorted).toHaveLength(1);
    expect(sorted[0].isDownloaded).toBe(true);
  });

  it('handles no results', () => {
    expect(dedupeAndSort([], QUERY)).toEqual([]);
  });

  it('does not crash on an empty query', () => {
    // Every title "contains" an empty string; ordering must still be total.
    const results = [result({ id: '1', title: 'B' }), result({ id: '2', title: 'A' })];

    expect(titlesOf(dedupeAndSort(results, ''))).toEqual(['A', 'B']);
  });
});

/** Keep successful entity kinds when a catalogue only partially answers. */
export async function settleCatalogueSearch<S, A, L>(songs: Promise<S[]>, artists: Promise<A[]>, albums: Promise<L[]>) {
  const settled = await Promise.allSettled([songs, artists, albums]);
  const [tracks, profiles, releases] = settled;
  const rows = <T>(result: PromiseSettledResult<T[]>): T[] => result.status === 'fulfilled' ? result.value : [];
  return {
    songs: rows(tracks),
    artists: rows(profiles),
    albums: rows(releases),
    incomplete: settled.some(result => result.status === 'rejected'),
  };
}

import { mapRecording } from './mapRecording';

describe('mapRecording', () => {
  it('uses the artist entity when the credited spelling is blank and supplies a recording artwork subject', () => {
    const song = mapRecording({
      id: 'rec-1', title: 'Esibizionista',
      'artist-credit': [{ name: ' ', artist: { id: 'annalisa', name: 'Annalisa' } }],
    });
    expect(song.artist.name).toBe('Annalisa');
    expect(song.cover).toEqual({
      kind: 'none', subject: { kind: 'recording', mbid: 'rec-1', artistName: 'Annalisa', cachedOnly: true },
    });
  });

  it('keeps the recording identity without choosing an arbitrary release', () => {
    const song = mapRecording({
      id: 'rec-1', title: 'Lontano',
      'artist-credit': [{ artist: { id: 'artist-1', name: 'Sfera Ebbasta' } }],
      releases: [
        { 'release-group': { id: 'album-1', title: 'First' } },
        { 'release-group': { id: 'album-2', title: 'Second' } },
      ],
    });
    expect(song.nativeId).toBe('rec-1');
    expect(song.externalIds).toEqual({ mbid: 'rec-1' });
    expect(song.artist.name).toBe('Sfera Ebbasta');
    expect(song.album.nativeId).toBe('');
    expect(song.album.title).toBe('');
  });
});

'use strict';

const GENRES = [
  'Rock', 'Alternative', 'Electronic', 'Ambient', 'Jazz', 'Classical',
  'Hip Hop', 'Soul', 'Funk', 'Folk', 'Blues', 'Metal', 'Punk', 'Pop',
  'R&B', 'Country', 'Reggae', 'Latin', 'Soundtrack', 'Experimental',
  'House', 'Techno', 'Indie', 'Singer-Songwriter',
];
const ARTIST_WORDS = [
  'Silver', 'Northern', 'Velvet', 'Silent', 'Golden', 'Electric', 'Midnight',
  'Paper', 'Crimson', 'Wild', 'Hollow', 'Neon', 'Broken', 'Gentle', 'Cosmic',
  'Autumn', 'Crystal', 'Hidden', 'Restless', 'Modern',
];
const ARTIST_NOUNS = [
  'Rivers', 'Atlas', 'Gardens', 'Signals', 'Harbour', 'Mountains', 'Mirrors',
  'Satellites', 'Embers', 'Voyagers', 'Seasons', 'Archives', 'Colors', 'Roads',
  'Motions', 'Echoes', 'Comets', 'Islands', 'Lights', 'Stories',
];
const TITLE_WORDS = [
  'Distant', 'Quiet', 'Endless', 'Falling', 'Secret', 'Luminous', 'Open',
  'Wandering', 'Sudden', 'Little', 'Ancient', 'Weightless', 'Burning', 'Slow',
  'Beautiful', 'Lonely', 'Fading', 'Restless', 'Imaginary', 'Final',
];
const TITLE_NOUNS = [
  'Horizon', 'Winter', 'Motion', 'Memory', 'Ocean', 'Fire', 'Dream', 'City',
  'Rain', 'Silence', 'Orbit', 'Morning', 'River', 'Shadow', 'Home', 'Sky',
  'Heart', 'Road', 'Light', 'Storm', 'Night', 'Tomorrow', 'Signal', 'Garden',
];
const ALBUM_WORDS = [
  'Songs for', 'Letters from', 'Studies in', 'Memories of', 'A History of',
  'Notes on', 'Scenes from', 'The Shape of', 'An Atlas of', 'Chronicles of',
];
const MOODS = [
  'Melancholic', 'Energetic', 'Dreamy', 'Intimate', 'Euphoric', 'Reflective',
  'Aggressive', 'Peaceful', 'Nocturnal', 'Playful',
];

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function identifier(prefix, index) {
  const tail = index.toString(16).padStart(12, '0');
  return `${prefix.padStart(8, '0').slice(0, 8)}-0000-4000-8000-${tail}`;
}

function createCatalogFixture(trackCount, mappers) {
  if (!Number.isSafeInteger(trackCount) || trackCount <= 0) {
    throw new Error(`Track count must be a positive integer: ${trackCount}`);
  }

  const {
    mapAlbum,
    mapArtist,
    mapPlaylist,
    mapSong,
    serverProvenance,
  } = mappers;
  const provenance = serverProvenance('catalog-benchmark-server');
  const random = createRandom(0x79555a43);
  const int = (minimum, maximum) => minimum + Math.floor(random() * (maximum - minimum + 1));
  const pick = values => values[int(0, values.length - 1)];
  const artists = [];
  const albums = [];
  const tracks = [];
  const artistRecords = [];

  let remainingTracks = trackCount;
  let albumIndex = 0;
  let artistIndex = -1;
  let albumsLeftForArtist = 0;
  let albumWithinArtist = 0;

  while (remainingTracks > 0) {
    if (albumsLeftForArtist === 0) {
      artistIndex += 1;
      albumWithinArtist = 0;
      albumsLeftForArtist = int(3, 12);
      const artistName = `${pick(ARTIST_WORDS)} ${pick(ARTIST_NOUNS)} ${String(artistIndex + 1).padStart(4, '0')}`;
      const artistDto = {
        id: `ar-${artistIndex.toString(36).padStart(6, '0')}`,
        name: artistName,
        ...(random() < 0.82 ? { coverArt: `artist-cover-${artistIndex}` } : {}),
        ...(random() < 0.65
          ? { musicBrainzId: identifier((0x10000000 + artistIndex).toString(16), artistIndex) }
          : {}),
      };
      artistRecords.push({ dto: artistDto, name: artistName });
      artists.push(mapArtist(artistDto, provenance));
    }

    albumsLeftForArtist -= 1;
    albumWithinArtist += 1;
    const artist = artistRecords[artistIndex];
    const albumId = `al-${albumIndex.toString(36).padStart(6, '0')}`;
    const baseAlbumTitle = `${pick(ALBUM_WORDS)} ${pick(TITLE_NOUNS)}`;
    const albumTitle = albumWithinArtist % 7 === 0
      ? `${baseAlbumTitle}, Vol. ${Math.ceil(albumWithinArtist / 7)}`
      : baseAlbumTitle;
    const year = int(1962, 2025);
    const created = new Date(Date.UTC(2018, 0, 1) + albumIndex * 319731229).toISOString();
    const primaryGenre = pick(GENRES);
    const genres = random() < 0.38
      ? [{ name: primaryGenre }, { name: pick(GENRES) }]
      : [{ name: primaryGenre }];
    const albumMoods = random() < 0.34 ? [pick(MOODS), pick(MOODS)] : undefined;
    const releaseRoll = random();
    const releaseTypes = releaseRoll < 0.1
      ? ['EP']
      : releaseRoll < 0.14
        ? ['Single']
        : releaseRoll < 0.2
          ? ['Album', 'Compilation']
          : ['Album'];
    const albumGain = -12 + random() * 10;
    const songCount = Math.min(int(6, 18), remainingTracks);
    const songDtos = [];

    for (let trackOffset = 0; trackOffset < songCount; trackOffset += 1) {
      const trackIndex = tracks.length + songDtos.length;
      const trackNumber = trackOffset + 1;
      const suffixRoll = random();
      const suffix = suffixRoll < 0.035
        ? ' (Live)'
        : suffixRoll < 0.085
          ? ` (${2010 + (trackIndex % 16)} Remaster)`
          : '';
      const title = `${pick(TITLE_WORDS)} ${pick(TITLE_NOUNS)}${suffix}`;
      const formatRoll = random();
      const format = formatRoll < 0.64
        ? { bitRate: int(720, 1460), samplingRate: random() < 0.18 ? 96000 : 44100, bitDepth: random() < 0.18 ? 24 : 16, contentType: 'audio/flac', extension: 'flac' }
        : formatRoll < 0.92
          ? { bitRate: 320, samplingRate: 44100, bitDepth: 16, contentType: 'audio/mpeg', extension: 'mp3' }
          : { bitRate: 256, samplingRate: 44100, bitDepth: 16, contentType: 'audio/mp4', extension: 'm4a' };
      const playCount = random() < 0.64 ? int(0, 180) : undefined;
      const replayGain = random() < 0.88
        ? {
            trackGain: Math.round((-14 + random() * 12) * 100) / 100,
            albumGain: Math.round(albumGain * 100) / 100,
            trackPeak: Math.round((0.72 + random() * 0.279) * 10000) / 10000,
            albumPeak: 0.999,
          }
        : undefined;
      const safePath = value => value.replace(/[\\/:*?"<>|]/g, '-');
      songDtos.push({
        id: `tr-${trackIndex.toString(36).padStart(7, '0')}`,
        title,
        artist: artist.name,
        artistId: artist.dto.id,
        album: albumTitle,
        albumId,
        ...(random() < 0.98 ? { coverArt: albumId } : {}),
        duration: int(112, 486),
        bitRate: format.bitRate,
        samplingRate: format.samplingRate,
        bitDepth: format.bitDepth,
        contentType: format.contentType,
        year,
        discNumber: random() < 0.13 ? 2 : 1,
        track: trackNumber,
        created,
        ...(playCount === undefined ? {} : { playCount }),
        ...(playCount && random() < 0.82
          ? { played: new Date(Date.UTC(2025, 0, 1) + trackIndex * 97139).toISOString() }
          : {}),
        ...(random() < 0.67 ? { bpm: int(58, 184) } : {}),
        genres,
        ...(albumMoods && random() < 0.72 ? { moods: albumMoods } : {}),
        path: `${safePath(artist.name)}/${safePath(albumTitle)}/${String(trackNumber).padStart(2, '0')} ${safePath(title)}.${format.extension}`,
        ...(random() < 0.45
          ? { musicBrainzId: identifier((0x20000000 + trackIndex).toString(16), trackIndex) }
          : {}),
        ...(random() < 0.7
          ? { isrc: [`YU${String(80 + (trackIndex % 20))}${String(trackIndex).padStart(7, '0')}`] }
          : {}),
        ...(random() < 0.12 ? { userRating: int(1, 5) } : {}),
        ...(replayGain ? { replayGain } : {}),
      });
    }

    const albumDto = {
      id: albumId,
      name: albumTitle,
      artist: artist.name,
      artistId: artist.dto.id,
      coverArt: albumId,
      year,
      genres,
      ...(albumMoods ? { moods: albumMoods } : {}),
      releaseTypes,
      created,
      songCount,
      duration: songDtos.reduce((total, song) => total + song.duration, 0),
      ...(random() < 0.7 ? { playCount: int(0, 1500) } : {}),
      ...(random() < 0.35
        ? { played: new Date(Date.UTC(2025, 0, 1) + albumIndex * 771731).toISOString() }
        : {}),
      ...(random() < 0.15 ? { userRating: int(1, 5) } : {}),
      ...(random() < 0.6
        ? { musicBrainzId: identifier((0x30000000 + albumIndex).toString(16), albumIndex) }
        : {}),
    };
    albums.push(mapAlbum(albumDto, { provenance }));
    for (const dto of songDtos) {
      tracks.push(mapSong(dto, {
        provenance,
        cover: { kind: 'navidrome', coverArtId: albumId },
        albumTitle,
        albumId,
      }));
    }

    remainingTracks -= songCount;
    albumIndex += 1;
  }

  const playlistCount = Math.min(80, Math.max(8, Math.round(trackCount / 1000)));
  const playlists = Array.from({ length: playlistCount }, (_, index) => mapPlaylist({
    id: `pl-${index.toString(36).padStart(4, '0')}`,
    name: `${pick(TITLE_WORDS)} ${pick(TITLE_NOUNS)} Mix`,
    coverArt: `playlist-cover-${index}`,
    owner: index % 7 === 0 ? 'shared-listener' : 'benchmark-listener',
    comment: index % 3 === 0 ? 'A deterministic synthetic playlist used only for catalog measurements.' : undefined,
    readonly: index % 7 === 0,
    created: new Date(Date.UTC(2022, 0, 1) + index * 86400000).toISOString(),
    changed: new Date(Date.UTC(2025, 0, 1) + index * 43200000).toISOString(),
    songCount: int(18, 240),
  }, { provenance, username: 'benchmark-listener' }));

  return {
    resources: {
      albums,
      artists,
      playlists,
      tracks,
      starred: {
        songs: tracks.slice(0, Math.min(256, Math.max(8, Math.floor(trackCount / 300)))),
        albums: albums.slice(0, Math.min(32, Math.max(4, Math.floor(albums.length / 100)))),
      },
      genres: [...GENRES],
    },
    description: {
      generator: 'tools/performance/fixture.cjs',
      generatorVersion: 1,
      prng: 'mulberry32',
      seedHex: '0x79555a43',
      mapper: 'real Navidrome/Subsonic domain mappers',
      targetTrackCount: trackCount,
      albumCount: albums.length,
      artistCount: artists.length,
      playlistCount,
      tracksPerAlbumRange: [6, 18],
      albumsPerArtistRange: [3, 12],
      listingSemantics: 'Album, artist and playlist songIds/albumIds remain empty; counts are populated.',
    },
  };
}

module.exports = { createCatalogFixture };

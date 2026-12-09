import type { Artist } from '@/domain/entities/Artist';
import type { Album } from '@/domain/entities/Album';
import type { CoverSource, CoverSubject } from '@/domain/entities/Cover';

/**
 * Backups answering from per-test tables, so these tests are about the rule
 * — own picture, library copy, enabled backups in order — rather than any
 * archive's HTTP.
 */
jest.mock('@/providers/registry/coverBackups', () => ({
  coverBackupFor: (source: string) => mockBackups[source] ?? null,
}));

/* eslint-disable no-var -- shared storage survives the isolated resolver reloads below */
var mockStorage: typeof import('@/state/mmkvStorage');
/* eslint-enable no-var */

jest.mock('@/state/mmkvStorage', () => mockStorage);

type MockBackup = {
  source: string;
  handles: (subject: CoverSubject) => boolean;
  lookup: jest.Mock;
};

/* eslint-disable no-var -- hoisted for the jest.mock factory above */
var mockBackups: Record<string, MockBackup> = {};
/* eslint-enable no-var */

type Resolution = typeof import('./coverResolution');

/** A fresh module (and fresh storage) per test: resolution keeps state. */
function load(): { resolution: Resolution; storage: typeof import('@/state/mmkvStorage') } {
  let loaded!: { resolution: Resolution; storage: typeof import('@/state/mmkvStorage') };
  jest.isolateModules(() => {
    loaded = { resolution: require('./coverResolution'), storage: mockStorage };
  });
  return loaded;
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0));
};

function backup(
  source: string,
  answer: (subject: CoverSubject) => CoverSource | null,
  handles: MockBackup['handles'] = () => true,
): MockBackup {
  return { source, handles, lookup: jest.fn(async (subject: CoverSubject) => answer(subject)) };
}

function request(resolution: Resolution, cover: CoverSource): void {
  resolution.observeCoverResolution(cover)();
}

const url = (u: string): CoverSource => ({ kind: 'url', url: u });
const artistGap = (name: string, mbid?: string): CoverSource =>
  ({ kind: 'none', subject: mbid ? { kind: 'artist', name, mbid } : { kind: 'artist', name } });
const albumGap = (title: string, artistName: string, mbid?: string): CoverSource =>
  ({ kind: 'none', subject: { kind: 'album', title, artistName, ...(mbid ? { mbid, mbidType: 'release' as const } : {}) } });

function libraryArtist(name: string, cover: CoverSource, mbid?: string): Artist {
  return {
    localId: `local:artist:srv:1:${name}` as never,
    nativeId: name,
    provenance: { origin: 'server', serverId: '1' } as never,
    externalIds: mbid ? { mbid } : {},
    name,
    cover,
    tags: [],
    albumIds: [],
  };
}

function libraryAlbum(title: string, artistName: string, cover: CoverSource): Album {
  return {
    localId: `local:album:srv:1:${title}` as never,
    nativeId: title,
    provenance: { origin: 'server', serverId: '1' } as never,
    externalIds: {},
    title,
    cover,
    artist: { localId: 'a' as never, nativeId: 'a', externalIds: {}, name: artistName, cover: { kind: 'none' } },
    releaseType: 'album',
    genres: [],
    songIds: [],
  };
}

beforeEach(() => {
  mockBackups = {};
  mockStorage = jest.requireActual('@/state/mmkvStorage');
  mockStorage.mmkv.clearAll();
});

describe('cover resolution', () => {
  it("returns an item's own picture untouched and asks nobody", async () => {
    mockBackups.deezer = backup('deezer', () => url('backup'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });

    const own = url('server');
    request(resolution, own);
    await flush();

    expect(resolution.resolveCoverNow(own)).toEqual({ cover: own, from: 'own' });
    expect(mockBackups.deezer.lookup).not.toHaveBeenCalled();
  });

  it('leaves a gap with no subject alone — there is no one to look up', async () => {
    mockBackups.deezer = backup('deezer', () => url('backup'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });

    request(resolution, { kind: 'none' });
    await flush();

    expect(mockBackups.deezer.lookup).not.toHaveBeenCalled();
  });

  it("uses the library's copy of the same artist before any backup, and asks no backup", async () => {
    mockBackups.deezer = backup('deezer', () => url('backup'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({
      artists: [libraryArtist('Bibio', url('library-bibio'))],
      backups: ['deezer'],
      online: true,
    });

    const gap = artistGap('bibio');
    request(resolution, gap);
    await flush();

    expect(resolution.resolveCoverNow(gap)).toEqual({ cover: url('library-bibio'), from: 'library' });
    expect(mockBackups.deezer.lookup).not.toHaveBeenCalled();
  });

  it("matches a library album by title and artist, and ignores a library copy that has no picture either", () => {
    const { resolution } = load();
    resolution.setCoverResolutionContext({
      albums: [libraryAlbum('Kid A', 'Radiohead', url('library-kid-a'))],
      artists: [libraryArtist('Bibio', { kind: 'none' })],
    });

    expect(resolution.resolveCoverNow(albumGap('Kid A', 'Radiohead')).from).toBe('library');
    expect(resolution.resolveCoverNow(artistGap('Bibio')).from).toBe('own');
  });

  it('tries enabled backups in order and stops at the first picture', async () => {
    mockBackups.coverartarchive = backup('coverartarchive', () => url('caa'));
    mockBackups.deezer = backup('deezer', () => url('deezer'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['coverartarchive', 'deezer'], online: true });
    const heard = jest.fn();
    resolution.subscribeCoverResolution(heard);

    const gap = albumGap('Kid A', 'Radiohead', 'mbid-1');
    request(resolution, gap);
    await flush();

    expect(resolution.resolveCoverNow(gap)).toEqual({ cover: url('caa'), from: 'coverartarchive' });
    expect(mockBackups.deezer.lookup).not.toHaveBeenCalled();
    expect(heard).toHaveBeenCalled();
  });

  it('uses the consented Deezer backup after an exact CAA miss, but never when Deezer is disabled', async () => {
    mockBackups.coverartarchive = backup('coverartarchive', () => null);
    mockBackups.deezer = backup('deezer', () => url('strict-deezer'));
    const { resolution } = load();
    const gap: CoverSource = { kind: 'none', subject: {
      kind: 'album', exact: true, deezerFallback: true, year: 2000, releaseType: 'album',
      title: 'Kid A', artistName: 'Radiohead', mbid: 'group-1', mbidType: 'release-group',
    } };

    resolution.setCoverResolutionContext({ backups: ['coverartarchive'], online: true });
    request(resolution, gap);
    await flush();
    expect(mockBackups.deezer.lookup).not.toHaveBeenCalled();

    resolution.setCoverResolutionContext({ backups: ['coverartarchive', 'deezer'], online: true });
    request(resolution, gap);
    await flush();
    expect(mockBackups.coverartarchive.lookup).toHaveBeenCalledTimes(1);
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);
    expect(resolution.resolveCoverNow(gap)).toEqual({ cover: url('strict-deezer'), from: 'deezer' });
  });

  it('does not send an exact but unqualified album to a name-based backup', async () => {
    mockBackups.deezer = backup(
      'deezer',
      () => url('unverified'),
      subject => subject.kind === 'album' && (!subject.exact || subject.deezerFallback === true),
    );
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });
    const gap: CoverSource = { kind: 'none', subject: {
      kind: 'album', exact: true, title: 'Live', artistName: 'Artist',
      mbid: 'group-live', mbidType: 'release-group',
    } };

    request(resolution, gap);
    await flush();
    expect(mockBackups.deezer.lookup).not.toHaveBeenCalled();
  });

  it('only borrows a library album with the same typed release for an exact cover', () => {
    const { resolution } = load();
    const gap: CoverSource = { kind: 'none', subject: { kind: 'album', exact: true,
      title: 'Kid A', artistName: 'Radiohead', mbid: 'release-1', mbidType: 'release' } };
    const wrong = { ...libraryAlbum('Kid A', 'Radiohead', url('wrong')), externalIds: { mbid: 'release-1', mbidType: 'release-group' as const } };
    resolution.setCoverResolutionContext({ albums: [wrong] });
    expect(resolution.resolveCoverNow(gap).cover).toBe(gap);
    const exact = { ...libraryAlbum('Kid A', 'Radiohead', url('exact')), externalIds: { mbid: 'release-1', mbidType: 'release' as const } };
    resolution.setCoverResolutionContext({ albums: [wrong, exact] });
    expect(resolution.resolveCoverNow(gap)).toEqual({ cover: url('exact'), from: 'library' });
  });

  it('reuses authorized recording artwork on a cache-only search result without requesting it', async () => {
    const cover = url('https://example.test/recording.jpg');
    const archive = backup('coverartarchive', () => cover);
    mockBackups.coverartarchive = archive;
    const { resolution } = load();
    resolution.setCoverResolutionContext({ online: true, backups: ['coverartarchive'] });
    const subject = { kind: 'recording', mbid: 'shared', artistName: 'Annalisa' } as const;
    const search = { kind: 'none', subject: { ...subject, cachedOnly: true } } as const;
    request(resolution, search);
    expect(archive.lookup).not.toHaveBeenCalled();
    request(resolution, { kind: 'none', subject });
    await flush();
    expect(resolution.resolveCoverNow(search)).toEqual({ cover, from: 'coverartarchive' });
    expect(archive.lookup).toHaveBeenCalledTimes(1);
  });

  it('publishes late artwork only on the matching recording subject and coalesces requests', async () => {
    let finish!: (artwork: CoverSource) => void;
    mockBackups.coverartarchive = backup('coverartarchive', () => null);
    mockBackups.coverartarchive.lookup.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['coverartarchive'], online: true });
    const old: CoverSource = { kind: 'none', subject: { kind: 'recording', mbid: 'old', artistName: 'Artist' } };
    const current: CoverSource = { kind: 'none', subject: { kind: 'recording', mbid: 'current', artistName: 'Artist' } };
    request(resolution, old);
    request(resolution, old);
    finish(url('old-art'));
    await flush();
    expect(resolution.resolveCoverNow(current).cover).toBe(current);
    expect(resolution.resolveCoverNow(old).cover).toEqual(url('old-art'));
    request(resolution, old);
    expect(mockBackups.coverartarchive.lookup).toHaveBeenCalledTimes(1);
  });

  it('moves on to the next backup when one has nothing, and skips one that cannot answer the subject', async () => {
    mockBackups.coverartarchive = backup('coverartarchive', () => url('caa'), () => false);
    mockBackups.deezer = backup('deezer', () => null);
    mockBackups.lrclib = backup('lrclib', () => url('third'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['coverartarchive', 'deezer', 'lrclib'], online: true });

    const gap = artistGap('Boards of Canada');
    request(resolution, gap);
    await flush();

    expect(mockBackups.coverartarchive.lookup).not.toHaveBeenCalled();
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);
    expect(resolution.resolveCoverNow(gap)).toEqual({ cover: url('third'), from: 'lrclib' });
  });

  it('remembers answers: a found picture and a definite "none" are not asked again', async () => {
    mockBackups.deezer = backup('deezer', subject => (subject.kind === 'artist' && subject.name === 'Found' ? url('found') : null));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });

    for (let round = 0; round < 2; round++) {
      request(resolution, artistGap('Found'));
      request(resolution, artistGap('Missing'));
      await flush();
    }

    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(2);
  });

  it("stops reading a switched-off backup's answer at once, and reads it again when switched back on", async () => {
    mockBackups.deezer = backup('deezer', () => url('deezer'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });
    const gap = artistGap('Toggled');
    request(resolution, gap);
    await flush();

    resolution.setCoverResolutionContext({ backups: [] });
    expect(resolution.resolveCoverNow(gap).from).toBe('own');

    resolution.setCoverResolutionContext({ backups: ['deezer'] });
    request(resolution, gap);
    await flush();
    expect(resolution.resolveCoverNow(gap)).toEqual({ cover: url('deezer'), from: 'deezer' });
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);
  });

  it('asks nobody offline, but still uses what was found while online', async () => {
    mockBackups.deezer = backup('deezer', () => url('deezer'));
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });
    request(resolution, artistGap('Seen'));
    await flush();

    resolution.setCoverResolutionContext({ online: false });
    request(resolution, artistGap('Unseen'));
    await flush();

    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);
    expect(resolution.resolveCoverNow(artistGap('Seen')).from).toBe('deezer');
    expect(resolution.resolveCoverNow(artistGap('Unseen')).from).toBe('own');
  });

  it('does not remember a failed request, and retries it after a pause', async () => {
    let failing = true;
    mockBackups.deezer = backup('deezer', () => {
      if (failing) throw new Error('unreachable');
      return url('deezer');
    });
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });
    const gap = artistGap('Flaky');

    request(resolution, gap);
    await flush();
    request(resolution, gap);
    await flush();
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);

    failing = false;
    now.mockReturnValue(1_000_000 + 6 * 60 * 1000);
    request(resolution, gap);
    await flush();

    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(2);
    expect(resolution.resolveCoverNow(gap).from).toBe('deezer');
    now.mockRestore();
  });

  it('keeps what it found in storage, keyed by source and subject', async () => {
    mockBackups.deezer = backup('deezer', () => url('deezer'));
    const { resolution, storage } = load();
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });

    request(resolution, artistGap('Stored', 'mbid-stored'));
    await flush();

    const raw = storage.mmkv.getString('cover-backup:v2:deezer:artist:mbid:mbid-stored');
    expect(raw && JSON.parse(raw).cover).toEqual(url('deezer'));
  });

  it('reuses a positive MMKV answer after the resolver is reloaded', async () => {
    mockBackups.deezer = backup('deezer', () => url('persisted'));
    const gap = artistGap('Persisted', 'mbid-restart');
    const first = load();
    first.resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });
    request(first.resolution, gap);
    await flush();
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);

    const second = load();
    second.resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });
    expect(second.resolution.resolveCoverNow(gap)).toEqual({ cover: url('persisted'), from: 'deezer' });
    request(second.resolution, gap);
    await flush();
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);
  });

  it('drops answers kept under the old exact-name rule and asks again', async () => {
    mockBackups.deezer = backup('deezer', () => url('deezer'));
    const { resolution, storage } = load();
    const retired = 'cover-backup:v1:deezer:artist:mbid:mbid-old';
    storage.mmkv.set(retired, JSON.stringify({ cover: null, at: Date.now() }));
    resolution.setCoverResolutionContext({ backups: ['deezer'], online: true });

    request(resolution, artistGap('Old Miss', 'mbid-old'));
    await flush();

    expect(storage.mmkv.getString(retired)).toBeUndefined();
    expect(mockBackups.deezer.lookup).toHaveBeenCalledTimes(1);
    expect(resolution.resolveCoverNow(artistGap('Old Miss', 'mbid-old')).from).toBe('deezer');
  });

  it('names what it depends on, so a drawing surface knows to ask again', () => {
    const { resolution } = load();
    resolution.setCoverResolutionContext({ backups: ['coverartarchive', 'deezer'], online: true });
    expect(resolution.coverResolutionContextKey()).toBe('online|coverartarchive,deezer');
  });
});

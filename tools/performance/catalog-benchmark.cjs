'use strict';

const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const { createCatalogFixture } = require('./fixture.cjs');
const { createMemoryStorage, installProjectRuntime } = require('./project.cjs');

const ROOT = path.resolve(__dirname, '../..');
const SERVER_ID = 'catalog-benchmark-server';
const DEFAULT_SIZES = [5000, 20000, 80000];
const DEFAULT_OUTPUT = 'build/p1p2p3/catalog-benchmark';
const RESOURCE_ORDER = ['albums', 'artists', 'playlists', 'tracks', 'starred', 'genres'];
const HYDRATION_ORDER = ['albums', 'artists', 'playlists', 'starred', 'genres', 'tracks'];
const SOURCE_FILES = [
  'tools/performance/catalog-benchmark.cjs',
  'tools/performance/fixture.cjs',
  'tools/performance/project.cjs',
  'src/features/library/catalogPersistence.ts',
  'src/features/library/catalogQueries.ts',
  'src/features/library/catalogStore.ts',
  'src/features/library/localFirst.ts',
  'src/features/library/shareIdenticalParts.ts',
  'src/providers/server/navidrome/mapSong.ts',
  'src/providers/server/navidrome/mapAlbum.ts',
  'src/providers/server/navidrome/mapArtist.ts',
  'src/providers/server/navidrome/mapPlaylist.ts',
  'src/providers/server/navidrome/mapRefs.ts',
  'src/providers/server/navidrome/tagLists.ts',
  'src/domain/entities/internRef.ts',
  'src/domain/identity/matching.ts',
];

function assertRuntime() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major !== 22) throw new Error(`Node 22 is required; running ${process.version}`);
  if (typeof global.gc !== 'function') {
    throw new Error('Run with --expose-gc so memory snapshots have explicit collection points');
  }
}

function usage() {
  return [
    'Usage:',
    '  node --expose-gc tools/performance/catalog-benchmark.cjs [options]',
    '',
    'Options:',
    '  --sizes 5000,20000,80000  Synthetic track counts (default: all three)',
    '  --output PATH             Output basename, .json, or .md',
    `                            (default: ${DEFAULT_OUTPUT})`,
    '  --help                    Show this help',
    '',
    'Each size runs in a fresh Node 22 process. Fixtures are never written to disk.',
  ].join('\n');
}

function parseArguments(argv) {
  const options = { sizes: DEFAULT_SIZES, output: DEFAULT_OUTPUT, workerSize: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const readValue = name => {
      if (argument.startsWith(`${name}=`)) return argument.slice(name.length + 1);
      if (argument === name) {
        index += 1;
        if (index >= argv.length) throw new Error(`${name} needs a value`);
        return argv[index];
      }
      return null;
    };
    const sizes = readValue('--sizes');
    if (sizes !== null) {
      options.sizes = sizes.split(',').map(value => {
        const size = Number(value.trim());
        if (!Number.isSafeInteger(size) || size <= 0) throw new Error(`Invalid catalog size: ${value}`);
        return size;
      });
      if (options.sizes.length === 0) throw new Error('--sizes needs at least one size');
      continue;
    }
    const output = readValue('--output');
    if (output !== null) {
      options.output = output;
      continue;
    }
    const worker = readValue('--worker');
    if (worker !== null) {
      options.workerSize = Number(worker);
      continue;
    }
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}\n\n${usage()}`);
  }
  options.sizes = [...new Set(options.sizes)].sort((a, b) => a - b);
  return options;
}

function outputBasename(value) {
  const resolved = path.resolve(ROOT, value);
  return /\.(json|md)$/i.test(resolved) ? resolved.slice(0, -path.extname(resolved).length) : resolved;
}

function memoryUsage() {
  const memory = process.memoryUsage();
  return {
    rssBytes: memory.rss,
    heapTotalBytes: memory.heapTotal,
    heapUsedBytes: memory.heapUsed,
    externalBytes: memory.external,
    arrayBuffersBytes: memory.arrayBuffers,
  };
}

function collectMemory() {
  global.gc();
  return memoryUsage();
}

function milliseconds(start) {
  return Math.round((performance.now() - start) * 1000) / 1000;
}

function delta(before, after) {
  return {
    rssBytes: after.rssBytes - before.rssBytes,
    heapTotalBytes: after.heapTotalBytes - before.heapTotalBytes,
    heapUsedBytes: after.heapUsedBytes - before.heapUsedBytes,
    externalBytes: after.externalBytes - before.externalBytes,
    arrayBuffersBytes: after.arrayBuffersBytes - before.arrayBuffersBytes,
  };
}

function storedChunks(storage, name) {
  const prefix = `${SERVER_ID}:${name}@`;
  const headRaw = storage.getString(`${prefix}head`);
  if (headRaw === undefined) throw new Error(`Missing persisted head for ${name}`);
  const head = JSON.parse(headRaw);
  const raws = [];
  for (let index = 0; index < head.count; index += 1) {
    const raw = storage.getString(`${prefix}${head.generation}#${index}`);
    if (raw === undefined) throw new Error(`Missing ${name} chunk ${index}`);
    raws.push(raw);
  }
  return { head, headRaw, raws };
}

function countOfResource(value) {
  if (Array.isArray(value)) return value.length;
  if (value && Array.isArray(value.songs) && Array.isArray(value.albums)) {
    return { songs: value.songs.length, albums: value.albums.length };
  }
  return 1;
}

function persistResources(storage, resources, writeCatalogResource) {
  const measurements = {};
  for (const name of RESOURCE_ORDER) {
    const start = performance.now();
    writeCatalogResource(SERVER_ID, name, resources[name]);
    const inMemoryPersistMs = milliseconds(start);
    const { head, headRaw, raws } = storedChunks(storage, name);
    const hash = createHash('sha256');
    let dataUtf8Bytes = 0;
    let maximumChunkUtf8Bytes = 0;
    for (const raw of raws) {
      const bytes = Buffer.byteLength(raw, 'utf8');
      dataUtf8Bytes += bytes;
      maximumChunkUtf8Bytes = Math.max(maximumChunkUtf8Bytes, bytes);
      hash.update(raw, 'utf8');
    }
    measurements[name] = {
      kind: head.array ? 'array' : 'object',
      entryCount: countOfResource(resources[name]),
      chunkCount: raws.length,
      chunkSize: 5000,
      dataUtf8Bytes,
      headUtf8Bytes: Buffer.byteLength(headRaw, 'utf8'),
      totalStoredUtf8Bytes: dataUtf8Bytes + Buffer.byteLength(headRaw, 'utf8'),
      maximumChunkUtf8Bytes,
      dataSha256: hash.digest('hex'),
      inMemoryPersistMs,
    };
  }
  return measurements;
}

function measureEmbeddedTrackReferences(tracks) {
  let artistValueUtf8Bytes = 0;
  let albumValueUtf8Bytes = 0;
  for (const track of tracks) {
    artistValueUtf8Bytes += Buffer.byteLength(JSON.stringify(track.artist), 'utf8');
    albumValueUtf8Bytes += Buffer.byteLength(JSON.stringify(track.album), 'utf8');
  }
  return {
    artistValueUtf8Bytes,
    albumValueUtf8Bytes,
    combinedValueUtf8Bytes: artistValueUtf8Bytes + albumValueUtf8Bytes,
    note: 'Sum of standalone JSON values; not an estimate of normalized-schema savings.',
  };
}

function measureIndependentParse(storage) {
  const resources = {};
  for (const name of RESOURCE_ORDER) {
    global.gc();
    const before = memoryUsage();
    const { head, raws } = storedChunks(storage, name);
    let jsonParseMs = 0;
    let value;
    const readStart = performance.now();
    if (head.array) {
      const all = [];
      for (const raw of raws) {
        const parseStart = performance.now();
        const entries = JSON.parse(raw);
        jsonParseMs += performance.now() - parseStart;
        for (const entry of entries) all.push(entry);
      }
      value = all;
    } else {
      const parseStart = performance.now();
      value = JSON.parse(raws[0]);
      jsonParseMs += performance.now() - parseStart;
    }
    const readAndAssembleMs = milliseconds(readStart);
    const after = memoryUsage();
    resources[name] = {
      jsonParseMs: Math.round(jsonParseMs * 1000) / 1000,
      readAndAssembleMs,
      parsedEntryCount: countOfResource(value),
      memoryBefore: before,
      memoryAfter: after,
      memoryDelta: delta(before, after),
    };
    value = null;
  }
  global.gc();
  return resources;
}

const yieldToNodeEventLoop = () => new Promise(resolve => setTimeout(resolve, 0));

async function measureHydration(storage, readCatalogResource, shareIdenticalParts) {
  const cache = new Map();
  const resources = {};
  const before = collectMemory();
  const wallStart = performance.now();
  let synchronousWorkMs = 0;
  for (const name of HYDRATION_ORDER) {
    const workStart = performance.now();
    const stored = shareIdenticalParts(readCatalogResource(SERVER_ID, name));
    if (stored === undefined) throw new Error(`Hydration returned undefined for ${name}`);
    cache.set(name, stored);
    const workMs = milliseconds(workStart);
    synchronousWorkMs += workMs;
    resources[name] = {
      workMs,
      hydratedEntryCount: countOfResource(stored),
      memoryAfterWithoutForcedGc: memoryUsage(),
    };
    await yieldToNodeEventLoop();
  }
  const wallMs = milliseconds(wallStart);
  const after = collectMemory();
  return {
    cache,
    measurements: {
      order: HYDRATION_ORDER,
      chunkReadShareAndCacheWorkMs: Math.round(synchronousWorkMs * 1000) / 1000,
      wallIncludingZeroDelayYieldsMs: wallMs,
      yieldCount: HYDRATION_ORDER.length,
      resources,
      memoryBefore: before,
      memoryAfter: after,
      retainedMemoryDelta: delta(before, after),
    },
  };
}

function validateSharedReferences(tracks) {
  const artistReferences = new Set();
  const albumReferences = new Set();
  const provenanceValues = new Set();
  for (const track of tracks) {
    artistReferences.add(track.artist);
    albumReferences.add(track.album);
    provenanceValues.add(track.provenance);
  }
  return {
    trackCount: tracks.length,
    distinctArtistReferenceObjects: artistReferences.size,
    distinctAlbumReferenceObjects: albumReferences.size,
    distinctProvenanceObjects: provenanceValues.size,
  };
}

function measureIndexes(cache, buildCatalogStore) {
  const beforeCatalogIndexes = collectMemory();
  const catalogStart = performance.now();
  const store = buildCatalogStore({
    songs: cache.get('tracks'),
    albums: cache.get('albums'),
    artists: cache.get('artists'),
    playlists: cache.get('playlists'),
  });
  const catalogStoreBuildMs = milliseconds(catalogStart);
  const afterCatalogIndexes = collectMemory();

  const identityStart = performance.now();
  const match = store.match;
  const lazyIdentityIndexBuildMs = milliseconds(identityStart);
  const afterIdentityIndex = collectMemory();

  if (store.songs.size !== cache.get('tracks').length) throw new Error('Song index is incomplete');
  if (match.songs.size !== cache.get('tracks').length) throw new Error('Identity song index is incomplete');

  return {
    store,
    measurements: {
      catalogStoreBuildMs,
      lazyIdentityIndexBuildMs,
      catalogIndexSizes: {
        songs: store.songs.size,
        albums: store.albums.size,
        artists: store.artists.size,
        playlists: store.playlists.size,
        songByNativeId: store.songByNativeId.size,
        albumByNativeId: store.albumByNativeId.size,
        artistByNativeId: store.artistByNativeId.size,
        playlistByNativeId: store.playlistByNativeId.size,
        albumIdsByArtist: store.albumIdsByArtist.size,
        songIdsByAlbum: store.songIdsByAlbum.size,
        songIdsByArtist: store.songIdsByArtist.size,
        albumIdsByGenre: store.albumIdsByGenre.size,
      },
      identityIndexSizes: {
        songs: match.songs.size,
        albums: match.albums.size,
        artists: match.artists.size,
      },
      memoryBeforeCatalogIndexes: beforeCatalogIndexes,
      memoryAfterCatalogIndexes: afterCatalogIndexes,
      catalogIndexRetainedMemoryDelta: delta(beforeCatalogIndexes, afterCatalogIndexes),
      memoryAfterIdentityIndex: afterIdentityIndex,
      identityIndexRetainedMemoryDelta: delta(afterCatalogIndexes, afterIdentityIndex),
    },
  };
}

function totalsByResource(measurements, field) {
  return Object.values(measurements).reduce((total, resource) => total + resource[field], 0);
}

async function runWorker(trackCount) {
  const storage = createMemoryStorage();
  const project = installProjectRuntime(ROOT, storage);
  try {
    const { writeCatalogResource, readCatalogResource } = project.requireProject('features/library/catalogPersistence.ts');
    const { shareIdenticalParts } = project.requireProject('features/library/shareIdenticalParts.ts');
    const { buildCatalogStore } = project.requireProject('features/library/catalogStore.ts');
    const { clearInternedRefs } = project.requireProject('domain/entities/internRef.ts');
    const mappers = {
      mapSong: project.requireProject('providers/server/navidrome/mapSong.ts').mapSong,
      mapAlbum: project.requireProject('providers/server/navidrome/mapAlbum.ts').mapAlbum,
      mapArtist: project.requireProject('providers/server/navidrome/mapArtist.ts').mapArtist,
      mapPlaylist: project.requireProject('providers/server/navidrome/mapPlaylist.ts').mapPlaylist,
      serverProvenance: project.requireProject('domain/identity/Provenance.ts').serverProvenance,
    };

    const processBaseline = collectMemory();
    const fixtureStart = performance.now();
    let fixture = createCatalogFixture(trackCount, mappers);
    const fixtureGenerationMs = milliseconds(fixtureStart);
    const fixtureDescription = fixture.description;
    let resources = fixture.resources;
    fixture = null;
    const afterFixtureMapping = collectMemory();

    const serialization = persistResources(storage, resources, writeCatalogResource);
    const embeddedTrackReferences = measureEmbeddedTrackReferences(resources.tracks);
    embeddedTrackReferences.percentOfTrackDataUtf8Bytes =
      embeddedTrackReferences.combinedValueUtf8Bytes / serialization.tracks.dataUtf8Bytes * 100;
    const expectedCounts = Object.fromEntries(RESOURCE_ORDER.map(name => [name, countOfResource(resources[name])]));

    // A cold start has no mapped fixture beside its persisted strings. Drop the
    // mapper output and its intern pools before any parse/hydration snapshots.
    resources = null;
    clearInternedRefs();
    global.gc();

    const independentParse = measureIndependentParse(storage);
    for (const name of RESOURCE_ORDER) {
      if (JSON.stringify(independentParse[name].parsedEntryCount) !== JSON.stringify(expectedCounts[name])) {
        throw new Error(`Independent parse changed the entry count for ${name}`);
      }
    }
    const beforeHydration = collectMemory();
    const hydrated = await measureHydration(storage, readCatalogResource, shareIdenticalParts);
    for (const name of RESOURCE_ORDER) {
      const actual = hydrated.measurements.resources[name].hydratedEntryCount;
      if (JSON.stringify(actual) !== JSON.stringify(expectedCounts[name])) {
        throw new Error(`Hydration changed the entry count for ${name}`);
      }
    }
    const sharedTrackReferences = validateSharedReferences(hydrated.cache.get('tracks'));
    const indexes = measureIndexes(hydrated.cache, buildCatalogStore);
    if (project.warnings.length > 0) throw new Error(`Catalog persistence warned: ${JSON.stringify(project.warnings)}`);

    return {
      trackCount,
      fixture: fixtureDescription,
      serialization,
      serializedTotals: {
        dataUtf8Bytes: totalsByResource(serialization, 'dataUtf8Bytes'),
        headUtf8Bytes: totalsByResource(serialization, 'headUtf8Bytes'),
        totalStoredUtf8Bytes: totalsByResource(serialization, 'totalStoredUtf8Bytes'),
        inMemoryPersistMs: Math.round(totalsByResource(serialization, 'inMemoryPersistMs') * 1000) / 1000,
      },
      embeddedTrackReferences,
      independentParse,
      independentParseTotals: {
        jsonParseMs: Math.round(RESOURCE_ORDER.reduce((sum, name) => sum + independentParse[name].jsonParseMs, 0) * 1000) / 1000,
        readAndAssembleMs: Math.round(RESOURCE_ORDER.reduce((sum, name) => sum + independentParse[name].readAndAssembleMs, 0) * 1000) / 1000,
      },
      hydration: hydrated.measurements,
      sharedTrackReferences,
      indexes: indexes.measurements,
      memory: {
        processBaseline,
        afterFixtureMapping,
        beforeHydration,
        note: 'Cold snapshots retain the Map-backed serialized strings. They simulate MMKV values in the Node heap, not native MMKV/RSS.',
      },
      fixtureGenerationMs,
      validation: {
        allResourceCountsRoundTrip: true,
        realProjectFunctionsUsed: [
          'Navidrome entity mappers',
          'writeCatalogResource',
          'readCatalogResource',
          'shareIdenticalParts',
          'buildCatalogStore',
          'lazy buildLibraryIndex through store.match',
        ],
        nativeBoundariesReplaced: ['MMKV string storage', 'diagnostic logging'],
        persistenceWarnings: project.warnings,
      },
    };
  } finally {
    project.restore();
  }
}

function sourceHashes() {
  return Object.fromEntries(SOURCE_FILES.map(file => [
    file,
    createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex'),
  ]));
}

function runSize(trackCount) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      ...process.execArgv,
      __filename,
      '--worker',
      String(trackCount),
    ], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) {
        reject(new Error(`Benchmark worker ${trackCount} exited ${code}: ${stderr || stdout}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (error) {
        reject(new Error(`Invalid worker output for ${trackCount}: ${error}; ${stdout}; ${stderr}`));
      }
    });
  });
}

function mib(bytes) {
  return (bytes / 1048576).toFixed(2);
}

function ms(value) {
  return Number(value).toFixed(2);
}

function markdownReport(report) {
  const lines = [
    '# Reproducible catalog benchmark',
    '',
    '> **Scope: real measurements on desktop Node.js 22 / V8 only.** These are not Hermes, React Native, native-MMKV, simulator, or physical-device measurements. No device extrapolation is reported as a measurement.',
    '',
    '## Environment and method',
    '',
    `- Node: \`${report.environment.nodeVersion}\`; V8: \`${report.environment.v8Version}\`; TypeScript: \`${report.environment.typescriptVersion}\``,
    `- OS: \`${report.environment.platform} ${report.environment.release} ${report.environment.arch}\``,
    `- CPU: ${report.environment.cpuModel}; logical CPUs: ${report.environment.logicalCpuCount}`,
    `- Sizes: ${report.results.map(result => result.trackCount.toLocaleString('en-US')).join(', ')} tracks; one fresh process per size; one measured pass per operation; no warm-up repetition`,
    '- Fixtures: deterministic synthetic Subsonic DTOs passed through the real Navidrome entity mappers. Data SHA-256 excludes generation-bearing head records. Timings and memory are inherently run-dependent.',
    '- Persistence: real `writeCatalogResource` / `readCatalogResource`, 5,000-entry chunks, with only the MMKV string store replaced by a synchronous `Map`. No disk I/O or native bridge time is represented.',
    '- Independent parse: strict `JSON.parse` time is separate from parse-plus-array-assembly time. Parsed values are released between resources.',
    '- Hydration: real chunked read plus `shareIdenticalParts`, resource-at-a-time with tracks last, a plain `Map` standing in for QueryClient, and a zero-delay yield after each resource. Initial idle scheduling, React rendering, and native storage are excluded.',
    '- Indexes: real `buildCatalogStore`, then the real lazy identity index via `store.match`, measured separately.',
    '- Memory: Node process RSS and V8 heap at explicit `--expose-gc` collection points. Cold snapshots include the Map-backed JSON strings in the Node heap; they are not native MMKV memory figures.',
    '',
    'Source SHA-256 values in the JSON bind this run to the exact benchmark and project source files used.',
    '',
    '## Serialized size and fixture shape',
    '',
    '| Tracks | Albums | Artists | Playlists | Catalog data (MiB) | Track data (MiB) | Artist+album ref values in tracks (MiB) | Ref values / track bytes |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const result of report.results) {
    lines.push(`| ${result.trackCount.toLocaleString('en-US')} | ${result.fixture.albumCount.toLocaleString('en-US')} | ${result.fixture.artistCount.toLocaleString('en-US')} | ${result.fixture.playlistCount} | ${mib(result.serializedTotals.dataUtf8Bytes)} | ${mib(result.serialization.tracks.dataUtf8Bytes)} | ${mib(result.embeddedTrackReferences.combinedValueUtf8Bytes)} | ${result.embeddedTrackReferences.percentOfTrackDataUtf8Bytes.toFixed(2)}% |`);
  }
  lines.push(
    '',
    'The reference-value bytes are the measured sums of standalone `JSON.stringify(track.artist)` and `JSON.stringify(track.album)` values. They are not a prediction of normalized-schema savings.',
    '',
    '### Per-resource serialization',
    '',
    '| Tracks | Resource | Entries | Chunks | Data (MiB) | Largest chunk (MiB) | In-memory persist (ms) | Data SHA-256 (first 16) |',
    '| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |',
  );
  for (const result of report.results) {
    for (const name of RESOURCE_ORDER) {
      const resource = result.serialization[name];
      const entries = typeof resource.entryCount === 'object'
        ? `${resource.entryCount.songs} songs / ${resource.entryCount.albums} albums`
        : resource.entryCount.toLocaleString('en-US');
      lines.push(`| ${result.trackCount.toLocaleString('en-US')} | ${name} | ${entries} | ${resource.chunkCount} | ${mib(resource.dataUtf8Bytes)} | ${mib(resource.maximumChunkUtf8Bytes)} | ${ms(resource.inMemoryPersistMs)} | \`${resource.dataSha256.slice(0, 16)}\` |`);
    }
  }
  lines.push(
    '',
    '## Parse and hydration timings',
    '',
    '| Tracks | Resource | JSON.parse only (ms) | Parse + assemble (ms) | Parse heap delta (MiB) | Hydration read/share/cache work (ms) |',
    '| ---: | --- | ---: | ---: | ---: | ---: |',
  );
  for (const result of report.results) {
    for (const name of RESOURCE_ORDER) {
      const parsed = result.independentParse[name];
      const hydrated = result.hydration.resources[name];
      lines.push(`| ${result.trackCount.toLocaleString('en-US')} | ${name} | ${ms(parsed.jsonParseMs)} | ${ms(parsed.readAndAssembleMs)} | ${mib(parsed.memoryDelta.heapUsedBytes)} | ${ms(hydrated.workMs)} |`);
    }
  }
  lines.push(
    '',
    '| Tracks | All JSON.parse (ms) | Hydration work (ms) | Hydration wall incl. yields (ms) | Hydration retained heap delta (MiB) | Distinct artist/album/provenance objects after sharing |',
    '| ---: | ---: | ---: | ---: | ---: | ---: |',
  );
  for (const result of report.results) {
    lines.push(`| ${result.trackCount.toLocaleString('en-US')} | ${ms(result.independentParseTotals.jsonParseMs)} | ${ms(result.hydration.chunkReadShareAndCacheWorkMs)} | ${ms(result.hydration.wallIncludingZeroDelayYieldsMs)} | ${mib(result.hydration.retainedMemoryDelta.heapUsedBytes)} | ${result.sharedTrackReferences.distinctArtistReferenceObjects} / ${result.sharedTrackReferences.distinctAlbumReferenceObjects} / ${result.sharedTrackReferences.distinctProvenanceObjects} |`);
  }
  lines.push(
    '',
    '## Index construction and retained memory',
    '',
    '| Tracks | Catalog indexes (ms) | Lazy identity index (ms) | Catalog-index heap delta (MiB) | Identity-index heap delta (MiB) |',
    '| ---: | ---: | ---: | ---: | ---: |',
  );
  for (const result of report.results) {
    lines.push(`| ${result.trackCount.toLocaleString('en-US')} | ${ms(result.indexes.catalogStoreBuildMs)} | ${ms(result.indexes.lazyIdentityIndexBuildMs)} | ${mib(result.indexes.catalogIndexRetainedMemoryDelta.heapUsedBytes)} | ${mib(result.indexes.identityIndexRetainedMemoryDelta.heapUsedBytes)} |`);
  }
  lines.push(
    '',
    '| Tracks | Pre-hydration heap / RSS (MiB) | Post-hydration heap / RSS (MiB) | Post-catalog-index heap / RSS (MiB) | Post-identity-index heap / RSS (MiB) |',
    '| ---: | ---: | ---: | ---: | ---: |',
  );
  for (const result of report.results) {
    const pre = result.hydration.memoryBefore;
    const hydrated = result.hydration.memoryAfter;
    const catalog = result.indexes.memoryAfterCatalogIndexes;
    const identity = result.indexes.memoryAfterIdentityIndex;
    const pair = memory => `${mib(memory.heapUsedBytes)} / ${mib(memory.rssBytes)}`;
    lines.push(`| ${result.trackCount.toLocaleString('en-US')} | ${pair(pre)} | ${pair(hydrated)} | ${pair(catalog)} | ${pair(identity)} |`);
  }

  const largest = report.results[report.results.length - 1];
  lines.push(
    '',
    '## Limited conclusion for future normalization work',
    '',
    `At ${largest.trackCount.toLocaleString('en-US')} synthetic tracks, this desktop run serialized ${mib(largest.serializedTotals.dataUtf8Bytes)} MiB of catalog data (${mib(largest.serialization.tracks.dataUtf8Bytes)} MiB tracks), spent ${ms(largest.independentParseTotals.jsonParseMs)} ms in the measured JSON.parse calls, and completed simulated chunked hydration in ${ms(largest.hydration.chunkReadShareAndCacheWorkMs)} ms of work. The embedded artist/album reference values alone were ${mib(largest.embeddedTrackReferences.combinedValueUtf8Bytes)} MiB, ${largest.embeddedTrackReferences.percentOfTrackDataUtf8Bytes.toFixed(2)}% of track JSON.`,
    '',
    'That duplication is a measured property of this fixture and makes reference normalization a candidate for a future, separately reviewed schema benchmark. This run does not implement or validate normalization, does not estimate its savings, and does not establish Hermes/device latency, memory ceilings, responsiveness, or OOM safety. Chunked persistence changes allocation/read boundaries, not the total denormalized payload or the cost of constructing the still-required indexes.',
    '',
  );
  return lines.join('\n');
}

async function main(options) {
  const results = [];
  for (const size of options.sizes) {
    process.stderr.write(`Measuring ${size.toLocaleString('en-US')} tracks in a fresh Node process...\n`);
    results.push(await runSize(size));
  }
  const report = {
    schemaVersion: 1,
    scope: {
      measurementClass: 'desktop-node-v8-real-measurements',
      nodeMajor: 22,
      hermesMeasured: false,
      reactNativeMeasured: false,
      nativeMmkvMeasured: false,
      simulatorMeasured: false,
      physicalDeviceMeasured: false,
      extrapolationsIncludedAsMeasurements: false,
      caveat: 'Do not use these desktop numbers as Hermes, device, native-MMKV, React rendering, or user-experience measurements.',
    },
    environment: {
      nodeVersion: process.version,
      nodeExecArgv: process.execArgv,
      v8Version: process.versions.v8,
      typescriptVersion: require(require.resolve('typescript/package.json', { paths: [ROOT] })).version,
      platform: process.platform,
      release: os.release(),
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      logicalCpuCount: os.cpus().length,
      totalMemoryBytes: os.totalmem(),
    },
    method: {
      fixtureDeterministic: true,
      fixturesWrittenToDisk: false,
      freshProcessPerSize: true,
      measuredPassesPerOperation: 1,
      warmupRepetitions: 0,
      forcedGcForLabelledRetainedSnapshots: true,
      chunkSize: 5000,
      hydrationOrder: HYDRATION_ORDER,
      hydrationYield: 'setTimeout(0) after each resource',
      sourceSha256: sourceHashes(),
      exclusions: [
        'Hermes and device extrapolation',
        'native MMKV bridge, mmap, disk I/O, and compaction',
        'React Query implementation and React rendering',
        'initial requestIdleCallback delay',
        'network and server response mapping time',
      ],
    },
    results,
  };
  const basename = outputBasename(options.output);
  fs.mkdirSync(path.dirname(basename), { recursive: true });
  fs.writeFileSync(`${basename}.json`, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(`${basename}.md`, markdownReport(report));
  process.stdout.write(`Wrote ${path.relative(ROOT, `${basename}.json`)} and ${path.relative(ROOT, `${basename}.md`)}\n`);
}

const options = parseArguments(process.argv.slice(2));
if (options.help) {
  process.stdout.write(`${usage()}\n`);
} else {
  assertRuntime();
  if (options.workerSize !== null) {
    if (!Number.isSafeInteger(options.workerSize) || options.workerSize <= 0) {
      throw new Error(`Invalid worker size: ${options.workerSize}`);
    }
    runWorker(options.workerSize)
      .then(result => { process.stdout.write(JSON.stringify(result)); })
      .catch(error => {
        process.stderr.write(`${error.stack || error}\n`);
        process.exitCode = 1;
      });
  } else {
    main(options).catch(error => {
      process.stderr.write(`${error.stack || error}\n`);
      process.exitCode = 1;
    });
  }
}

# Catalog benchmark

Reproducible, synthetic catalog measurements for the current entity and
persistence shapes. The benchmark is deliberately isolated from the app: it
changes no runtime architecture and writes no fixture or build artifact into
the tracked source tree.

## Run

Requires **Node 22** and the repository's existing `node_modules` (the loader
uses the already-declared TypeScript development dependency). React Native and
native MMKV are neither required nor loaded.

```sh
node --expose-gc tools/performance/catalog-benchmark.cjs \
  --sizes 5000,20000,80000 \
  --output build/p1p2p3/catalog-benchmark
```

Both options are optional; the values above are the defaults. `--sizes` also
accepts a single count. `--output` accepts a basename or a path ending in
`.json` or `.md`; the runner always writes both extensions.

The default outputs are:

- `build/p1p2p3/catalog-benchmark.json` — complete measurements, environment,
  method boundaries, source hashes, and validation results;
- `build/p1p2p3/catalog-benchmark.md` — readable tables and a limited
  normalization conclusion.

`build/` is already ignored. Keep generated benchmark output out of Git.

## What actually runs

Each requested size runs sequentially in a **fresh Node process**, avoiding
cross-size heap and intern-pool contamination.

1. `fixture.cjs` creates deterministic, realistic Subsonic DTOs: variable
   album and discography sizes, genres/moods, identifiers, ratings, listening
   metadata, ReplayGain, audio properties, paths, playlists, favourites, and
   genres. No random wall-clock values enter entity data.
2. The real Navidrome mappers turn those DTOs into the app's `Song`, `Album`,
   `Artist`, and `Playlist` shapes. Listing semantics are preserved: album,
   artist, and playlist relationship arrays are empty while origin counts are
   populated.
3. The real `writeCatalogResource` serializes 5,000-entry chunks. Only MMKV's
   synchronous string API is replaced by a `Map`; diagnostic logging is the
   other small stub. The benchmark fails if persistence logs a warning or a
   round-trip changes a resource count.
4. An independent pass measures time inside `JSON.parse`, separately from
   parse-plus-array-assembly. It releases each parsed resource before the next.
5. A simulated cold hydration runs the real `readCatalogResource` and
   `shareIdenticalParts`, in the app's resource order with tracks last. A plain
   `Map` stands in for QueryClient and `setTimeout(0)` stands in for the yield
   between resources.
6. The real `buildCatalogStore` indexes the hydrated arrays. Accessing
   `store.match` then builds and separately measures the real lazy identity
   index.
7. Node RSS, heap, external memory, and ArrayBuffer memory are sampled at
   labelled points. Retained-memory snapshots use explicit garbage collection
   via `--expose-gc`.

`project.cjs` transpiles the imported project TypeScript in memory and resolves
the existing `@/` alias. It does not emit compiled files. A guard rejects an
accidental import of React, React Native, or react-native-mmkv.

## Measurement boundary

These are **real desktop Node.js 22 / V8 measurements only**. They are not
Hermes, React Native, native-MMKV, simulator, or physical-device measurements,
and the report contains no device extrapolation presented as a measurement.

In particular:

- the `Map` store performs no native bridge call, mmap, disk I/O, or MMKV
  compaction;
- Map-backed JSON strings remain in the Node heap, unlike native MMKV values;
- initial `requestIdleCallback` delay, React Query internals, rendering,
  network requests, and server response mapping time are excluded;
- one measured pass is not a latency distribution or a device performance
  guarantee;
- embedded artist/album reference bytes are standalone serialized values, not
  an estimate of normalized-schema savings.

The fixture data and per-resource SHA-256 values are deterministic across runs
and platforms. Timing and memory numbers naturally vary. JSON source hashes
bind each report to the exact benchmark and project sources it exercised.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

/**
 * Loads the project's pure TypeScript modules in Node without Metro, React
 * Native, or native MMKV. Only the native storage and diagnostics boundaries
 * are replaced; catalog serialization, hydration sharing, and index code run
 * from src/ itself.
 */
function installProjectRuntime(rootDir, catalogStorage) {
  const ts = require(require.resolve('typescript', { paths: [rootDir] }));
  const srcDir = path.join(rootDir, 'src');
  const originalResolve = Module._resolveFilename;
  const originalLoad = Module._load;
  const originalTsExtension = require.extensions['.ts'];
  const warnings = [];

  require.extensions['.ts'] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const output = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        sourceMap: false,
      },
    }).outputText;
    module._compile(output, filename);
  };

  Module._resolveFilename = function resolveProjectFilename(request, parent, isMain, options) {
    const resolvedRequest = request.startsWith('@/')
      ? path.join(srcDir, request.slice(2))
      : request;
    return originalResolve.call(this, resolvedRequest, parent, isMain, options);
  };

  Module._load = function loadProjectModule(request, parent, isMain) {
    if (request === 'react-native' || request === 'react-native-mmkv' || request === 'react') {
      throw new Error(`The catalog benchmark must not load ${request}`);
    }
    if (request === '@/state/mmkvStorage') return { catalogStorage };
    if (request === '@/features/diagnostics/errorDetail') {
      return { detailOf: error => String(error) };
    }
    if (request === '@/features/diagnostics/log') {
      return {
        log: {
          library: {
            warn: (message, detail) => {
              warnings.push({ message, detail });
            },
          },
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  const requireProject = relativePath => require(path.join(srcDir, relativePath));

  return {
    requireProject,
    warnings,
    restore() {
      Module._resolveFilename = originalResolve;
      Module._load = originalLoad;
      if (originalTsExtension) require.extensions['.ts'] = originalTsExtension;
      else delete require.extensions['.ts'];
    },
  };
}

/** The synchronous MMKV surface used by catalogPersistence, backed by Map. */
function createMemoryStorage() {
  const values = new Map();
  return {
    values,
    set(key, value) {
      if (typeof value !== 'string') throw new Error('Benchmark storage accepts strings only');
      values.set(key, value);
    },
    getString(key) {
      return values.get(key);
    },
    getAllKeys() {
      return [...values.keys()];
    },
    remove(key) {
      values.delete(key);
    },
    contains(key) {
      return values.has(key);
    },
    clearAll() {
      values.clear();
    },
    trim() {},
  };
}

module.exports = { createMemoryStorage, installProjectRuntime };

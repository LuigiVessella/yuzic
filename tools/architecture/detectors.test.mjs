import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ArchitectureToolError,
  ArchitectureToolUnavailableError,
  runTool,
} from './detectors.mjs';

test('runTool reports a missing tool as unavailable', () => {
  assert.throws(
    () => runTool('tools/architecture/definitely-missing-tool.js', []),
    ArchitectureToolUnavailableError,
  );
});

test('runTool reports a non-zero process as an execution error', () => {
  assert.throws(
    () => runTool('tools/architecture/exit-fixture.mjs', []),
    ArchitectureToolError,
  );
});

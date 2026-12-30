import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';

function writeConfig(obj) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subagent-cfg-'));
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify(obj));
  return file;
}

const valid = {
  secretPath: 'a'.repeat(20),
  providers: [{ name: 'demo', type: 'demo' }],
};

test('a minimal config loads and fills defaults', () => {
  const cfg = loadConfig({ configPath: writeConfig(valid), env: {} });
  assert.equal(cfg.port, 8787);
  assert.equal(cfg.timeoutMs, 4000);
  assert.equal(cfg.providers.length, 1);
  assert.ok(cfg.stateDir.endsWith('state'));
});

test('environment overrides the file', () => {
  const cfg = loadConfig({
    configPath: writeConfig(valid),
    env: { PORT: '9999', SECRET_PATH: 'b'.repeat(24), BEARER_TOKEN: 'tok' },
  });
  assert.equal(cfg.port, 9999);
  assert.equal(cfg.secretPath, 'b'.repeat(24));
  assert.equal(cfg.bearerToken, 'tok');
});

test('a missing or weak secret path is refused', () => {
  assert.throws(() => loadConfig({ configPath: writeConfig({ providers: [{ name: 'd', type: 'demo' }] }), env: {} }), /secretPath is required/);
  assert.throws(() => loadConfig({ configPath: writeConfig({ ...valid, secretPath: 'short' }), env: {} }), /at least 16/);
});

test('no providers, duplicate names and bad ports are refused', () => {
  assert.throws(() => loadConfig({ configPath: writeConfig({ secretPath: 'a'.repeat(20), providers: [] }), env: {} }), /non-empty/);
  assert.throws(
    () => loadConfig({ configPath: writeConfig({ ...valid, providers: [{ name: 'x', type: 'demo' }, { name: 'x', type: 'demo' }] }), env: {} }),
    /duplicate/,
  );
  assert.throws(() => loadConfig({ configPath: writeConfig(valid), env: { PORT: 'abc' } }), /port/);
});

test('a missing config file is reported clearly', () => {
  assert.throws(() => loadConfig({ configPath: '/nonexistent/config.json', env: {} }), /not found/);
});

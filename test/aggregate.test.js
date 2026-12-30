import test from 'node:test';
import assert from 'node:assert/strict';
import { collectAll, filterSources } from '../src/aggregate.js';

const provider = (name, collect) => ({ name, type: 'test', collect });

test('collectAll merges projects and counts statuses', async () => {
  const report = await collectAll([
    provider('a', async () => [{ source: 'a', name: 'one', status: 'ok' }, { source: 'a', name: 'two', status: 'down' }]),
    provider('b', async () => [{ source: 'b', name: 'three', status: 'degraded' }]),
  ]);
  assert.equal(report.summary.sources, 2);
  assert.equal(report.summary.projects, 3);
  assert.deepEqual(report.summary.by_status, { ok: 1, degraded: 1, down: 1, unknown: 0 });
  assert.equal(report.sources[0].status, 'ok');
  assert.ok(report.duration_ms >= 0);
});

test('a failing provider is isolated, not fatal', async () => {
  const report = await collectAll([
    provider('good', async () => [{ source: 'good', name: 'x', status: 'ok' }]),
    provider('bad', async () => { throw new Error('upstream refused'); }),
  ]);
  assert.equal(report.summary.projects, 1);
  assert.equal(report.summary.sources_failed, 1);
  const bad = report.sources.find((s) => s.name === 'bad');
  assert.equal(bad.status, 'error');
  assert.match(bad.error, /upstream refused/);
});

test('a hanging provider is cut off at the timeout', async () => {
  const report = await collectAll(
    [provider('slow', () => new Promise(() => {})), provider('fast', async () => [])],
    { timeoutMs: 50 },
  );
  const slow = report.sources.find((s) => s.name === 'slow');
  assert.equal(slow.status, 'error');
  assert.match(slow.error, /timed out/);
  assert.equal(report.summary.sources_failed, 1);
});

test('projects are sorted by source then name', async () => {
  const report = await collectAll([
    provider('b', async () => [{ source: 'b', name: 'z', status: 'ok' }]),
    provider('a', async () => [{ source: 'a', name: 'y', status: 'ok' }, { source: 'a', name: 'x', status: 'ok' }]),
  ]);
  assert.deepEqual(report.projects.map((p) => p.name), ['x', 'y', 'z']);
});

test('filterSources narrows projects, sources and summary together', async () => {
  const report = await collectAll([
    provider('a', async () => [{ source: 'a', name: 'x', status: 'ok' }]),
    provider('b', async () => [{ source: 'b', name: 'y', status: 'down' }]),
  ]);
  const filtered = filterSources(report, ['b']);
  assert.equal(filtered.projects.length, 1);
  assert.equal(filtered.projects[0].name, 'y');
  assert.equal(filtered.sources.length, 1);
  assert.equal(filtered.summary.projects, 1);
  assert.equal(filtered.summary.by_status.down, 1);
  assert.equal(filterSources(report, []).projects.length, 2);
});

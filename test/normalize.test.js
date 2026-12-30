import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStatus, toProject, asRecordList, pickPath } from '../src/providers/normalize.js';

test('normalizeStatus maps vendor words onto the four states', () => {
  assert.equal(normalizeStatus('RUNNING'), 'ok');
  assert.equal(normalizeStatus(' healthy '), 'ok');
  assert.equal(normalizeStatus('warning'), 'degraded');
  assert.equal(normalizeStatus('stopped'), 'down');
  assert.equal(normalizeStatus('error'), 'down');
  assert.equal(normalizeStatus(undefined), 'unknown');
  assert.equal(normalizeStatus('something-else'), 'unknown');
});

test('toProject keeps the contract and moves extra fields into meta', () => {
  const p = toProject(
    { name: 'api', state: 'running', html_url: 'https://example.test/api', pushed_at: '2026-01-01T00:00:00Z', stars: 3 },
    { source: 'gh' },
  );
  assert.equal(p.name, 'api');
  assert.equal(p.status, 'ok');
  assert.equal(p.url, 'https://example.test/api');
  assert.equal(p.updated_at, '2026-01-01T00:00:00Z');
  assert.equal(p.meta.stars, 3);
  assert.equal(p.source, 'gh');
});

test('toProject falls back through id and title for the name', () => {
  assert.equal(toProject({ title: 'from-title' }, { source: 's' }).name, 'from-title');
  assert.equal(toProject({ id: 'from-id' }, { source: 's' }).name, 'from-id');
  assert.equal(toProject({}, { source: 's' }).name, 'unnamed');
});

test('asRecordList accepts the shapes sources actually return', () => {
  assert.deepEqual(asRecordList([{ name: 'a' }]), [{ name: 'a' }]);
  assert.deepEqual(asRecordList({ projects: [{ name: 'b' }] }), [{ name: 'b' }]);
  assert.deepEqual(asRecordList({ data: { items: [{ name: 'c' }] } }), [{ name: 'c' }]);
  assert.deepEqual(asRecordList({ nothing: true }), []);
  assert.deepEqual(asRecordList(null), []);
});

test('pickPath walks a dotted path safely', () => {
  assert.equal(pickPath({ a: { b: 2 } }, 'a.b'), 2);
  assert.equal(pickPath({ a: 1 }, 'a.b.c'), undefined);
  assert.equal(pickPath({ a: 1 }, null).a, 1);
});

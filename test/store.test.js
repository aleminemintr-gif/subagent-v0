import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CommandStore } from '../src/store.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'subagent-store-'));

test('a command is recorded, finished and readable back from disk', () => {
  const dir = tmp();
  const store = new CommandStore({ dir });
  const rec = store.add({ name: 'ping', args: { a: 1 } });
  assert.equal(rec.status, 'pending');
  const done = store.finish(rec.id, { result: { pong: true } });
  assert.equal(done.status, 'done');
  assert.equal(done.result.pong, true);

  const reopened = new CommandStore({ dir });
  assert.equal(reopened.get(rec.id).status, 'done');
});

test('a failed command records the error', () => {
  const store = new CommandStore({ dir: tmp() });
  const rec = store.add({ name: 'status' });
  assert.equal(store.finish(rec.id, { error: 'boom' }).status, 'failed');
  assert.equal(store.get(rec.id).error, 'boom');
});

test('history is capped and newest first', () => {
  const store = new CommandStore({ dir: tmp(), limit: 3 });
  for (let i = 0; i < 5; i += 1) store.add({ name: `c${i}` });
  const list = store.list(10);
  assert.equal(list.length, 3);
  assert.equal(list[0].name, 'c4');
  assert.equal(store.get('missing'), null);
});

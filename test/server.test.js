import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';

const SECRET = 'test-secret-path-0123456789';

async function start(overrides = {}) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'subagent-srv-'));
  const config = {
    host: '127.0.0.1',
    port: 0,
    secretPath: SECRET,
    timeoutMs: 1000,
    historyLimit: 50,
    allowCommandProviders: false,
    stateDir,
    providers: [{ name: 'demo', type: 'demo' }],
    ...overrides,
  };
  const server = createApp(config, { logger: { error() {} } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base, config };
}

const get = (url, headers) => fetch(url, { headers });
const post = (url, body, headers) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(headers || {}) }, body: JSON.stringify(body) });

test('health is public and reports the source count', async () => {
  const { server, base } = await start();
  const res = await get(`${base}/health`);
  const body = await res.json();
  server.close();
  assert.equal(res.status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.sources, 1);
});

test('the secret path is required and a wrong one is a 404', async () => {
  const { server, base } = await start();
  const wrong = await get(`${base}/wrong-secret-path-0123456789/status`);
  const bare = await get(`${base}/status`);
  server.close();
  assert.equal(wrong.status, 404);
  assert.equal(bare.status, 404);
  assert.deepEqual(await wrong.json(), { error: 'not_found' });
});

test('status returns the full report with summary and projects', async () => {
  const { server, base } = await start();
  const res = await get(`${base}/${SECRET}/status`);
  const body = await res.json();
  server.close();
  assert.equal(res.status, 200);
  assert.equal(body.summary.projects, 4);
  assert.equal(body.summary.by_status.ok, 2);
  assert.equal(body.summary.by_status.degraded, 1);
  assert.equal(body.summary.by_status.down, 1);
  assert.equal(body.projects[0].source, 'demo');
  assert.ok(body.generated_at);
});

test('status can be narrowed with ?sources=', async () => {
  const { server, base } = await start({
    providers: [
      { name: 'demo', type: 'demo' },
      { name: 'other', type: 'demo', options: { projects: [{ name: 'solo', status: 'ok' }] } },
    ],
  });
  const body = await (await get(`${base}/${SECRET}/status?sources=other`)).json();
  server.close();
  assert.equal(body.projects.length, 1);
  assert.equal(body.projects[0].name, 'solo');
  assert.equal(body.summary.sources, 1);
});

test('a bearer token is accepted instead of the secret path', async () => {
  const { server, base } = await start({ bearerToken: 'bearer-abc' });
  const ok = await get(`${base}/anything/status`, { authorization: 'Bearer bearer-abc' });
  const bad = await get(`${base}/anything/status`, { authorization: 'Bearer nope' });
  server.close();
  assert.equal(ok.status, 200);
  assert.equal(bad.status, 404);
});

test('a provider that fails still leaves the endpoint answering', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'subagent-srv-'));
  const config = {
    host: '127.0.0.1', port: 0, secretPath: SECRET, timeoutMs: 200, historyLimit: 20,
    allowCommandProviders: true, stateDir,
    providers: [
      { name: 'demo', type: 'demo' },
      { name: 'broken', type: 'command', options: { command: process.execPath, args: ['-e', 'process.exit(1)'] } },
    ],
  };
  const server = createApp(config, { logger: { error() {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const res = await get(`${base}/${SECRET}/status`);
  const body = await res.json();
  server.close();
  assert.equal(res.status, 200);
  assert.equal(body.summary.sources_failed, 1);
  assert.equal(body.summary.projects, 4);
});

test('commands run, are stored and can be fetched by id', async () => {
  const { server, base } = await start();
  const res = await post(`${base}/${SECRET}/commands`, { name: 'echo', args: { hello: 'world' } });
  const record = await res.json();
  assert.equal(res.status, 200);
  assert.equal(record.status, 'done');
  assert.deepEqual(record.result.echo, { hello: 'world' });

  const byId = await (await get(`${base}/${SECRET}/commands/${record.id}`)).json();
  assert.equal(byId.id, record.id);

  const list = await (await get(`${base}/${SECRET}/commands`)).json();
  assert.equal(list.commands.length, 1);
  server.close();
});

test('the status command returns the summary only', async () => {
  const { server, base } = await start();
  const record = await (await post(`${base}/${SECRET}/commands`, { name: 'status' })).json();
  server.close();
  assert.equal(record.result.summary.projects, 4);
  assert.equal(record.result.projects, undefined);
});

test('unknown commands, bad JSON and unknown paths are refused', async () => {
  const { server, base } = await start();
  const unknown = await post(`${base}/${SECRET}/commands`, { name: 'rm -rf' });
  assert.equal(unknown.status, 400);
  const badJson = await fetch(`${base}/${SECRET}/commands`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json',
  });
  assert.equal(badJson.status, 400);
  const missing = await get(`${base}/${SECRET}/nope`);
  assert.equal(missing.status, 404);
  const noRecord = await get(`${base}/${SECRET}/commands/does-not-exist`);
  assert.equal(noRecord.status, 404);
  server.close();
});

test('sources lists providers and the command registry', async () => {
  const { server, base } = await start();
  const body = await (await get(`${base}/${SECRET}/sources`)).json();
  server.close();
  assert.deepEqual(body.sources, [{ name: 'demo', type: 'demo' }]);
  assert.deepEqual(body.commands.map((c) => c.name).sort(), ['echo', 'ping', 'sources', 'status']);
});

test('metrics are exposed in Prometheus format', async () => {
  const { server, base } = await start();
  await get(`${base}/health`);
  const text = await (await get(`${base}/metrics`)).text();
  server.close();
  assert.match(text, /subagent_uptime_seconds/);
  assert.match(text, /subagent_http_requests_total\{method="GET",path="\/health"\} 1/);
});

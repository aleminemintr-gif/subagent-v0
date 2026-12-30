import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { demoProvider } from '../src/providers/demo.js';
import { fileProvider } from '../src/providers/file.js';
import { httpProvider } from '../src/providers/http.js';
import { githubProvider } from '../src/providers/github.js';
import { commandProvider } from '../src/providers/command.js';

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('demo provider needs nothing and returns the four sample projects', async () => {
  const projects = await demoProvider({}, { name: 'demo' }).collect({ timeoutMs: 1000 });
  assert.equal(projects.length, 4);
  assert.ok(projects.every((p) => p.source === 'demo'));
});

test('file provider reads a projects file and flags a stale one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subagent-'));
  const file = path.join(dir, 'projects.json');
  fs.writeFileSync(file, JSON.stringify({ projects: [{ name: 'api', status: 'ok' }] }));
  const fresh = await fileProvider({ path: file }, { name: 'files' }).collect({ timeoutMs: 1000 });
  assert.equal(fresh[0].status, 'ok');

  const stale = await fileProvider({ path: file, staleAfterSeconds: 0.001 }, { name: 'files' }).collect({ timeoutMs: 1000 });
  await new Promise((r) => setTimeout(r, 15));
  const stale2 = await fileProvider({ path: file, staleAfterSeconds: 0.01 }, { name: 'files' }).collect({ timeoutMs: 1000 });
  assert.equal(stale2[0].status, 'degraded');
  assert.match(stale2[0].detail, /stale/);
});

test('file provider reports a missing file as a provider error', async () => {
  await assert.rejects(
    fileProvider({ path: '/nonexistent/projects.json' }, { name: 'files' }).collect({ timeoutMs: 1000 }),
    /ENOENT/,
  );
});

test('http provider reads JSON and sends its bearer token', async () => {
  let seenAuth = null;
  const server = await listen((req, res) => {
    seenAuth = req.headers.authorization;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: { projects: [{ name: 'svc', state: 'running' }] } }));
  });
  const { port } = server.address();
  const provider = httpProvider(
    { url: `http://127.0.0.1:${port}/api`, bearer: 'secret-token', jsonPath: 'data.projects' },
    { name: 'coolify' },
  );
  const projects = await provider.collect({ timeoutMs: 2000 });
  server.close();
  assert.equal(seenAuth, 'Bearer secret-token');
  assert.equal(projects[0].name, 'svc');
  assert.equal(projects[0].status, 'ok');
});

test('http provider surfaces a non-2xx response as an error', async () => {
  const server = await listen((req, res) => { res.writeHead(503); res.end('nope'); });
  const { port } = server.address();
  const provider = httpProvider({ url: `http://127.0.0.1:${port}/` }, { name: 'x' });
  await assert.rejects(provider.collect({ timeoutMs: 2000 }), /503/);
  server.close();
});

test('github provider maps repositories to projects', async () => {
  const server = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify([
      { name: 'alpha', html_url: 'https://github.com/o/alpha', pushed_at: '2026-12-01T00:00:00Z', archived: false, private: false, stargazers_count: 2 },
      { name: 'beta', html_url: 'https://github.com/o/beta', archived: true, private: true },
    ]));
  });
  const { port } = server.address();
  const provider = githubProvider({ owner: 'o', apiBase: `http://127.0.0.1:${port}` }, { name: 'github' });
  const projects = await provider.collect({ timeoutMs: 2000 });
  server.close();
  assert.equal(projects.length, 2);
  assert.equal(projects[0].status, 'ok');
  assert.equal(projects[1].status, 'degraded');
  assert.equal(projects[0].meta.stars, 2);
});

test('command provider refuses to load unless it is explicitly allowed', () => {
  assert.throws(
    () => commandProvider({ command: 'true' }, { name: 'cmd', config: { allowCommandProviders: false } }),
    /disabled/,
  );
});

test('command provider parses JSON from a command', async () => {
  const provider = commandProvider(
    { command: process.execPath, args: ['-e', 'process.stdout.write(JSON.stringify([{name:"from-cmd",status:"ok"}]))'] },
    { name: 'cmd', config: { allowCommandProviders: true } },
  );
  const projects = await provider.collect({ timeoutMs: 5000 });
  assert.equal(projects[0].name, 'from-cmd');
});

test('command provider reports a failing command', async () => {
  const provider = commandProvider(
    { command: process.execPath, args: ['-e', 'process.exit(3)'] },
    { name: 'cmd', config: { allowCommandProviders: true } },
  );
  await assert.rejects(provider.collect({ timeoutMs: 5000 }), /command failed/);
});

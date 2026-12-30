import http from 'node:http';
import { collectAll, filterSources } from './aggregate.js';
import { isAuthorized } from './auth.js';
import { buildCommands } from './commands.js';
import { buildProviders } from './providers/index.js';
import { CommandStore } from './store.js';
import { Metrics } from './metrics.js';

const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, status, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  });
  res.end(payload);
}

function sendText(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const err = new Error('request body too large');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const err = new Error('request body must be valid JSON');
    err.statusCode = 400;
    throw err;
  }
}

/**
 * Build the HTTP server. Everything it needs is injected, so tests can run it
 * against fake providers and a temporary state directory.
 */
export function createServer({ config, providers, store, logger = console, metrics = new Metrics() }) {
  const commands = buildCommands({
    providers,
    collect: (names) => collectAll(providers, { timeoutMs: config.timeoutMs }).then((r) => filterSources(r, names)),
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const segments = url.pathname.split('/').filter(Boolean);
    metrics.inc('subagent_http_requests_total', { method: req.method, path: `/${segments[0] || ''}` });

    try {
      if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/healthz')) {
        return sendJson(res, 200, {
          status: 'ok',
          version: config.version || '1.0.0',
          uptime_s: Number(((Date.now() - metrics.startedAt) / 1000).toFixed(1)),
          sources: providers.length,
        });
      }

      if (req.method === 'GET' && url.pathname === '/metrics') {
        return sendText(res, 200, metrics.render(), 'text/plain; version=0.0.4; charset=utf-8');
      }

      const secret = segments[0];
      if (!isAuthorized(req, config, secret)) {
        return sendJson(res, 404, { error: 'not_found' });
      }

      const rest = segments.slice(1);

      if (rest.length === 0 && req.method === 'GET') {
        return sendJson(res, 200, {
          service: 'subagent-v0',
          endpoints: ['status', 'sources', 'commands'],
          sources: providers.map((p) => p.name),
        });
      }

      if (rest[0] === 'status' && req.method === 'GET') {
        const names = (url.searchParams.get('sources') || '').split(',').map((s) => s.trim()).filter(Boolean);
        const report = await collectAll(providers, { timeoutMs: config.timeoutMs });
        metrics.set('subagent_last_collect_duration_ms', {}, report.duration_ms);
        metrics.set('subagent_last_projects', {}, report.projects.length);
        return sendJson(res, 200, filterSources(report, names));
      }

      if (rest[0] === 'sources' && req.method === 'GET') {
        return sendJson(res, 200, {
          sources: providers.map((p) => ({ name: p.name, type: p.type })),
          commands: [...commands.entries()].map(([name, c]) => ({ name, description: c.description })),
        });
      }

      if (rest[0] === 'commands' && rest.length === 1 && req.method === 'GET') {
        const limit = Math.min(Number(url.searchParams.get('limit') || 50) || 50, config.historyLimit || 200);
        return sendJson(res, 200, { commands: store.list(limit) });
      }

      if (rest[0] === 'commands' && rest.length === 1 && req.method === 'POST') {
        const body = await readJsonBody(req);
        const name = body.name;
        const command = commands.get(name);
        if (!command) {
          return sendJson(res, 400, { error: 'unknown_command', known: [...commands.keys()] });
        }
        const record = store.add({ name, args: body.args || {}, requested_by: body.requested_by || null });
        metrics.inc('subagent_commands_total', { name });
        try {
          const result = await command.run(body.args || {});
          return sendJson(res, 200, store.finish(record.id, { result }));
        } catch (err) {
          return sendJson(res, 500, store.finish(record.id, { error: err.message }));
        }
      }

      if (rest[0] === 'commands' && rest.length === 2 && req.method === 'GET') {
        const record = store.get(rest[1]);
        if (!record) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, record);
      }

      return sendJson(res, 404, { error: 'not_found' });
    } catch (err) {
      const status = err.statusCode || 500;
      logger.error?.(`request failed: ${err.message}`);
      return sendJson(res, status, { error: status === 500 ? 'internal_error' : err.message });
    }
  });

  return server;
}

/** Convenience: server built straight from a config object. */
export function createApp(config, { logger = console } = {}) {
  const providers = buildProviders(config);
  const store = new CommandStore({ dir: config.stateDir, limit: config.historyLimit });
  const server = createServer({ config, providers, store, logger });
  server.providers = providers;
  server.store = store;
  return server;
}

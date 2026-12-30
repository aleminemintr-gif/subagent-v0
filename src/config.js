import fs from 'node:fs';
import path from 'node:path';

export const DEFAULTS = {
  host: '0.0.0.0',
  port: 8787,
  timeoutMs: 4000,
  historyLimit: 200,
  allowCommandProviders: false,
  providers: [],
};

export const DEMO_CONFIG = {
  host: '127.0.0.1',
  port: 8787,
  secretPath: 'demo-secret-path-change-me',
  providers: [{ name: 'demo', type: 'demo', options: {} }],
};

function fail(msg) {
  throw new Error(`config: ${msg}`);
}

/**
 * Load configuration from a JSON file and/or environment variables.
 * Environment wins over the file, so a container can override a mounted config.
 */
export function loadConfig({ configPath, env = process.env } = {}) {
  let raw = {};
  const file = configPath || env.SUBAGENT_CONFIG;
  if (file) {
    const resolved = path.resolve(file);
    if (!fs.existsSync(resolved)) fail(`config file not found: ${resolved}`);
    try {
      raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    } catch (err) {
      fail(`cannot parse ${resolved}: ${err.message}`);
    }
  }

  const cfg = { ...DEFAULTS, ...raw };

  if (env.PORT) cfg.port = Number(env.PORT);
  if (env.HOST) cfg.host = env.HOST;
  if (env.SECRET_PATH) cfg.secretPath = env.SECRET_PATH;
  if (env.BEARER_TOKEN) cfg.bearerToken = env.BEARER_TOKEN;
  if (env.SUBAGENT_TIMEOUT_MS) cfg.timeoutMs = Number(env.SUBAGENT_TIMEOUT_MS);
  if (env.SUBAGENT_HISTORY_LIMIT) cfg.historyLimit = Number(env.SUBAGENT_HISTORY_LIMIT);
  if (env.SUBAGENT_STATE_DIR) cfg.stateDir = env.SUBAGENT_STATE_DIR;
  if (env.SUBAGENT_ALLOW_COMMAND_PROVIDERS === 'true') cfg.allowCommandProviders = true;

  if (!Number.isInteger(cfg.port) || cfg.port < 0 || cfg.port > 65535) fail('port must be an integer 0-65535');
  if (!Number.isFinite(cfg.timeoutMs) || cfg.timeoutMs <= 0) fail('timeoutMs must be a positive number');

  if (!cfg.secretPath) fail('secretPath is required (config file or SECRET_PATH)');
  if (!/^[A-Za-z0-9_-]{16,}$/.test(cfg.secretPath)) {
    fail('secretPath must be at least 16 characters of A-Z a-z 0-9 _ -');
  }

  if (!Array.isArray(cfg.providers) || cfg.providers.length === 0) fail('providers must be a non-empty array');
  const seen = new Set();
  for (const p of cfg.providers) {
    if (!p || typeof p !== 'object') fail('every provider must be an object');
    if (!p.type) fail('every provider needs a type');
    if (!p.name) fail(`provider of type ${p.type} needs a name`);
    if (seen.has(p.name)) fail(`duplicate provider name: ${p.name}`);
    seen.add(p.name);
  }

  cfg.stateDir = cfg.stateDir || path.join(process.cwd(), 'state');
  return cfg;
}

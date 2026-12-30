import { toProject, asRecordList, pickPath } from './normalize.js';

/**
 * Pulls project records from any HTTP endpoint that returns JSON.
 * This is how a Coolify, InstaBox or uptime API is attached without this
 * repository knowing anything about that vendor.
 */
export function httpProvider(options = {}, { name = 'http' } = {}) {
  const url = options.url;
  if (!url) throw new Error(`provider "${name}": http provider needs options.url`);
  const headers = { accept: 'application/json', ...(options.headers || {}) };
  if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
  const jsonPath = options.jsonPath || null;
  const method = (options.method || 'GET').toUpperCase();

  return {
    name,
    type: 'http',
    async collect({ timeoutMs }) {
      const res = await fetch(url, { method, headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`${method} ${url} returned ${res.status}`);
      const body = await res.json();
      const list = jsonPath ? pickPath(body, jsonPath) : asRecordList(body);
      if (!Array.isArray(list)) throw new Error(`provider "${name}": response has no project array`);
      return list.map((record) =>
        toProject(record, {
          source: name,
          nameKey: options.nameKey || 'name',
          statusKey: options.statusKey || 'status',
        }),
      );
    },
  };
}

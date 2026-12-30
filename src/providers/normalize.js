export const STATUSES = ['ok', 'degraded', 'down', 'unknown'];

const MAP = new Map([
  ['ok', 'ok'], ['up', 'ok'], ['healthy', 'ok'], ['running', 'ok'], ['live', 'ok'],
  ['pass', 'ok'], ['passed', 'ok'], ['success', 'ok'], ['online', 'ok'], ['active', 'ok'],
  ['degraded', 'degraded'], ['warning', 'degraded'], ['warn', 'degraded'],
  ['partial', 'degraded'], ['starting', 'degraded'], ['paused', 'degraded'],
  ['down', 'down'], ['offline', 'down'], ['failed', 'down'], ['fail', 'down'],
  ['error', 'down'], ['stopped', 'down'], ['exited', 'down'], ['critical', 'down'],
  ['unknown', 'unknown'], ['', 'unknown'],
]);

/** Map any upstream status word onto ok | degraded | down | unknown. */
export function normalizeStatus(value) {
  if (value === undefined || value === null) return 'unknown';
  const key = String(value).trim().toLowerCase();
  return MAP.get(key) || 'unknown';
}

/**
 * Coerce one upstream record into the project shape the API promises.
 * Unknown fields are kept under meta so a source can carry its own detail
 * without breaking the contract.
 */
export function toProject(record, { source, nameKey = 'name', statusKey = 'status' } = {}) {
  const r = record && typeof record === 'object' ? record : { name: String(record) };
  const name = r[nameKey] ?? r.title ?? r.slug ?? r.id ?? 'unnamed';
  const status = normalizeStatus(r[statusKey] ?? r.state ?? r.health ?? r.result);
  const rest = { ...r };
  for (const key of [nameKey, statusKey, 'state', 'health', 'result', 'title', 'slug', 'id', 'url', 'html_url', 'link', 'updated_at', 'pushed_at', 'updatedAt', 'detail', 'message']) {
    delete rest[key];
  }
  return {
    source,
    name: String(name),
    status,
    url: r.url ?? r.html_url ?? r.link ?? null,
    updated_at: r.updated_at ?? r.pushed_at ?? r.updatedAt ?? null,
    detail: r.detail ?? r.message ?? null,
    meta: rest,
  };
}

/** Pick a nested value by dotted path, e.g. "data.projects". */
export function pickPath(value, dotted) {
  if (!dotted) return value;
  return dotted.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), value);
}

/** Accepts an array, {projects: []}, {items: []}, or {data: {projects: []}}. */
export function asRecordList(body) {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];
  for (const key of ['projects', 'items', 'services', 'repos', 'data']) {
    const v = body[key];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      for (const inner of ['projects', 'items', 'services', 'repos']) {
        if (Array.isArray(v[inner])) return v[inner];
      }
    }
  }
  return [];
}

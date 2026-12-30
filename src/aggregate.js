import { STATUSES } from './providers/normalize.js';

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Collect every provider in parallel. A provider that fails or hangs never fails
 * the response: it is reported as a failed source and the others still answer.
 */
export async function collectAll(providers, { timeoutMs = 4000, now = () => new Date() } = {}) {
  const started = Date.now();
  const results = await Promise.all(
    providers.map(async (provider) => {
      const t0 = Date.now();
      try {
        const projects = await withTimeout(
          Promise.resolve().then(() => provider.collect({ timeoutMs })),
          timeoutMs,
          `provider "${provider.name}"`,
        );
        return {
          source: { name: provider.name, type: provider.type, status: 'ok', latency_ms: Date.now() - t0, count: projects.length },
          projects,
        };
      } catch (err) {
        return {
          source: {
            name: provider.name,
            type: provider.type,
            status: 'error',
            latency_ms: Date.now() - t0,
            count: 0,
            error: err && err.message ? err.message : String(err),
          },
          projects: [],
        };
      }
    }),
  );

  const projects = results.flatMap((r) => r.projects);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const p of projects) byStatus[p.status] = (byStatus[p.status] || 0) + 1;

  return {
    generated_at: now().toISOString(),
    duration_ms: Date.now() - started,
    summary: {
      sources: results.length,
      sources_failed: results.filter((r) => r.source.status === 'error').length,
      projects: projects.length,
      by_status: byStatus,
    },
    sources: results.map((r) => r.source),
    projects: projects.sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name)),
  };
}

/** Filter a collected report to the named sources, keeping the summary consistent. */
export function filterSources(report, names) {
  if (!names || names.length === 0) return report;
  const wanted = new Set(names);
  const projects = report.projects.filter((p) => wanted.has(p.source));
  const sources = report.sources.filter((s) => wanted.has(s.name));
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const p of projects) byStatus[p.status] += 1;
  return {
    ...report,
    summary: {
      ...report.summary,
      sources: sources.length,
      sources_failed: sources.filter((s) => s.status === 'error').length,
      projects: projects.length,
      by_status: byStatus,
    },
    sources,
    projects,
  };
}

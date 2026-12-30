import { toProject } from './normalize.js';

const SAMPLE = [
  { name: 'gateway', status: 'ok', url: 'https://example.test/gateway', updated_at: '2026-12-30T09:00:00Z' },
  { name: 'worker', status: 'degraded', detail: 'queue depth above threshold' },
  { name: 'scheduler', status: 'ok' },
  { name: 'legacy-importer', status: 'down', detail: 'last run failed' },
];

/**
 * A provider with no outside dependency at all: it exists so the service can be
 * started, exercised and demonstrated on a machine with no other systems.
 */
export function demoProvider(options = {}, { name = 'demo' } = {}) {
  const projects = Array.isArray(options.projects) && options.projects.length ? options.projects : SAMPLE;
  return {
    name,
    type: 'demo',
    async collect() {
      return projects.map((p) => toProject(p, { source: name }));
    },
  };
}

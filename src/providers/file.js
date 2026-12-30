import fs from 'node:fs/promises';
import { toProject, asRecordList, pickPath } from './normalize.js';

/**
 * Reads project records from a JSON file on disk. Useful when another job writes
 * a status file and this service only has to expose it.
 */
export function fileProvider(options = {}, { name = 'file' } = {}) {
  const file = options.path;
  if (!file) throw new Error(`provider "${name}": file provider needs options.path`);
  const jsonPath = options.jsonPath || null;
  const staleAfterSeconds = Number(options.staleAfterSeconds || 0);

  return {
    name,
    type: 'file',
    async collect() {
      const text = await fs.readFile(file, 'utf8');
      const body = JSON.parse(text);
      const list = jsonPath ? pickPath(body, jsonPath) : asRecordList(body);
      if (!Array.isArray(list)) throw new Error(`provider "${name}": ${jsonPath} is not an array`);

      let stale = false;
      if (staleAfterSeconds > 0) {
        const stat = await fs.stat(file);
        stale = Date.now() - stat.mtimeMs > staleAfterSeconds * 1000;
      }

      return list.map((record) => {
        const project = toProject(record, { source: name, nameKey: options.nameKey || 'name', statusKey: options.statusKey || 'status' });
        if (stale) {
          project.status = project.status === 'ok' ? 'degraded' : project.status;
          project.detail = project.detail ? `${project.detail} (source file is stale)` : 'source file is stale';
        }
        return project;
      });
    },
  };
}

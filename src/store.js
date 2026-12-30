import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * A tiny JSON-file store for the command queue. No database to install, no
 * native module, and the file is written atomically so a crash cannot leave a
 * half-written record behind.
 */
export class CommandStore {
  constructor({ dir, limit = 200 } = {}) {
    this.dir = dir || path.join(process.cwd(), 'state');
    this.file = path.join(this.dir, 'commands.json');
    this.limit = limit;
    this.records = this.#load();
  }

  #load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  #flush() {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.records, null, 2));
    fs.renameSync(tmp, this.file);
  }

  add({ name, args = {}, requested_by = null }) {
    const record = {
      id: crypto.randomUUID(),
      name,
      args,
      requested_by,
      status: 'pending',
      created_at: new Date().toISOString(),
      finished_at: null,
      result: null,
      error: null,
    };
    this.records.push(record);
    if (this.records.length > this.limit) this.records = this.records.slice(-this.limit);
    this.#flush();
    return record;
  }

  finish(id, { result = null, error = null }) {
    const record = this.records.find((r) => r.id === id);
    if (!record) return null;
    record.status = error ? 'failed' : 'done';
    record.result = result;
    record.error = error;
    record.finished_at = new Date().toISOString();
    this.#flush();
    return record;
  }

  get(id) {
    return this.records.find((r) => r.id === id) || null;
  }

  list(limit = 50) {
    return this.records.slice(-limit).reverse();
  }
}

export async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
}

import { execFile } from 'node:child_process';
import { toProject, asRecordList } from './normalize.js';

/**
 * Runs a local command that prints a JSON project list on stdout.
 * Off by default: it executes a program, so it needs allowCommandProviders.
 */
export function commandProvider(options = {}, { name = 'command', config } = {}) {
  if (!config?.allowCommandProviders) {
    throw new Error(
      `provider "${name}": command providers are disabled; set allowCommandProviders=true (or SUBAGENT_ALLOW_COMMAND_PROVIDERS=true) to enable`,
    );
  }
  const command = options.command;
  if (!command) throw new Error(`provider "${name}": command provider needs options.command`);
  const args = Array.isArray(options.args) ? options.args : [];

  return {
    name,
    type: 'command',
    async collect({ timeoutMs }) {
      const stdout = await new Promise((resolve, reject) => {
        execFile(command, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, out, errOut) => {
          if (err) return reject(new Error(`command failed: ${err.message}${errOut ? `: ${String(errOut).trim().slice(0, 200)}` : ''}`));
          resolve(out);
        });
      });
      const body = JSON.parse(stdout);
      return asRecordList(body).map((record) => toProject(record, { source: name }));
    },
  };
}

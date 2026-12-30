/**
 * The command registry. Commands are a fixed set of in-process functions, never
 * a shell: a request can only ask for something on this list.
 */
export function buildCommands({ collect, providers }) {
  const registry = new Map();

  registry.set('ping', {
    description: 'Liveness check that does not touch any provider.',
    async run() {
      return { pong: true, at: new Date().toISOString() };
    },
  });

  registry.set('sources', {
    description: 'List the configured sources.',
    async run() {
      return providers.map((p) => ({ name: p.name, type: p.type }));
    },
  });

  registry.set('status', {
    description: 'Run one full collection and return the summary only.',
    async run(args) {
      const report = await collect(args && args.sources ? args.sources : null);
      return { generated_at: report.generated_at, summary: report.summary };
    },
  });

  registry.set('echo', {
    description: 'Return the arguments it was given. Useful for testing the queue.',
    async run(args) {
      return { echo: args || {} };
    },
  });

  return registry;
}

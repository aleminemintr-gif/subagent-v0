import { demoProvider } from './demo.js';
import { fileProvider } from './file.js';
import { httpProvider } from './http.js';
import { githubProvider } from './github.js';
import { commandProvider } from './command.js';

const FACTORIES = new Map([
  ['demo', demoProvider],
  ['file', fileProvider],
  ['http', httpProvider],
  ['github', githubProvider],
  ['command', commandProvider],
]);

export function knownTypes() {
  return [...FACTORIES.keys()];
}

/** Build provider instances from config; unknown types are rejected at boot, not at request time. */
export function buildProviders(config) {
  return config.providers.map((spec) => {
    const factory = FACTORIES.get(spec.type);
    if (!factory) {
      throw new Error(`unknown provider type "${spec.type}" (known: ${knownTypes().join(', ')})`);
    }
    return factory({ ...spec.options }, { name: spec.name, config });
  });
}

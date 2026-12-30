#!/usr/bin/env node
import { loadConfig, DEMO_CONFIG } from '../src/config.js';
import { createApp } from '../src/server.js';
import { newSecret } from '../src/auth.js';

function parseArgs(argv) {
  const out = { configPath: null, demo: false, port: null, host: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--config') out.configPath = argv[++i];
    else if (arg === '--demo') out.demo = true;
    else if (arg === '--port') out.port = Number(argv[++i]);
    else if (arg === '--host') out.host = argv[++i];
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return out;
}

const HELP = `subagent-v0 - project status endpoint

Usage:
  subagent-v0 --config ./config.json
  subagent-v0 --demo                 # demo provider, secret printed once, localhost only
  SECRET_PATH=... subagent-v0        # configuration from the environment

Options:
  --config PATH   JSON config file (default: $SUBAGENT_CONFIG)
  --demo          Start with the built-in demo provider and a generated secret path
  --port N        Override the configured port
  --host HOST     Override the configured host
  -h, --help      Show this help
`;

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  process.stdout.write(HELP);
  process.exit(0);
}

let config;
if (args.demo) {
  config = { ...DEMO_CONFIG, secretPath: newSecret(20), stateDir: `${process.cwd()}/state` };
} else {
  config = loadConfig({ configPath: args.configPath });
}
if (args.port !== null) config.port = args.port;
if (args.host) config.host = args.host;

const server = createApp(config);
server.listen(config.port, config.host, () => {
  const { port } = server.address();
  console.log(`subagent-v0 listening on http://${config.host}:${port}`);
  console.log(`health:  http://${config.host}:${port}/health`);
  console.log(`status:  http://${config.host}:${port}/${config.secretPath}/status`);
  if (args.demo) console.log('demo secret path (printed once): ' + config.secretPath);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`${signal} received, closing`);
    server.close(() => process.exit(0));
  });
}

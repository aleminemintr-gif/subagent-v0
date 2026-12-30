# subagent-v0

A small, self-contained service that answers one question over HTTP: **what is the state of my projects right now?**

It collects project health from sources you configure (a JSON file, an HTTP API, a GitHub account, a local command, or the built-in demo data), merges them into one report, and serves that report behind a secret URL path. It also keeps a small, auditable command queue so the same endpoint can be asked to do a few fixed things and show what happened.

This is the standalone rebuild of the "sub-agent v0" service that ran on a hosted machine in December 2026. The original was wired to one particular hosting provider and died with the machine it lived on. This version has no hosting provider in it at all: it runs on any machine with Node.js 18.17 or newer, and its tests need nothing but Node.

```
                     +-------------------+        +----------------------+
   GET /<secret>/    |                   |  --->  | provider: file       |
   status      --->  |  collect (parallel|  --->  | provider: http       |
                     |  + per-source     |  --->  | provider: github     |
                     |    timeout)       |  --->  | provider: command    |
                     +-------------------+        | provider: demo       |
                              |                   +----------------------+
                              v
                     one report: summary + sources + projects
```

## Quick start

Nothing to install. There are no dependencies.

```bash
git clone <this repo> && cd subagent-v0
npm start -- --demo
```

That starts the service on `127.0.0.1:8787` with the demo provider and prints a random secret path once. Then:

```bash
curl -s localhost:8787/health
curl -s localhost:8787/<printed-secret>/status | jq
```

To run it against real sources, copy the example config, edit it, and start it with that file:

```bash
cp config.example.json config.json
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"   # a secret path
$EDITOR config.json
npm start -- --config config.json
```

## What it returns

`GET /<secret>/status` returns one document:

```json
{
  "generated_at": "2026-12-30T14:31:05.412Z",
  "duration_ms": 84,
  "summary": {
    "sources": 3,
    "sources_failed": 0,
    "projects": 27,
    "by_status": { "ok": 24, "degraded": 2, "down": 1, "unknown": 0 }
  },
  "sources": [
    { "name": "files", "type": "file", "status": "ok", "latency_ms": 1, "count": 4 }
  ],
  "projects": [
    {
      "source": "files",
      "name": "api",
      "status": "ok",
      "url": "https://example.test/api",
      "updated_at": "2026-12-30T09:00:00Z",
      "detail": null,
      "meta": {}
    }
  ]
}
```

Every project has the same six fields whatever its source. `status` is always one of `ok`, `degraded`, `down`, `unknown`, so a dashboard never has to learn a vendor's vocabulary. Anything extra a source knows is kept in `meta`.

## Sources

| type | what it reads | options |
|---|---|---|
| `demo` | built-in sample data, no outside system | `projects` (optional array) |
| `file` | a JSON file on disk | `path` (required), `jsonPath`, `staleAfterSeconds`, `nameKey`, `statusKey` |
| `http` | any JSON endpoint | `url` (required), `bearer`, `headers`, `jsonPath`, `method`, `nameKey`, `statusKey` |
| `github` | an account's repositories | `owner` (required), `token`, `limit`, `apiBase` |
| `command` | a program that prints JSON | `command` (required), `args` |

A source is expected to return either an array of records or an object containing one under `projects`, `items`, `services`, `repos` or `data`. Records need a name (or `title`, `id`, `slug`) and a status (or `state`, `health`, `result`). `jsonPath` points at the array when it lives somewhere else, for example `data.projects`.

```json
{
  "secretPath": "REPLACE-WITH-32-HEX-CHARS",
  "port": 8787,
  "timeoutMs": 4000,
  "providers": [
    { "name": "demo", "type": "demo" },
    { "name": "local", "type": "file", "options": { "path": "./projects.json", "staleAfterSeconds": 900 } },
    { "name": "uptime", "type": "http", "options": { "url": "https://status.example.test/api/summary", "bearer": "…", "jsonPath": "data.services" } },
    { "name": "github", "type": "github", "options": { "owner": "aleminemintr-gif" } }
  ]
}
```

`command` sources execute a program, so they are refused at boot unless `allowCommandProviders` is `true` (or `SUBAGENT_ALLOW_COMMAND_PROVIDERS=true`).

## HTTP API

| method | path | auth | purpose |
|---|---|---|---|
| GET | `/health` | none | liveness, source count, uptime |
| GET | `/metrics` | none | Prometheus counters and the last collection size |
| GET | `/<secret>` | secret | service name, endpoints, source names |
| GET | `/<secret>/status` | secret | the full report; `?sources=a,b` narrows it |
| GET | `/<secret>/sources` | secret | configured sources and the command registry |
| GET | `/<secret>/commands?limit=50` | secret | command history, newest first |
| POST | `/<secret>/commands` | secret | run a command: `{"name": "status", "args": {}}` |
| GET | `/<secret>/commands/<id>` | secret | one command record |

Auth is either the secret path segment or `Authorization: Bearer <bearerToken>`, compared in constant time. A wrong path returns `404`, so the endpoint does not confirm it exists to someone guessing. Set a 32-character random secret: the path is a credential.

Commands are a fixed in-process list (`ping`, `sources`, `status`, `echo`), never a shell. Each run is written to `state/commands.json` and can be read back by id, so "did it run, and what did it say" is a question with an answer.

## Configuration

| key | default | meaning |
|---|---|---|
| `secretPath` | required | secret URL segment, at least 16 chars of `A-Za-z0-9_-` |
| `bearerToken` | none | optional second way in |
| `host` / `port` | `0.0.0.0` / `8787` | listen address |
| `timeoutMs` | `4000` | per-source timeout; a slow source cannot hang the report |
| `historyLimit` | `200` | command records kept |
| `allowCommandProviders` | `false` | allow `command` sources |
| `stateDir` | `./state` | where the command history lives |

Environment variables `PORT`, `HOST`, `SECRET_PATH`, `BEARER_TOKEN`, `SUBAGENT_TIMEOUT_MS`, `SUBAGENT_HISTORY_LIMIT`, `SUBAGENT_STATE_DIR` and `SUBAGENT_ALLOW_COMMAND_PROVIDERS` override the file.

## Run it in a container

```bash
docker build -t subagent-v0 .
docker run --rm -p 8787:8787 -e SECRET_PATH=$(openssl rand -hex 24) -v "$PWD/state:/app/state" subagent-v0
```

Or `docker compose up -d` with the bundled compose file. There is no database and no writable image layer: the only state is one JSON file in `state/`.

## Run it as a service

`systemd/subagent-v0.service` is a working unit. Copy the repository to `/opt/subagent-v0`, put the config at `/etc/subagent-v0/config.json` (mode 0600), then:

```bash
sudo useradd --system --home /opt/subagent-v0 subagent
sudo chown -R subagent /opt/subagent-v0
sudo systemctl enable --now subagent-v0
```

## Tests

```bash
npm test
```

38 tests, no network, no fixtures to download. They cover status normalisation, config validation, every provider (including a local fake HTTP API and a fake GitHub API), per-source timeout and failure isolation, constant-time auth, the command store, and the HTTP surface end to end on an ephemeral port.

## Limits, honestly

- Statuses are only as good as the sources. A source that lies is reported as it lies; this service does not second-guess it.
- The report is computed per request. There is no cache and no history, so you cannot ask what the state was an hour ago. Command records are the only history kept.
- One process, one file store. It is built for a handful of sources and a few requests per second, not for a fleet.
- `http` and `github` sources fetch whatever URL you configure. Treat the config file as trusted input.

## License

MIT. See [LICENSE](LICENSE).

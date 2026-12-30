# Architecture

## The shape

One Node process, no dependencies, four moving parts:

```
config.js      validate configuration once, at boot
providers/     one adapter per kind of source, each returning projects
aggregate.js   run providers in parallel with per-source timeouts, merge
server.js      HTTP surface, auth, command queue
```

`store.js` is the only thing that writes to disk. Everything else is pure or per-request.

## Why a provider interface instead of vendor integrations

The original service hard-coded three vendors and died when its host did. A provider is an object with `name`, `type` and `async collect({timeoutMs})`. Adding a source means adding one file and one line in `providers/index.js`; nothing else in the service changes. Vendors that speak HTTP need no code at all: the `http` provider plus a `jsonPath` covers most status APIs.

## Failure model

Every provider runs inside `withTimeout`, and every provider call is caught. A provider that throws, returns nonsense, or never settles produces a `sources[]` entry with `status: "error"` and an error message. The endpoint still answers `200` with everything else. This is deliberate: a status endpoint that fails because one of its sources is down is worse than useless.

Timeouts are per provider, not per request, so five slow sources cost one `timeoutMs` in wall time, not five.

## Status vocabulary

`ok | degraded | down | unknown`. `normalizeStatus` maps the words vendors actually use (`running`, `healthy`, `stopped`, `warning`, …) onto these four, and anything unrecognised becomes `unknown` rather than a guess. Consumers only ever see four values.

## Auth

The secret path is the credential. It is compared in constant time; a mismatch is a `404` so probing cannot confirm the endpoint. The bearer token is a second, optional way in for clients that cannot put a secret in a URL path.

## Command queue

Commands are a fixed registry of in-process functions. There is no shell and no way for a request to name a program. Every run is appended to `state/commands.json` (written to a temp file, then renamed, so a crash cannot leave a partial record), capped at `historyLimit`. The queue exists so the endpoint can be asked to do something and show that it did it, without a second service.

## Deliberate omissions

- No cache: a stale status is worse than a slow one.
- No database: one JSON file, atomic writes, capped history.
- No auth provider: one secret and an optional bearer token. This is a private endpoint, not a multi-tenant product.
- No metrics library: 40 lines of Prometheus text beats a dependency tree.

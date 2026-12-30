# API reference

Base URL: `http://<host>:<port>`. All responses are JSON unless stated otherwise. Errors are `{"error": "<code>"}`.

## Authentication

Two credentials are accepted on every path except `/health` and `/metrics`:

1. the secret path segment: `GET /<secretPath>/status`
2. a bearer token: `GET /anything/status` with `Authorization: Bearer <bearerToken>`

Both are compared with a constant-time comparison. A request that presents neither, or the wrong value, gets `404 {"error":"not_found"}`.

## GET /health

No auth. Always cheap; it never contacts a source.

```json
{ "status": "ok", "version": "1.0.0", "uptime_s": 12.4, "sources": 3 }
```

## GET /metrics

No auth. Prometheus text format:

```
subagent_uptime_seconds 12.4
subagent_last_collect_duration_ms 84
subagent_last_projects 27
subagent_http_requests_total{method="GET",path="/health"} 3
subagent_commands_total{name="status"} 1
```

## GET /<secret>/status

Collects every source in parallel, each under `timeoutMs`, and returns:

| field | type | meaning |
|---|---|---|
| `generated_at` | ISO string | when the report was produced |
| `duration_ms` | number | wall time of the collection |
| `summary.sources` | number | sources configured |
| `summary.sources_failed` | number | sources that errored or timed out |
| `summary.projects` | number | projects collected |
| `summary.by_status` | object | counts for `ok`, `degraded`, `down`, `unknown` |
| `sources[]` | array | `{name, type, status, latency_ms, count, error?}` |
| `projects[]` | array | `{source, name, status, url, updated_at, detail, meta}` |

Query `?sources=a,b` restricts projects, sources and the summary to those sources. Unknown names simply match nothing.

A source that throws or exceeds the timeout appears in `sources` with `status: "error"` and an `error` message; the request still returns `200` with the projects the other sources produced.

## GET /<secret>/sources

```json
{
  "sources": [{ "name": "demo", "type": "demo" }],
  "commands": [{ "name": "ping", "description": "…" }]
}
```

## POST /<secret>/commands

Body: `{"name": "status", "args": {"sources": ["demo"]}, "requested_by": "optional-label"}`.

Returns the finished record (`200`) or the failed one (`500`). Unknown command names return `400` with the list of known names. Invalid JSON returns `400`; bodies over 64 KB return `413`.

Built-in commands:

| name | args | result |
|---|---|---|
| `ping` | none | `{pong: true, at}` |
| `sources` | none | the configured sources |
| `status` | `{sources?: string[]}` | the summary of one full collection |
| `echo` | anything | `{echo: args}` |

## GET /<secret>/commands?limit=N

Newest first. `limit` is capped at `historyLimit` (default 200).

```json
{ "commands": [ { "id": "…", "name": "status", "status": "done", "created_at": "…", "finished_at": "…", "result": {…}, "error": null } ] }
```

## GET /<secret>/commands/<id>

One record, or `404`.

## Status codes

| code | when |
|---|---|
| 200 | success |
| 400 | unknown command, body is not JSON |
| 404 | wrong secret, unknown path, unknown command id |
| 413 | body over 64 KB |
| 500 | the command itself failed (the record is stored with the error) |

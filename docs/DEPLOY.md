# Deploying

## Docker

```bash
docker build -t subagent-v0 .
docker run -d --name subagent-v0 -p 127.0.0.1:8787:8787 \
  -e SECRET_PATH=$(openssl rand -hex 24) \
  -e SUBAGENT_CONFIG=/config/config.json \
  -v "$PWD/config.json:/config/config.json:ro" \
  -v "$PWD/state:/app/state" \
  subagent-v0
```

Bind to `127.0.0.1` and put a TLS reverse proxy in front of it if it leaves the machine. The secret path is the only thing protecting the data.

## docker compose

```bash
SECRET_PATH=$(openssl rand -hex 24) docker compose up -d
```

## systemd

```bash
sudo cp systemd/subagent-v0.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now subagent-v0
journalctl -u subagent-v0 -f
```

The unit runs as a dedicated user, reads `/etc/subagent-v0/config.json`, and restarts on failure.

## Health check

Point your monitor at `GET /health`. It touches no source, so it tells you the process is alive, not that your projects are. For the latter, scrape `/metrics` (`subagent_last_projects`) or poll `/<secret>/status` and alert on `summary.by_status.down > 0`.

## Rotating the secret

Change `secretPath` (or `SECRET_PATH`) and restart. Old links stop working immediately; there is nothing else to revoke.

/** Minimal Prometheus text exposition, no client library. */
export class Metrics {
  constructor() {
    this.startedAt = Date.now();
    this.counters = new Map();
    this.gauges = new Map();
  }

  inc(name, labels = {}, by = 1) {
    const key = `${name}${renderLabels(labels)}`;
    this.counters.set(key, (this.counters.get(key) || 0) + by);
  }

  set(name, labels = {}, value) {
    this.gauges.set(`${name}${renderLabels(labels)}`, value);
  }

  render() {
    const lines = [];
    lines.push('# HELP subagent_uptime_seconds Seconds since the process started.');
    lines.push('# TYPE subagent_uptime_seconds gauge');
    lines.push(`subagent_uptime_seconds ${((Date.now() - this.startedAt) / 1000).toFixed(1)}`);
    for (const [key, value] of this.gauges) lines.push(`${key} ${value}`);
    for (const [key, value] of this.counters) lines.push(`${key} ${value}`);
    return `${lines.join('\n')}\n`;
  }
}

function renderLabels(labels) {
  const entries = Object.entries(labels);
  if (entries.length === 0) return '';
  const body = entries.map(([k, v]) => `${k}="${String(v).replace(/"/g, '\\"')}"`).join(',');
  return `{${body}}`;
}

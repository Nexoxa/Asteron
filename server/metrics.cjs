'use strict';

// A small, dependency-free Prometheus exposition for one deployment host
// process. Metrics live in memory and reset when the process restarts; a
// metrics database or scraper keeps the history.
const { monitorEventLoopDelay } = require('node:perf_hooks');

const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];
const METRICS_CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

function escapeLabel(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}

function metric(name, labels, value) {
  const suffix = labels && labels.length
    ? `{${labels.map(([key, label]) => `${key}="${escapeLabel(label)}"`).join(',')}}`
    : '';
  return `${name}${suffix} ${value}`;
}

function number(value, digits = 6) {
  return Number.isFinite(value) ? value.toFixed(digits) : '0.000000';
}

function createMetrics(options = {}) {
  const startedAt = options.startedAt ?? Date.now();
  const version = options.version ?? '0.0.0';
  const environment = options.environment ?? 'local';
  const isReady = typeof options.isReady === 'function' ? options.isReady : () => true;
  const requests = new Map();
  const buckets = new Array(DURATION_BUCKETS.length).fill(0);
  let durationSum = 0;
  let durationCount = 0;
  let responseBytes = 0;
  let inFlight = 0;
  let closed = false;

  const lag = monitorEventLoopDelay({ resolution: 10 });
  lag.enable();

  return {
    begin() {
      inFlight += 1;
    },

    end({ method = 'GET', status = 0, durationSeconds = 0, bytes = 0 } = {}) {
      inFlight = Math.max(0, inFlight - 1);
      const key = `${method}\u0000${status}`;
      requests.set(key, (requests.get(key) ?? 0) + 1);
      durationSum += Number.isFinite(durationSeconds) ? durationSeconds : 0;
      durationCount += 1;
      for (let index = 0; index < DURATION_BUCKETS.length; index += 1) {
        if (durationSeconds <= DURATION_BUCKETS[index]) buckets[index] += 1;
      }
      responseBytes += Number.isFinite(bytes) ? bytes : 0;
    },

    render() {
      let ready = 0;
      try {
        ready = isReady() ? 1 : 0;
      } catch {
        ready = 0;
      }

      const uptime = Math.max(0, (Date.now() - startedAt) / 1000);
      const memory = process.memoryUsage();
      const cpu = process.cpuUsage();
      const lagMean = Number.isFinite(lag.mean) ? lag.mean / 1e9 : 0;
      const lagMax = Number.isFinite(lag.max) ? lag.max / 1e9 : 0;
      const lines = [];

      lines.push('# HELP asteron_up Whether the deployment host process is running.');
      lines.push('# TYPE asteron_up gauge');
      lines.push(metric('asteron_up', [], 1));
      lines.push('# HELP asteron_ready Whether the built index.html is readable.');
      lines.push('# TYPE asteron_ready gauge');
      lines.push(metric('asteron_ready', [], ready));
      lines.push('# HELP asteron_start_time_seconds Unix time when this process started.');
      lines.push('# TYPE asteron_start_time_seconds gauge');
      lines.push(metric('asteron_start_time_seconds', [], number(startedAt / 1000, 3)));
      lines.push('# HELP asteron_uptime_seconds Seconds since this process started.');
      lines.push('# TYPE asteron_uptime_seconds gauge');
      lines.push(metric('asteron_uptime_seconds', [], number(uptime, 3)));
      lines.push('# HELP asteron_build_info Build and runtime information.');
      lines.push('# TYPE asteron_build_info gauge');
      lines.push(metric('asteron_build_info', [
        ['version', version],
        ['node', process.version],
        ['platform', process.platform],
        ['environment', environment],
      ], 1));

      lines.push('# HELP asteron_http_requests_total HTTP requests by method and status.');
      lines.push('# TYPE asteron_http_requests_total counter');
      const sorted = [...requests.entries()].sort(([a], [b]) => a.localeCompare(b));
      for (const [key, count] of sorted) {
        const [method, status] = key.split('\u0000');
        lines.push(metric('asteron_http_requests_total', [['method', method], ['status', status]], count));
      }

      lines.push('# HELP asteron_http_requests_in_flight Requests currently being handled.');
      lines.push('# TYPE asteron_http_requests_in_flight gauge');
      lines.push(metric('asteron_http_requests_in_flight', [], inFlight));
      lines.push('# HELP asteron_http_request_duration_seconds Request duration in seconds.');
      lines.push('# TYPE asteron_http_request_duration_seconds histogram');
      for (let index = 0; index < DURATION_BUCKETS.length; index += 1) {
        lines.push(metric('asteron_http_request_duration_seconds_bucket', [['le', DURATION_BUCKETS[index]]], buckets[index]));
      }
      lines.push(metric('asteron_http_request_duration_seconds_bucket', [['le', '+Inf']], durationCount));
      lines.push(metric('asteron_http_request_duration_seconds_sum', [], number(durationSum)));
      lines.push(metric('asteron_http_request_duration_seconds_count', [], durationCount));
      lines.push('# HELP asteron_http_response_bytes_total Response body bytes by content length.');
      lines.push('# TYPE asteron_http_response_bytes_total counter');
      lines.push(metric('asteron_http_response_bytes_total', [], responseBytes));

      lines.push('# HELP asteron_process_resident_memory_bytes Resident memory size.');
      lines.push('# TYPE asteron_process_resident_memory_bytes gauge');
      lines.push(metric('asteron_process_resident_memory_bytes', [], memory.rss));
      lines.push('# HELP asteron_process_heap_used_bytes Heap bytes in use.');
      lines.push('# TYPE asteron_process_heap_used_bytes gauge');
      lines.push(metric('asteron_process_heap_used_bytes', [], memory.heapUsed));
      lines.push('# HELP asteron_process_heap_total_bytes Total heap bytes.');
      lines.push('# TYPE asteron_process_heap_total_bytes gauge');
      lines.push(metric('asteron_process_heap_total_bytes', [], memory.heapTotal));
      lines.push('# HELP asteron_process_external_memory_bytes External memory bytes.');
      lines.push('# TYPE asteron_process_external_memory_bytes gauge');
      lines.push(metric('asteron_process_external_memory_bytes', [], memory.external));
      lines.push('# HELP asteron_process_cpu_user_seconds_total User CPU time in seconds.');
      lines.push('# TYPE asteron_process_cpu_user_seconds_total counter');
      lines.push(metric('asteron_process_cpu_user_seconds_total', [], number(cpu.user / 1e6)));
      lines.push('# HELP asteron_process_cpu_system_seconds_total System CPU time in seconds.');
      lines.push('# TYPE asteron_process_cpu_system_seconds_total counter');
      lines.push(metric('asteron_process_cpu_system_seconds_total', [], number(cpu.system / 1e6)));
      lines.push('# HELP asteron_nodejs_eventloop_lag_mean_seconds Mean event loop delay.');
      lines.push('# TYPE asteron_nodejs_eventloop_lag_mean_seconds gauge');
      lines.push(metric('asteron_nodejs_eventloop_lag_mean_seconds', [], number(lagMean)));
      lines.push('# HELP asteron_nodejs_eventloop_lag_max_seconds Maximum event loop delay.');
      lines.push('# TYPE asteron_nodejs_eventloop_lag_max_seconds gauge');
      lines.push(metric('asteron_nodejs_eventloop_lag_max_seconds', [], number(lagMax)));

      return `${lines.join('\n')}\n`;
    },

    close() {
      if (closed) return;
      closed = true;
      lag.disable();
    },
  };
}

module.exports = { createMetrics, DURATION_BUCKETS, METRICS_CONTENT_TYPE, escapeLabel };

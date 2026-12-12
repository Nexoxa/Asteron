import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createServer } = require('../server/serve.cjs') as {
  createServer: (options?: {
    root?: string;
    startedAt?: number;
    version?: string;
    logger?: (entry: Record<string, unknown>) => void;
  }) => import('node:http').Server & { version: string };
};
const { createLogger } = require('../server/logger.cjs') as {
  createLogger: (options?: { format?: string; stream?: { write: (line: string) => void } }) => (entry: Record<string, unknown>) => void;
};
const { collectDiagnostics, formatDiagnostics, normalizeBaseUrl } = require('../server/diagnostics.cjs') as {
  collectDiagnostics: (baseUrl: string, options?: { fetchImpl?: typeof fetch; timeoutMs?: number }) => Promise<{
    ok: boolean;
    baseUrl: string;
    version: string | null;
    passed: number;
    total: number;
    checks: Array<{ name: string; ok: boolean; status: number; detail: string }>;
  }>;
  formatDiagnostics: (report: {
    baseUrl: string;
    version: string | null;
    passed: number;
    total: number;
    checks: Array<{ name: string; ok: boolean; status: number; detail: string }>;
  }) => string;
  normalizeBaseUrl: (value: string) => string;
};

type LogEntry = Record<string, unknown>;

let root = '';
let server: import('node:http').Server & { version: string };
let base = '';
let logs: LogEntry[];

const waitForLog = async (predicate: (entry: LogEntry) => boolean) => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const entry = logs.find(predicate);
    if (entry) return entry;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return null;
};

const startServer = async (options: { root?: string; logger?: (entry: LogEntry) => void; version?: string } = {}) => {
  const instance = createServer({
    root: options.root ?? root,
    startedAt: Date.now() - 5_000,
    version: options.version ?? '9.9.9',
    logger: options.logger ?? ((entry) => logs.push(entry)),
  });
  await new Promise<void>((resolve) => instance.listen(0, '127.0.0.1', resolve));
  const address = instance.address();
  if (!address || typeof address === 'string') throw new Error('no test port');
  return { instance, base: `http://127.0.0.1:${address.port}` };
};

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'asteron-observability-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(root, 'assets', 'app.js'), 'console.log("asteron");');
  logs = [];
  ({ instance: server, base } = await startServer());
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(root, { recursive: true, force: true });
});

describe('deployment observability', () => {
  it('formats a logger entry as JSON or text', () => {
    const jsonLines: string[] = [];
    const json = createLogger({ format: 'json', stream: { write: (line) => jsonLines.push(line) } });
    json({ level: 'info', event: 'request', method: 'GET', path: '/healthz', status: 200, durationMs: 2, requestId: 'req-1' });
    expect(JSON.parse(jsonLines[0])).toMatchObject({
      level: 'info', event: 'request', method: 'GET', path: '/healthz', status: 200, durationMs: 2, requestId: 'req-1',
    });

    const textLines: string[] = [];
    const text = createLogger({ format: 'text', stream: { write: (line) => textLines.push(line) } });
    text({ level: 'warn', event: 'request', method: 'GET', path: '/missing.js', status: 404, durationMs: 1, requestId: 'req-2' });
    expect(textLines[0]).toContain('warn GET /missing.js 404 1ms id=req-2');
  });

  it('logs a request as JSON with a request id and no query string or body', async () => {
    const health = await fetch(`${base}/healthz?token=secret`, {
      headers: { 'x-request-id': 'req-123' },
    });
    expect(health.status).toBe(200);
    expect(health.headers.get('x-request-id')).toBe('req-123');
    expect(await health.json()).toMatchObject({ status: 'ok', version: '9.9.9' });

    const entry = await waitForLog((item) => item.event === 'request' && item.path === '/healthz');
    expect(entry).toMatchObject({
      level: 'info',
      event: 'request',
      requestId: 'req-123',
      method: 'GET',
      path: '/healthz',
      status: 200,
    });
    expect(entry?.durationMs).toEqual(expect.any(Number));
    expect(JSON.stringify(entry)).not.toContain('secret');

    const ready = await fetch(`${base}/readyz`);
    expect(ready.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);

    const unsafe = await fetch(`${base}/healthz`, { headers: { 'x-request-id': 'bad id!' } });
    expect(unsafe.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('exports service, resource, performance and readiness metrics', async () => {
    await fetch(`${base}/healthz`);
    await waitForLog((item) => item.event === 'request' && item.path === '/healthz');
    const response = await fetch(`${base}/metrics`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    const text = await response.text();

    for (const token of [
      'asteron_up 1',
      'asteron_ready 1',
      'asteron_start_time_seconds',
      'asteron_uptime_seconds',
      'asteron_build_info{version="9.9.9"',
      'asteron_http_requests_total',
      'asteron_http_requests_in_flight',
      'asteron_http_request_duration_seconds_bucket{le="0.005"}',
      'asteron_http_request_duration_seconds_bucket{le="+Inf"}',
      'asteron_http_request_duration_seconds_sum',
      'asteron_http_request_duration_seconds_count',
      'asteron_http_response_bytes_total',
      'asteron_process_resident_memory_bytes',
      'asteron_process_heap_used_bytes',
      'asteron_process_cpu_user_seconds_total',
      'asteron_process_cpu_system_seconds_total',
      'asteron_nodejs_eventloop_lag_mean_seconds',
      'asteron_nodejs_eventloop_lag_max_seconds',
    ]) {
      expect(text).toContain(token);
    }
    expect(text).toMatch(/^asteron_http_requests_total\{method="GET",status="200"\} [1-9][0-9]*$/m);

    const head = await fetch(`${base}/metrics`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const post = await fetch(`${base}/metrics`, { method: 'POST' });
    expect(post.status).toBe(405);
  });

  it('counts responses by status and logs failures at warn level', async () => {
    const missing = await fetch(`${base}/assets/missing.js`);
    expect(missing.status).toBe(404);
    const text = await (await fetch(`${base}/metrics`)).text();
    expect(text).toContain('asteron_http_requests_total{method="GET",status="404"} 1');
    const entry = await waitForLog((item) => item.event === 'request' && item.status === 404);
    expect(entry?.level).toBe('warn');
  });

  it('reports readiness failure in readyz and metrics', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'asteron-empty-observability-'));
    const emptyServer = createServer({ root: empty, version: '9.9.9', logger: () => {} });
    await new Promise<void>((resolve) => emptyServer.listen(0, '127.0.0.1', resolve));
    const address = emptyServer.address();
    if (!address || typeof address === 'string') throw new Error('no test port');
    const emptyBase = `http://127.0.0.1:${address.port}`;

    try {
      const ready = await fetch(`${emptyBase}/readyz`);
      expect(ready.status).toBe(503);
      expect(await ready.json()).toMatchObject({ status: 'not-ready' });
      const metrics = await (await fetch(`${emptyBase}/metrics`)).text();
      expect(metrics).toContain('asteron_ready 0');
    } finally {
      await new Promise<void>((resolve) => emptyServer.close(() => resolve()));
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('runs the administrative diagnostics against the public endpoints', async () => {
    const report = await collectDiagnostics(base, { fetchImpl: fetch });
    expect(report.ok).toBe(true);
    expect(report.passed).toBe(4);
    expect(report.total).toBe(4);
    expect(report.version).toBe('9.9.9');
    expect(report.checks.map((check) => check.name)).toEqual(['health', 'readiness', 'metrics', 'index']);
    expect(formatDiagnostics(report)).toContain('Result: 4/4 checks passed');
  });

  it('rejects credentials and unreachable diagnostics targets', async () => {
    expect(() => normalizeBaseUrl('http://user:pass@127.0.0.1:8080')).toThrow(/credentials/);
    expect(() => normalizeBaseUrl('ftp://127.0.0.1:8080')).toThrow(/http or https/);

    const report = await collectDiagnostics('http://127.0.0.1:1', { fetchImpl: fetch, timeoutMs: 300 });
    expect(report.ok).toBe(false);
    expect(report.checks.every((check) => !check.ok)).toBe(true);
    expect(formatDiagnostics(report)).toContain('Result: 0/4 checks passed');
  });

  it('returns a request id for malformed HTTP', async () => {
    const port = Number(new URL(base).port);
    const response = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, '127.0.0.1', () => socket.write('BAD REQUEST\r\n\r\n'));
      let data = '';
      socket.on('data', (chunk) => { data += chunk.toString(); });
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
      setTimeout(() => { socket.destroy(); resolve(data); }, 1000).unref();
    });
    expect(response).toContain('400 Bad Request');
    expect(response).toMatch(/X-Request-Id: [0-9a-f-]{36}/);
    expect(logs.some((entry) => entry.event === 'client_error' && typeof entry.requestId === 'string')).toBe(true);
  });

  it('does not break a response when the logger throws', async () => {
    const failing = await startServer({ logger: () => { throw new Error('logger down'); } });
    try {
      const response = await fetch(`${failing.base}/healthz`);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ status: 'ok' });
    } finally {
      await new Promise<void>((resolve) => failing.instance.close(() => resolve()));
    }
  });
});

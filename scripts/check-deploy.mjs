import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createServer } = require('../server/serve.cjs');

const logs = [];
const server = createServer({ logger: (entry) => logs.push(entry) });
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});

const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
const checks = [];

async function check(name, path, expected, validate) {
  try {
    const response = await fetch(base + path);
    const text = await response.text();
    const ok = response.status === expected && (!validate || validate(text, response));
    checks.push({ name, ok, status: response.status });
    if (!ok) console.error(`[deploy] FAIL ${name} - status ${response.status}`);
  } catch (error) {
    checks.push({ name, ok: false, status: 0 });
    console.error(`[deploy] FAIL ${name} - ${error.message}`);
  }
}

await check('healthz', '/healthz', 200, (text) => JSON.parse(text).status === 'ok');
await check('readyz', '/readyz', 200, (text) => JSON.parse(text).status === 'ready');
await check('index', '/', 200, (text) => text.includes('<div id="root">'));

let asset = null;
try {
  const index = await (await fetch(base + '/')).text();
  asset = index.match(/\/assets\/[A-Za-z0-9._-]+\.js/)?.[0] ?? null;
} catch {
  asset = null;
}
if (asset) {
  await check('asset', asset, 200, (text) => text.length > 1000);
} else {
  checks.push({ name: 'asset', ok: false, status: 0 });
  console.error('[deploy] FAIL asset - no script asset in index.html');
}

await check('metrics', '/metrics', 200, (text, response) => {
  const type = response.headers.get('content-type') ?? '';
  return type.includes('text/plain')
    && text.includes('asteron_up 1')
    && text.includes('asteron_ready 1')
    && text.includes('asteron_build_info')
    && text.includes('asteron_http_requests_total')
    && text.includes('asteron_http_request_duration_seconds_bucket')
    && text.includes('asteron_process_resident_memory_bytes')
    && text.includes('asteron_nodejs_eventloop_lag_mean_seconds');
});

await new Promise((resolve) => setTimeout(resolve, 50));
const requestLogs = logs.filter((entry) => entry.event === 'request');
const structured = requestLogs.length >= 4 && requestLogs.every((entry) => (
  typeof entry.requestId === 'string'
  && typeof entry.path === 'string'
  && Number.isInteger(entry.status)
  && Number.isFinite(entry.durationMs)
  && entry.level === (entry.status === 499 || entry.status >= 500 ? 'error' : entry.status >= 400 ? 'warn' : 'info')
));
checks.push({ name: 'logs', ok: structured, status: 200 });
if (!structured) console.error('[deploy] FAIL logs - request logs are missing fields');

const passed = checks.filter((entry) => entry.ok).length;
const ok = passed === checks.length;
console.log(`[deploy] ${JSON.stringify({ pass: ok, passed, total: checks.length, checks })}`);
server.close(() => process.exit(ok ? 0 : 1));

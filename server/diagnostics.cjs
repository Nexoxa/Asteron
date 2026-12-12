'use strict';

// Read-only administrative diagnostics for a running deployment host. The
// command checks the same public endpoints an operator or load balancer uses;
// it does not need a privileged API or a credential.
const DEFAULT_TIMEOUT_MS = 5000;

function normalizeBaseUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    throw new Error('Deployment URL is not valid');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Deployment URL must use http or https');
  }
  if (url.username || url.password) {
    throw new Error('Deployment URL must not contain credentials');
  }
  url.hash = '';
  url.search = '';
  return url.href.replace(/\/+$/, '');
}

function buildInfoVersion(metrics) {
  const match = String(metrics).match(/asteron_build_info\{[^}]*version="([^"]+)"/);
  return match ? match[1] : null;
}

async function request(baseUrl, path, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      signal: controller.signal,
      headers: { accept: 'application/json, text/plain;q=0.9, */*;q=0.1' },
    });
    const body = await response.text();
    return { response, body };
  } finally {
    clearTimeout(timer);
  }
}

async function collectDiagnostics(baseUrl, options = {}) {
  const base = normalizeBaseUrl(baseUrl);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('No fetch implementation is available');
  const requestedTimeout = Number(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(requestedTimeout) ? Math.min(60_000, Math.max(100, requestedTimeout)) : DEFAULT_TIMEOUT_MS;
  const checks = [];
  let version = null;

  const run = async (name, path, validate) => {
    const started = Date.now();
    try {
      const { response, body } = await request(base, path, fetchImpl, timeoutMs);
      const result = validate(response, body) ?? {};
      if (result.version) version = result.version;
      checks.push({
        name,
        path,
        ok: response.status === (result.expectedStatus ?? 200) && result.ok !== false,
        status: response.status,
        durationMs: Date.now() - started,
        detail: result.detail ?? '',
      });
    } catch (error) {
      const detail = error && error.name === 'AbortError' ? `timed out after ${timeoutMs} ms` : String(error?.message ?? error);
      checks.push({ name, path, ok: false, status: 0, durationMs: Date.now() - started, detail });
    }
  };

  await run('health', '/healthz', (response, body) => {
    let data = {};
    try { data = JSON.parse(body); } catch { /* validated below */ }
    return {
      ok: response.status === 200 && data.status === 'ok',
      detail: response.status === 200 ? `uptime ${data.uptimeSeconds ?? 0}s, version ${data.version ?? 'unknown'}` : 'health endpoint did not return ok',
    };
  });

  await run('readiness', '/readyz', (response, body) => {
    let data = {};
    try { data = JSON.parse(body); } catch { /* validated below */ }
    return {
      ok: response.status === 200 && data.status === 'ready',
      detail: response.status === 200 ? `${data.indexBytes ?? 0} index bytes` : String(data.error ?? 'not ready'),
    };
  });

  await run('metrics', '/metrics', (response, body) => {
    const text = String(body);
    const ready = /^asteron_ready 1$/m.test(text);
    const up = /^asteron_up 1$/m.test(text);
    const requests = /^asteron_http_requests_total/m.test(text);
    const version = buildInfoVersion(text);
    return {
      ok: response.status === 200 && up && ready && requests,
      version,
      detail: `up=${up ? 1 : 0}, ready=${ready ? 1 : 0}, version ${version ?? 'unknown'}`,
    };
  });

  await run('index', '/', (response, body) => ({
    ok: response.status === 200 && String(body).includes('<div id="root">'),
    detail: response.status === 200 ? 'browser entry point served' : 'browser entry point is missing',
  }));

  const passed = checks.filter((check) => check.ok).length;
  return {
    ok: passed === checks.length,
    baseUrl: base,
    version,
    passed,
    total: checks.length,
    checks,
  };
}

function formatDiagnostics(report) {
  const lines = [
    'Asteron deployment diagnostics',
    `URL: ${report.baseUrl}`,
    `Version: ${report.version ?? 'unknown'}`,
    '',
  ];
  for (const check of report.checks) {
    const status = check.status ? ` (${check.status})` : '';
    lines.push(`${check.ok ? 'PASS' : 'FAIL'} ${check.name}${status} - ${check.detail}`);
  }
  lines.push('');
  lines.push(`Result: ${report.passed}/${report.total} checks passed`);
  return lines.join('\n');
}

module.exports = { collectDiagnostics, formatDiagnostics, normalizeBaseUrl, buildInfoVersion, DEFAULT_TIMEOUT_MS };

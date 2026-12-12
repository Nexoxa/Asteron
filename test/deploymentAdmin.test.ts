import { describe, expect, it } from 'vitest';
import {
  ADMIN_CAPABILITIES,
  ADMIN_STATUS_LABELS,
  buildAdminReport,
  fetchAdminReport,
  formatBytes,
  formatDuration,
  formatPercent,
  latencyP95,
  parseMetricSamples,
  summarizeRequests,
  type AdminFetcher,
} from '../src/lib/deploymentAdmin';

const METRICS = `# HELP asteron_up Whether the deployment host process is running.
# TYPE asteron_up gauge
asteron_up 1
asteron_ready 1
asteron_build_info{version="2.44.0",node="v22.0.0",platform="linux",environment="production"} 1
asteron_http_requests_total{method="GET",status="200"} 8
asteron_http_requests_total{method="GET",status="404"} 2
asteron_http_requests_total{method="GET",status="500"} 1
asteron_http_requests_in_flight 2
asteron_http_request_duration_seconds_bucket{le="0.01"} 5
asteron_http_request_duration_seconds_bucket{le="0.1"} 9
asteron_http_request_duration_seconds_bucket{le="0.2"} 11
asteron_http_request_duration_seconds_bucket{le="+Inf"} 11
asteron_http_request_duration_seconds_sum 1.2
asteron_http_request_duration_seconds_count 11
asteron_process_resident_memory_bytes 104857600
asteron_process_cpu_user_seconds_total 1.5
asteron_process_cpu_system_seconds_total 0.5
asteron_nodejs_eventloop_lag_max_seconds 0.025
`;

const healthy = {
  health: { status: 'ok', version: '2.44.0', environment: 'production', uptimeSeconds: 3660 },
  ready: { status: 'ready', version: '2.44.0', environment: 'production', indexBytes: 964 },
  metricsText: METRICS,
};

describe('deployment admin metrics', () => {
  it('reads samples and ignores comments, blank lines and invalid lines', () => {
    const samples = parseMetricSamples(METRICS);
    expect(samples.length).toBe(17);
    expect(samples).toContainEqual({
      name: 'asteron_build_info',
      labels: { version: '2.44.0', node: 'v22.0.0', platform: 'linux', environment: 'production' },
      value: 1,
    });
    expect(parseMetricSamples('not a sample\n# comment\nasteron_up nope')).toEqual([]);
  });

  it('summarises request statuses and the approximate p95', () => {
    const samples = parseMetricSamples(METRICS);
    expect(summarizeRequests(samples)).toEqual({
      total: 11,
      errors: 1,
      byStatus: { '200': 8, '404': 2, '500': 1 },
    });
    expect(latencyP95(samples)).toBe(0.2);
    expect(latencyP95(parseMetricSamples('asteron_http_request_duration_seconds_count 0'))).toBeNull();
  });

  it('builds a ready report with performance values', () => {
    const report = buildAdminReport(healthy);
    expect(report).toMatchObject({
      ok: true,
      status: 'ready',
      version: '2.44.0',
      environment: 'production',
      uptimeSeconds: 3660,
    });
    expect(report.checks.map((check) => [check.id, check.ok])).toEqual([
      ['health', true],
      ['readiness', true],
      ['metrics', true],
    ]);
    expect(report.performance).toMatchObject({
      totalRequests: 11,
      errorRequests: 1,
      inFlight: 2,
      memoryBytes: 104857600,
      cpuSeconds: 2,
      eventLoopLagSeconds: 0.025,
    });
    expect(report.performance?.errorRate).toBeCloseTo(1 / 11);
    expect(report.performance?.p95Seconds).toBe(0.2);
  });

  it('reports a failed readiness check without inventing success', () => {
    const report = buildAdminReport({
      ...healthy,
      ready: { status: 'not-ready', version: '2.44.0', environment: 'production', error: 'missing' },
    });
    expect(report.ok).toBe(false);
    expect(report.status).toBe('not-ready');
    expect(report.checks.find((check) => check.id === 'readiness')?.ok).toBe(false);
  });

  it('keeps a missing metrics endpoint visible', () => {
    const report = buildAdminReport({ health: healthy.health, ready: healthy.ready, metricsText: null });
    expect(report.ok).toBe(false);
    expect(report.status).toBe('ready');
    expect(report.performance).toBeNull();
    expect(report.checks.find((check) => check.id === 'metrics')?.ok).toBe(false);
  });

  it('decodes escaped label values in metric samples', () => {
    const samples = parseMetricSamples('asteron_custom{label="a\\\"b",path="c\\\\d"} 2');
    expect(samples).toHaveLength(1);
    expect(samples[0].labels).toEqual({ label: 'a"b', path: 'c\\d' });
  });

  it('marks the status unavailable when liveness is missing', () => {
    const report = buildAdminReport({ health: null, ready: healthy.ready, metricsText: METRICS });
    expect(report.ok).toBe(false);
    expect(report.status).toBe('unavailable');
    expect(report.checks.find((check) => check.id === 'health')?.ok).toBe(false);
  });

  it('formats byte, duration and percentage values for an operator', () => {
    expect(formatBytes(104857600)).toBe('100 MB');
    expect(formatBytes(1536)).toBe('1.5 kB');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatDuration(0)).toBe('0 s');
    expect(formatDuration(0.2)).toBe('200 ms');
    expect(formatDuration(3660)).toBe('1.0 h');
    expect(formatPercent(1 / 11)).toBe('9.1%');
    expect(formatPercent(Number.NaN)).toBe('—');
  });
});

describe('deployment admin scope', () => {
  it('names every system administration scope item with an honest status', () => {
    expect(ADMIN_CAPABILITIES.map((entry) => entry.name)).toEqual([
      'Manage server configurations',
      'Manage user accounts',
      'Manage groups',
      'Manage licenses',
      'Manage system preferences',
      'Monitor server services',
      'Manage resource allocation',
      'Configure service routing',
      'Manage scheduled tasks',
      'Monitor system performance',
      'Manage deployment environments',
    ]);
    expect(ADMIN_CAPABILITIES.map((entry) => entry.status)).toEqual([
      'read-only',
      'integration',
      'integration',
      'integration',
      'integration',
      'built-in',
      'integration',
      'integration',
      'integration',
      'built-in',
      'read-only',
    ]);
    for (const entry of ADMIN_CAPABILITIES) {
      expect(entry.detail.length).toBeGreaterThan(30);
      expect(ADMIN_STATUS_LABELS[entry.status]).toBeTruthy();
    }
  });

  it('reads the three public endpoints in order and builds one report', async () => {
    const calls: string[] = [];
    const fetcher: AdminFetcher = async (input) => {
      const path = String(input);
      calls.push(path);
      if (path === '/healthz') return new Response(JSON.stringify(healthy.health), { status: 200 });
      if (path === '/readyz') return new Response(JSON.stringify(healthy.ready), { status: 200 });
      return new Response(METRICS, { status: 200 });
    };
    const report = await fetchAdminReport(fetcher);
    expect(calls).toEqual(['/healthz', '/readyz', '/metrics']);
    expect(report.ok).toBe(true);
    expect(report.performance?.totalRequests).toBe(11);
  });

  it('keeps a partial endpoint failure in the report error', async () => {
    const fetcher: AdminFetcher = async (input) => {
      const path = String(input);
      if (path === '/healthz') return new Response(JSON.stringify(healthy.health), { status: 200 });
      if (path === '/readyz') return new Response(JSON.stringify({ status: 'not-ready' }), { status: 503 });
      return new Response(METRICS, { status: 200 });
    };
    const report = await fetchAdminReport(fetcher);
    expect(report.ok).toBe(false);
    expect(report.status).toBe('not-ready');
    expect(report.error).toContain('Readiness');
    expect(report.error).toContain('HTTP 503');
  });

  it('explains a page that is not served by the deployment host', async () => {
    const failing: AdminFetcher = async () => {
      throw new TypeError('Failed to parse URL');
    };
    const report = await fetchAdminReport(failing);
    expect(report.ok).toBe(false);
    expect(report.status).toBe('unavailable');
    expect(report.checks.every((check) => !check.ok)).toBe(true);
    expect(report.error).toContain('not served by the deployment host');
  });
});

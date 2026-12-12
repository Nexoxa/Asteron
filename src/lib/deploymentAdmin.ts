/**
 * Read-only deployment administration.
 *
 * The browser app can inspect the optional deployment host, but it cannot
 * change it. Server configuration is fixed at process start, and identity,
 * licences and platform resources stay with the services that own them. This
 * module turns the public health and metrics endpoints into one report and
 * names every scope item that needs an external prerequisite.
 */

export type AdminCapabilityStatus = 'built-in' | 'read-only' | 'integration' | 'not-installed';

export const ADMIN_STATUS_LABELS: Record<AdminCapabilityStatus, string> = {
  'built-in': 'Built in',
  'read-only': 'Read-only',
  integration: 'Integration-backed',
  'not-installed': 'Not installed',
};

export type AdminCapability = {
  name: string;
  status: AdminCapabilityStatus;
  detail: string;
};

export const ADMIN_CAPABILITIES: AdminCapability[] = [
  {
    name: 'Manage server configurations',
    status: 'read-only',
    detail: 'HOST, PORT, ASTERON_DIST, ASTERON_ENV and LOG_FORMAT are read at start. A restart applies a change.',
  },
  {
    name: 'Manage user accounts',
    status: 'integration',
    detail: 'There are no local accounts or passwords. Connect an identity provider through an application server (#96).',
  },
  {
    name: 'Manage groups',
    status: 'integration',
    detail: 'There are no local groups or role mappings. Group claims come from the identity provider (#96).',
  },
  {
    name: 'Manage licenses',
    status: 'integration',
    detail: 'There is no licence inventory, assignment or enforcement. Use the licence service in your enterprise platform (#20).',
  },
  {
    name: 'Manage system preferences',
    status: 'integration',
    detail: 'Appearance is stored per browser profile. A central preference store needs an application server.',
  },
  {
    name: 'Monitor server services',
    status: 'built-in',
    detail: 'This view reads /healthz, /readyz and /metrics from the host that served the app.',
  },
  {
    name: 'Manage resource allocation',
    status: 'integration',
    detail: 'Set CPU and memory limits in the container or orchestrator. The host has no resource manager (#110).',
  },
  {
    name: 'Configure service routing',
    status: 'integration',
    detail: 'Use a reverse proxy or load balancer. The host serves one static service (#108).',
  },
  {
    name: 'Manage scheduled tasks',
    status: 'integration',
    detail: 'Use an orchestrator or job runner. The host starts no scheduler (#12).',
  },
  {
    name: 'Monitor system performance',
    status: 'built-in',
    detail: 'Request rate, error rate, p95 latency, memory, CPU and event-loop lag from the metrics endpoint.',
  },
  {
    name: 'Manage deployment environments',
    status: 'read-only',
    detail: 'ASTERON_ENV labels one environment per process. The host has no environment switcher.',
  },
];

export type MetricSample = {
  name: string;
  labels: Record<string, string>;
  value: number;
};

const SAMPLE = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})?\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/;
const LABEL = /([a-zA-Z_][a-zA-Z0-9_]*)="((?:\\.|[^"\\])*)"/g;

function unescapeLabel(value: string): string {
  return value.replace(/\\([\\"n])/g, (_match, char: string) => (char === 'n' ? '\n' : char));
}

function parseLabels(text: string | undefined): Record<string, string> {
  const labels: Record<string, string> = {};
  if (!text) return labels;
  for (const match of text.matchAll(LABEL)) labels[match[1]] = unescapeLabel(match[2]);
  return labels;
}

/** Parse Prometheus text samples. Comments, blank lines and invalid lines are skipped. */
export function parseMetricSamples(text: string): MetricSample[] {
  const samples: MetricSample[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = SAMPLE.exec(line);
    if (!match) continue;
    const value = Number(match[3]);
    if (!Number.isFinite(value)) continue;
    samples.push({ name: match[1], labels: parseLabels(match[2]), value });
  }
  return samples;
}

export function sumMetric(samples: MetricSample[], name: string): number {
  return samples.reduce((total, sample) => (sample.name === name ? total + sample.value : total), 0);
}

export function metricValue(samples: MetricSample[], name: string): number | null {
  return samples.find((sample) => sample.name === name)?.value ?? null;
}

export type RequestSummary = {
  total: number;
  errors: number;
  byStatus: Record<string, number>;
};

export function summarizeRequests(samples: MetricSample[]): RequestSummary {
  const byStatus: Record<string, number> = {};
  let total = 0;
  let errors = 0;
  for (const sample of samples) {
    if (sample.name !== 'asteron_http_requests_total') continue;
    const status = sample.labels.status ?? 'unknown';
    byStatus[status] = (byStatus[status] ?? 0) + sample.value;
    total += sample.value;
    if (/^5\d\d$/.test(status)) errors += sample.value;
  }
  return { total, errors, byStatus };
}

/**
 * Approximate p95 from the cumulative histogram. The result is the upper bound
 * of the first bucket that reaches 95 percent, not an exact quantile.
 */
export function latencyP95(samples: MetricSample[]): number | null {
  const count = metricValue(samples, 'asteron_http_request_duration_seconds_count');
  const total = count ?? sumMetric(samples, 'asteron_http_request_duration_seconds_bucket');
  if (!total) return null;
  const buckets = samples
    .filter((sample) => sample.name === 'asteron_http_request_duration_seconds_bucket')
    .map((sample) => ({ bound: sample.labels.le === '+Inf' ? Infinity : Number(sample.labels.le), value: sample.value }))
    .filter((bucket) => Number.isFinite(bucket.bound) || bucket.bound === Infinity)
    .sort((a, b) => a.bound - b.bound);
  const target = total * 0.95;
  for (const bucket of buckets) {
    if (bucket.value >= target) return bucket.bound;
  }
  return null;
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function text(value: unknown): string {
  return typeof value === 'string' && value ? value : '';
}

export type AdminPerformance = {
  totalRequests: number;
  errorRequests: number;
  errorRate: number;
  p95Seconds: number | null;
  inFlight: number;
  memoryBytes: number;
  cpuSeconds: number;
  eventLoopLagSeconds: number;
};

export type AdminCheck = {
  id: 'health' | 'readiness' | 'metrics';
  label: string;
  ok: boolean;
  detail: string;
};

export type AdminReport = {
  ok: boolean;
  status: 'ready' | 'not-ready' | 'unavailable';
  version: string;
  environment: string;
  uptimeSeconds: number;
  checks: AdminCheck[];
  performance: AdminPerformance | null;
  error?: string;
};

export type AdminReportInput = {
  health: Record<string, unknown> | null;
  ready: Record<string, unknown> | null;
  metricsText: string | null;
};

/**
 * Build the report from endpoint payloads. A missing or damaged endpoint stays
 * visible as a failed check; it is never replaced with a guessed value.
 */
export function buildAdminReport({ health, ready, metricsText }: AdminReportInput): AdminReport {
  const healthOk = health?.status === 'ok';
  const readyOk = ready?.status === 'ready';
  const samples = metricsText ? parseMetricSamples(metricsText) : [];
  const up = metricValue(samples, 'asteron_up');
  const metricsOk = up === 1;
  const requests = summarizeRequests(samples);
  const errorRate = requests.total ? requests.errors / requests.total : 0;
  const memory = metricValue(samples, 'asteron_process_resident_memory_bytes');
  const cpuUser = metricValue(samples, 'asteron_process_cpu_user_seconds_total');
  const cpuSystem = metricValue(samples, 'asteron_process_cpu_system_seconds_total');
  const lag = metricValue(samples, 'asteron_nodejs_eventloop_lag_max_seconds');
  const performance: AdminPerformance | null = samples.length
    ? {
        totalRequests: requests.total,
        errorRequests: requests.errors,
        errorRate,
        p95Seconds: latencyP95(samples),
        inFlight: metricValue(samples, 'asteron_http_requests_in_flight') ?? 0,
        memoryBytes: memory ?? 0,
        cpuSeconds: (cpuUser ?? 0) + (cpuSystem ?? 0),
        eventLoopLagSeconds: lag ?? 0,
      }
    : null;

  const status: AdminReport['status'] = !healthOk ? 'unavailable' : !readyOk ? 'not-ready' : 'ready';
  const version = text(health?.version) || text(ready?.version) || 'unknown';
  const environment = text(health?.environment) || text(ready?.environment) || 'unknown';
  const uptimeSeconds = finite(health?.uptimeSeconds);

  return {
    ok: status === 'ready' && metricsOk,
    status,
    version,
    environment,
    uptimeSeconds,
    checks: [
      {
        id: 'health',
        label: 'Web host',
        ok: healthOk,
        detail: healthOk ? `Liveness reports ok · version ${version}.` : 'No valid liveness response from /healthz.',
      },
      {
        id: 'readiness',
        label: 'Readiness',
        ok: readyOk,
        detail: readyOk ? 'The built index.html is readable.' : 'The host is not ready, or /readyz did not answer.',
      },
      {
        id: 'metrics',
        label: 'Metrics',
        ok: metricsOk,
        detail: metricsOk
          ? `${samples.length} samples read from /metrics.`
          : 'No valid metrics response from /metrics.',
      },
    ],
    performance,
  };
}

export type AdminFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function errorText(error: unknown): string {
  if (error instanceof Error && error.name === 'AbortError') return 'the request timed out';
  return error instanceof Error ? error.message : 'request failed';
}

/**
 * Read the three public endpoints. A failed endpoint leaves a failed check;
 * the caller still receives the capability map so the boundary stays visible.
 */
export async function fetchAdminReport(fetcher: AdminFetcher = fetch): Promise<AdminReport> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  const errors: string[] = [];
  let health: Record<string, unknown> | null = null;
  let ready: Record<string, unknown> | null = null;
  let metricsText: string | null = null;

  const init: RequestInit = { cache: 'no-store', signal: controller.signal };
  try {
    try {
      const response = await fetcher('/healthz', init);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(`/healthz returned HTTP ${response.status}`);
      health = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
      if (!health) errors.push('Liveness: the response was not a JSON object.');
    } catch (error) {
      errors.push(`Liveness: ${errorText(error)}.`);
    }

    try {
      const response = await fetcher('/readyz', init);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(`/readyz returned HTTP ${response.status}`);
      ready = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
      if (!ready) errors.push('Readiness: the response was not a JSON object.');
    } catch (error) {
      errors.push(`Readiness: ${errorText(error)}.`);
    }

    try {
      const response = await fetcher('/metrics', init);
      if (!response.ok) throw new Error(`/metrics returned HTTP ${response.status}`);
      metricsText = await response.text();
    } catch (error) {
      errors.push(`Metrics: ${errorText(error)}.`);
    }
  } finally {
    clearTimeout(timeout);
  }

  const report = buildAdminReport({ health, ready, metricsText });
  if (!health && !ready && !metricsText) {
    report.error =
      'This page is not served by the deployment host. Start `npm run serve:dist`, then open the printed URL.';
  } else if (errors.length) {
    report.error = errors.join(' ');
  }
  return report;
}

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let amount = value;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 0 : 1)} ${units[unit]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds === 0) return '0 s';
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} d`;
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

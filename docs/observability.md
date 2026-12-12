# Monitoring and observability

This page maps issue #112 to Asteron. The optional deployment host is a static
server for the browser build. It has no data access and no analysis. It adds
health checks, metrics and structured logs so an operator can see whether the
service is running, whether it is ready, how much work it does and how much
memory and CPU it uses.

The local-first default does not change. The desktop app and a local browser
build do not send telemetry. The endpoints below exist only when an operator
runs `server/serve.cjs` or the container.

## Capability map

| Scope item | Status | How it is provided |
| --- | --- | --- |
| System logs | Built in | One-line JSON logs on stdout for start, stop, request, client error and server error. `LOG_FORMAT=text` gives a human-readable line. |
| Metrics databases | Integration-backed | `GET /metrics` uses the Prometheus text format. Prometheus, VictoriaMetrics, Grafana Agent or another compatible scraper stores the samples. No metrics database driver is bundled. |
| Log databases | Integration-backed | The host writes JSON lines to stdout. A container log driver or collector ships them to Loki, Elasticsearch/OpenSearch, CloudWatch, BigQuery or another store. No log database client is bundled. |
| Service monitoring | Built in | `/healthz`, `/readyz`, request counters, readiness gauge and a latency histogram. |
| Server health monitoring | Built in | Liveness, readiness, process uptime, start time and build information. |
| Resource monitoring | Built in | Resident memory, heap use, heap total, external memory and process CPU time. |
| Performance monitoring | Built in | Request latency histogram, in-flight requests, response bytes and event-loop lag. |
| Administrative diagnostics | Built in | `npm run deploy:diagnose` checks health, readiness, metrics and the browser entry point and prints a pass/fail report. |

## Endpoints

| Endpoint | Purpose | Response |
| --- | --- | --- |
| `GET /healthz` | Liveness. The process is running. | `200 {"status":"ok","version":"...","environment":"...","uptimeSeconds":n}` |
| `GET /readyz` | Readiness. The built `index.html` is readable. | `200 {"status":"ready","version":"...","environment":"...","indexBytes":n}`, or `503 {"status":"not-ready",...}` |
| `GET /metrics` | Prometheus text exposition. | `200` with `text/plain; version=0.0.4` |
| `GET /` and client routes | The browser application. | `200` with `index.html` |
| `GET /assets/*` | Hashed production assets. | `200` with an immutable cache header |
| Other methods | No write surface. | `405` with `Allow: GET, HEAD` |

Every application response carries `X-Request-Id`. A caller can send a safe
`X-Request-Id` (1–64 letters, digits, `.`, `_`, `:`, `-`); any other value is
replaced with a new UUID. The same ID appears in the request log.

`/healthz`, `/readyz` and `/metrics` are unauthenticated. They reveal status,
version, file size, request counts and process resource use. Put the host
behind a reverse proxy when those values are not public.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Bind address. The container sets `0.0.0.0`. |
| `PORT` | `8080` | Listen port. |
| `ASTERON_DIST` | `./dist` | Directory that contains the built client. |
| `ASTERON_ENV` | `local` | Short environment label for health, readiness and build metrics. The container sets `production`. |
| `LOG_FORMAT` | `json` | `json` for collectors, `text` for a person at a terminal. |

The host has no other configuration. It does not reserve variables for
integrations that do not exist.

## Logs

Each request produces one line on stdout:

```json
{"time":"2026-12-12T19:00:00.000Z","level":"info","event":"request","requestId":"4f3c...","method":"GET","path":"/healthz","status":200,"durationMs":2,"bytes":52}
```

| Field | Meaning |
| --- | --- |
| `time` | ISO 8601 timestamp. |
| `level` | `info`, `warn` for 4xx, or `error` for 5xx and aborted requests. |
| `event` | `start`, `stop`, `request`, `client_error`, `server_error` or `config_error`. |
| `requestId` | The response's `X-Request-Id`, including malformed-HTTP client errors. |
| `error` | A short error code or message on `client_error` and `server_error`. |
| `method`, `path`, `status` | Request line and outcome. Only the path is logged; the query string is dropped. |
| `durationMs`, `bytes` | Wall-clock duration and declared response bytes. `HEAD` requests count 0 bytes. |

Start events include the version, host, port and dist path. Stop events include
the signal, and error events include a short message. The host never logs
request headers, cookies, request bodies, query strings, row values,
credentials or client IP addresses. It writes logs to stdout, not to a file;
the platform owns rotation and retention.

`LOG_FORMAT=text` writes a shorter line for local work:

```text
[serve] 2026-12-12T19:00:00.000Z info GET /healthz 200 2ms id=4f3c...
```

## Metrics

`GET /metrics` exposes these series:

| Metric | Type | Labels | Meaning |
| --- | --- | --- | --- |
| `asteron_up` | gauge | — | Always `1` while the process can answer. |
| `asteron_ready` | gauge | — | `1` when `index.html` is readable, otherwise `0`. |
| `asteron_start_time_seconds` | gauge | — | Unix time when the process started. |
| `asteron_uptime_seconds` | gauge | — | Seconds since the process started. |
| `asteron_build_info` | gauge | `version`, `node`, `platform`, `environment` | Build, runtime and deployment identity. |
| `asteron_http_requests_total` | counter | `method`, `status` | Completed requests. `499` means the client closed the connection. |
| `asteron_http_requests_in_flight` | gauge | — | Requests currently being handled. |
| `asteron_http_request_duration_seconds` | histogram | `le` | Request duration in seconds. |
| `asteron_http_response_bytes_total` | counter | — | Declared response bytes. |
| `asteron_process_resident_memory_bytes` | gauge | — | Resident memory. |
| `asteron_process_heap_used_bytes` | gauge | — | Heap in use. |
| `asteron_process_heap_total_bytes` | gauge | — | Total heap. |
| `asteron_process_external_memory_bytes` | gauge | — | External memory. |
| `asteron_process_cpu_user_seconds_total` | counter | — | User CPU time. |
| `asteron_process_cpu_system_seconds_total` | counter | — | System CPU time. |
| `asteron_nodejs_eventloop_lag_mean_seconds` | gauge | — | Mean event-loop delay. |
| `asteron_nodejs_eventloop_lag_max_seconds` | gauge | — | Maximum event-loop delay. |

The health, readiness and metrics probes are ordinary requests, so they appear
in `asteron_http_requests_total` and the latency histogram. Exclude those paths
in a dashboard if the probe traffic is not interesting.

### Prometheus scrape

```yaml
scrape_configs:
  - job_name: asteron
    metrics_path: /metrics
    static_configs:
      - targets: ["asteron:8080"]
```

### Example alerts

```yaml
groups:
  - name: asteron
    rules:
      - alert: AsteronDown
        expr: up{job="asteron"} == 0
        for: 2m
      - alert: AsteronNotReady
        expr: asteron_ready == 0
        for: 5m
      - alert: AsteronServerErrors
        expr: sum(rate(asteron_http_requests_total{status=~"5.."}[5m])) > 0.1
        for: 10m
      - alert: AsteronSlowRequests
        expr: histogram_quantile(0.95, sum(rate(asteron_http_request_duration_seconds_bucket[5m])) by (le)) > 1
        for: 10m
```

Alertmanager, email, chat or a paging service delivers these alerts. The host
does not send alerts itself.

### Log pipeline

The container writes JSON to stdout. A platform log driver or agent can collect
it without a sidecar in the image:

```bash
docker logs -f asteron
```

Send the stream to the operator's log store. Keep the `requestId` field so a
user report can be matched to a response header and a log line. The host does
not write an audit log because it has no users or sessions.

## Administrative diagnostics

Run the read-only check against a running host:

```bash
npm run deploy:diagnose
DEPLOY_URL=http://127.0.0.1:8080 npm run deploy:diagnose
```

Example output:

```text
Asteron deployment diagnostics
URL: http://127.0.0.1:8080
Version: 2.44.0

PASS health (200) - uptime 12s, version 2.44.0
PASS readiness (200) - 964 index bytes
PASS metrics (200) - up=1, ready=1, version 2.44.0
PASS index (200) - browser entry point served

Result: 4/4 checks passed
```

The command exits non-zero on a failed check. It refuses a URL with a username
or password, so credentials cannot be put in a shell history or a log. It uses
only the public endpoints and needs no admin account. It does not change the
deployment.

The browser build also has a read-only **Help → Deployment status** view. It
reads the same endpoints and shows the environment, service checks and
performance values. See `docs/system-administration.md`.

## Verification

```bash
npm test
npm run build
npm run deploy:check
npm run deploy:diagnose   # with a running host
```

`npm run deploy:check` starts the host on an ephemeral port and checks health,
readiness, the index, a hashed asset, the metrics text and the structured
request log: 6 checks. `test/observability.test.ts` (9 tests) covers the JSON
and text log formats, request IDs, log fields, query-string omission, metric
series, readiness failure, diagnostics, bad URLs, malformed HTTP and logger
failure.

Container check:

```bash
docker build -t asteron-deploy .
docker run --rm -d --name asteron-deploy -p 8080:8080 asteron-deploy
npm run deploy:diagnose
curl -fsS http://127.0.0.1:8080/metrics | grep 'asteron_up 1'
docker rm -f asteron-deploy
```

CI runs the deployment check, builds the image, checks the running container,
requests `/metrics` and runs the diagnostics command.

## Limits

- Metrics are in memory and belong to one process. They reset when the process
  restarts. A metrics database or scraper keeps the history.
- The host does not ship a metrics database, log database, log rotation,
  retention policy, search UI, tracing, profiling endpoint, APM agent, alert
  delivery or SLO report.
- Health and metrics are unauthenticated and have no rate limit. Protect them
  at a reverse proxy when needed.
- Logs contain no user identity because there is no authentication. Request IDs
  correlate a response with a log line; they are not an audit trail.
- Query strings are not logged. If an upstream proxy logs the full URL, it must
  apply its own redaction.
- Counters include health, readiness and metrics probe traffic.
- The host is a single process. It does not aggregate metrics across
  instances, coordinate a scrape, or share state.
- `499` is a convention for a client that closed the request; it is not an HTTP
  status sent to the client.
- There is no push gateway, OpenTelemetry exporter, exemplar or trace context.
- The Deployment status view is read-only and has no audit trail or write
  action.

## Related

- `docs/enterprise-infrastructure.md` covers the deployment host and the
  integration boundaries.
- `docs/system-administration.md` covers the read-only deployment status view.
- `docs/adr/0015-observability.md` records the decisions.
- `docs/limitations-prd.md` tracks the known limits across the product.
- `SECURITY.md` describes the reporting process.

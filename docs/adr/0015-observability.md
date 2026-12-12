# ADR 0015 — Monitoring and observability

- **Status:** Accepted
- **Date:** 2026-12-12
- **Context:** Issue #112, monitoring and observability

## Decision

The optional deployment host exposes pull-based metrics, writes structured
logs to stdout and provides a read-only diagnostics command.

1. **Prometheus text exposition.** `GET /metrics` returns the Prometheus text
   format with no client library. The host keeps counters, a latency histogram
   and process gauges in memory. A scraper stores history.
2. **JSON logs on stdout.** Each start, stop, request, client error and server
   error is one JSON line. `LOG_FORMAT=text` is a human-readable alternative.
   The host logs the path but not the query string, headers, body, row values,
   credentials or client address.
3. **Request correlation.** Every response carries `X-Request-Id`; a safe
   caller-supplied value is kept, otherwise a UUID is generated. The same ID is
   in the request log.
4. **No bundled database.** Metrics databases and log databases are
   integration-backed. The operator's Prometheus-compatible store and log
   collector keep history. No database driver or client is added to the image.
5. **Read-only diagnostics.** `npm run deploy:diagnose` checks the public
   health, readiness, metrics and index endpoints against `DEPLOY_URL`. It
   refuses credentials in the URL and needs no privileged API.
6. **Authentication stays outside.** Health and metrics are unauthenticated.
   TLS, authentication, rate limiting and access control belong to the reverse
   proxy or platform.

## Alternatives considered

- **OpenTelemetry SDK and collector.** Rejected for this release: it adds
  dependencies and a deployment component that this static host does not need.
  The Prometheus text format and JSON lines are inspectable and portable.
- **Embedded Prometheus, InfluxDB, Loki or Elasticsearch.** Rejected: each is a
  separate service with its own storage, backup and security model. The issue
  allows integration-backed databases.
- **A log file with rotation.** Rejected: a container platform already captures
  stdout and owns rotation and retention.
- **An authenticated `/diagnostics` endpoint.** Rejected: it would expose the
  same data as metrics with a new credential path. A local command that reads
  public endpoints is simpler and safer.
- **Push metrics or a push gateway.** Rejected: pull is the normal model for a
  long-running container and needs no extra service in the image.
- **Audit logging.** Deferred: there is no authentication or user identity, so
  an audit trail would be incomplete and misleading. Request IDs are for
  correlation, not accountability.

## Consequences

- Metrics reset on restart and do not aggregate across instances.
- The host has no tracing, profiling, APM, alert delivery, dashboards or SLO
  reports. Those are operator-side services.
- Logs are only as private as the platform that stores them. Query strings are
  dropped, but an upstream proxy must apply its own redaction.
- Health and metrics reveal status, version, file size, request counts and
  resource use. The host documents this and expects a proxy when those values
  are not public.
- The request log is not an audit log. User management, roles, sessions and
  audit remain separate work under the security area.

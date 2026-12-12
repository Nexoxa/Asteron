# Enterprise infrastructure integrations

This page maps issue #113 to Asteron. Asteron is local-first: the browser and
desktop clients do all analysis on the machine. No cloud, directory, database,
warehouse, lake, object store or enterprise application is connected by
default, and this release does not add a data backend.

## What ships

### Optional static deployment host

`server/serve.cjs` serves the production browser build. It does not read
analysis data, hold credentials or run analysis. It is a small static host with
health, metrics and logging, so a container platform, load balancer or metrics
scraper can check it.

| Endpoint | Purpose | Response |
| --- | --- | --- |
| `GET /healthz` | Liveness. The process is running. | `200 {"status":"ok","version":"...","environment":"...","uptimeSeconds":n}` |
| `GET /readyz` | Readiness. The built `index.html` is readable. | `200 {"status":"ready","version":"...","environment":"...","indexBytes":n}`, or `503 {"status":"not-ready","error":"..."}` |
| `GET /metrics` | Prometheus text metrics for service, health, resources and performance. | `200` with `text/plain; version=0.0.4` |
| `GET /` and client routes | The browser application. | `200` with `index.html` |
| `GET /assets/*` | Hashed production assets. | `200` with an immutable cache header |
| Other methods | No write surface. | `405` with `Allow: GET, HEAD` |

The host rejects path traversal, serves only files under the dist root, sends
`X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`, and
answers `HEAD` without a body. Every response carries `X-Request-Id`, and each
request writes one JSON log line to stdout without a query string, header,
body, row value or client address. It has no TLS, authentication, session,
audit or rate limiting. Put it behind a reverse proxy that provides those
controls. See `docs/observability.md` for the log fields, metric series,
Prometheus scrape and alert examples.

Configuration:

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Bind address. The container sets `0.0.0.0`. |
| `PORT` | `8080` | Listen port. |
| `ASTERON_DIST` | `./dist` | Directory that contains the built client. |
| `ASTERON_ENV` | `local` | Short environment label for health, readiness and build metrics. The container sets `production`. |
| `LOG_FORMAT` | `json` | `json` for collectors, `text` for a person at a terminal. |

The `Dockerfile` builds the client in a Node stage, copies only `dist` and
`server` into a Node Alpine runtime, runs as the `node` user and declares a
`HEALTHCHECK` against `/healthz`. The CI workflow runs the deployment check,
builds the image, checks the running container, requests `/metrics` and runs
`npm run deploy:diagnose`. The diagnostics command checks the public health,
readiness, metrics and index endpoints and needs no credential. The browser
build has a read-only **Help → Deployment status** view over the same
endpoints; it does not manage users, licences, resources, routing or schedules.
See `docs/system-administration.md`.

## Integration map

None of these integrations is built in. Each one needs a server-side adapter
that the operator controls. The renderer never receives a credential, and the
static host does not proxy data.

| Capability | Status | Prerequisite and boundary |
| --- | --- | --- |
| AWS | Not built in | A server-side adapter with IAM credentials. No AWS SDK, role assumption or S3 client is shipped. |
| Microsoft Azure | Not built in | A server-side adapter with Entra ID credentials. No Azure SDK is shipped. |
| Google Cloud | Not built in | A server-side adapter with a service account. No Google Cloud SDK is shipped. |
| LDAP | Not built in | A directory adapter with a service account and a read-only bind. The renderer never sees a bind password. |
| Active Directory | Not built in | LDAP or Kerberos integration on the server, plus a group-to-role mapping. |
| OIDC | Not built in | An identity provider, a server-side callback and session handling. No token is stored in an `.asteron` document. |
| OAuth 2.0 | Not built in | A provider, a registered client and a server-side token exchange. No client secret belongs in the renderer. |
| Relational databases | Not built in | A server-side connector with a read-only account, query limits and schema discovery. No database driver is bundled. |
| Data warehouses | Not built in | A server-side connector with a read-only account and workload isolation. |
| Data lakes | Not built in | A server-side query engine or catalog. The static host does not read lake storage. |
| Object storage | Not built in | A server-side adapter for signed URLs or import/export. No bucket credential is shipped. |
| External enterprise applications | Not built in | A REST or OData adapter with an approved data contract and error mapping. |

The local analysis service in `docs/analysis-service.md` is the one opt-in
remote execution path. It sends only the scope the user chooses and needs an
HTTPS endpoint that the operator runs. It is not a connector for the systems
above.

## Verification

```bash
npm test
npm run build
npm run deploy:check
```

`npm run deploy:check` starts the host on an ephemeral port and checks
`/healthz`, `/readyz`, the index page, one hashed script asset, the metrics
text and the structured request log (6 checks). It exits non-zero on a failure.

Check the container:

```bash
docker build -t asteron-deploy .
docker run --rm -d --name asteron-deploy -p 8080:8080 asteron-deploy
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:8080/readyz
curl -fsS http://127.0.0.1:8080/ | grep '<div id="root">'
curl -fsS http://127.0.0.1:8080/metrics | grep 'asteron_up 1'
DEPLOY_URL=http://127.0.0.1:8080 npm run deploy:diagnose
docker rm -f asteron-deploy
```

The CI job runs the same checks after the tests and the production build, and
runs the diagnostics command inside the container.

## Limits

- No cloud, directory, database, warehouse, lake, object store or enterprise
  application connector is included.
- No identity provider, session, role mapping or audit log is included.
- The static host has no TLS, authentication, rate limiting or audit log. Use a
  reverse proxy for those controls. Request logs go to stdout; no log database
  or rotation is bundled.
- `/healthz`, `/readyz` and `/metrics` are unauthenticated and expose status,
  version, file size, request counts and process resource use.
- Metrics are in memory and reset on restart. A Prometheus-compatible scraper
  keeps the history.
- The container image is not signed and has no Kubernetes or compose manifest.
- The host serves the browser client only. The desktop app keeps its Electron
  shell and native file access.
- The host is one process. It does not coordinate multiple instances, tracing,
  APM or alert delivery.

## Related

- `docs/adr/0014-deployment-host.md` records the deployment-host decisions.
- `docs/observability.md` covers logs, metrics and diagnostics; ADR 0015
  records those decisions.
- `docs/limitations-prd.md` is the central limitations register.
- `docs/architecture.md` describes the client and trust boundaries.
- `docs/analysis-service.md` describes the opt-in scripting service.
- `SECURITY.md` describes the reporting process.

# System administration

This page maps issue #111 to Asteron. The browser and desktop clients remain
local-first. The optional deployment host serves the static client, and it can
show a read-only administration view to an operator. It does not become an
application server.

The view is **Help → Deployment status** in the browser build that the host
serves. It reads the public health and metrics endpoints and names every scope
item that needs an external service. It has no form, no write endpoint and no
stored credential.

## Capability map

| Scope item | Status | How it is provided, or what is required |
| --- | --- | --- |
| Manage server configurations | Read-only | `HOST`, `PORT`, `ASTERON_DIST`, `ASTERON_ENV` and `LOG_FORMAT` are read at process start. Change the environment and restart. There is no runtime configuration API. |
| Manage user accounts | Integration-backed | No accounts, passwords, invitations, disable action or session revocation exist. An identity provider and application server are required (#96). |
| Manage groups | Integration-backed | No local groups or role mapping. Group claims come from the identity provider (#96, #97). |
| Manage licenses | Integration-backed | No licence inventory, assignment or enforcement. Use the licence service in an enterprise platform (#20). |
| Manage system preferences | Integration-backed | Appearance and other local preferences are per browser profile. A central preference store needs an application server. |
| Monitor server services | Built in | The Deployment status dialog checks `/healthz`, `/readyz` and `/metrics` from the serving host. |
| Manage resource allocation | Integration-backed | CPU and memory limits belong to the container or orchestrator. The host has no resource manager (#110). |
| Configure service routing | Integration-backed | A reverse proxy or load balancer owns routing. The host serves one static service (#108). |
| Manage scheduled tasks | Integration-backed | Use an orchestrator or job runner. The host starts no scheduler (#12). |
| Monitor system performance | Built in | The dialog shows requests, 5xx errors, error rate, approximate p95 latency, in-flight requests, memory, CPU time and event-loop lag. |
| Manage deployment environments | Read-only | `ASTERON_ENV` labels the environment for one process. There is no environment switcher or multi-environment manager. |

The capability map is also in the dialog and in `ADMIN_CAPABILITIES` in
`src/lib/deploymentAdmin.ts`. Tests keep its order and statuses aligned with the
issue scope.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Bind address. The container sets `0.0.0.0`. |
| `PORT` | `8080` | Listen port. |
| `ASTERON_DIST` | `./dist` | Directory that contains the built client. |
| `ASTERON_ENV` | `local` | Short environment label: letters, digits, `.`, `_` and `-`, at most 32 characters. The container sets `production`. |
| `LOG_FORMAT` | `json` | `json` for collectors, `text` for a person at a terminal. |

The host rejects an invalid `ASTERON_ENV` at startup instead of showing a
wrong label. The value appears in `/healthz`, `/readyz` and the
`asteron_build_info` metric.

Example:

```bash
ASTERON_ENV=staging PORT=8080 npm run serve:dist
```

## Read the status view

1. Build and start the host:

   ```bash
   npm run build
   npm run serve:dist
   ```

2. Open the printed URL, for example `http://127.0.0.1:8080`.
3. Open **Help → Deployment status**.
4. Read the environment, version, uptime, service checks and performance
   values. Use **Refresh** to take a new reading.

The dialog also opens from a desktop build, but a desktop build does not run
the deployment host. It then explains that the page is not served by the host.
This is expected.

The dialog is read-only. It does not change configuration, start services,
manage users or write an audit record.

## Endpoint source

| Change | Source |
| --- | --- |
| Liveness, version, environment and uptime | `GET /healthz` |
| Readiness and index size | `GET /readyz` |
| Request, error, latency, memory, CPU and event-loop values | `GET /metrics` |

The p95 value is approximate. It is the upper bound of the first histogram
bucket that reaches 95 percent, not an exact quantile. See
`docs/observability.md` for the metric series and the Prometheus scrape.

All three endpoints are public. The view adds no new exposure. Put the host
behind a reverse proxy when status and resource values are not public. The
proxy also provides TLS, authentication, rate limiting and access control.

## Verification

```bash
npm test
npm run build
npm run deploy:check
```

`test/deploymentAdmin.test.ts` covers metric parsing, request and p95
calculation, ready and not-ready reports, missing metrics, formatting, the
11-item capability map, endpoint order and the not-served error. The real
click-through is:

1. Start the served build.
2. Open **Help → Deployment status**.
3. Check the environment, version, three service checks and the performance
   values.
4. Press **Refresh** and **Close**, then press Escape after opening it again.
5. In the desktop build, check that the dialog explains the missing host.

## Limits

The stable register is `docs/limitations-prd.md`. The #111 entries are
LIM-071 to LIM-077.

- Configuration changes need a restart.
- There are no local users, groups, sessions, roles or licence records.
- There is no central preference store.
- Resource limits, routing, schedules and environment switching belong to the
  platform.
- The status view is read-only and unauthenticated. It is not an audit log.
- It reports the serving process only. It does not aggregate a fleet.

## Related

- `docs/observability.md` — endpoints, logs, metrics and diagnostics.
- `docs/enterprise-infrastructure.md` — deployment host and integration map.
- `docs/adr/0016-system-administration.md` — decisions and alternatives.
- `docs/limitations-prd.md` — the complete known-limits register.

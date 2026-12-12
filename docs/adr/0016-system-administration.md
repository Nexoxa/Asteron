# ADR 0016 — System administration

- **Status:** Accepted
- **Date:** 2026-12-12
- **Context:** Issue #111, system administration

## Decision

Asteron ships a read-only deployment status view. It does not add an
application server, identity store or runtime configuration API.

1. **Read-only status view.** **Help → Deployment status** reads `/healthz`,
   `/readyz` and `/metrics` from the host that served the page. It shows the
   environment, version, uptime, three service checks and request, error,
   latency, memory, CPU and event-loop values. It has no write action.
2. **One environment label.** `ASTERON_ENV` is a short validated label for the
   serving process. It appears in health, readiness and build metrics. A
   restart changes it. There is no environment switcher.
3. **No local identity.** User and group management need an identity provider,
   a server-side callback and a session model. Passwords, invitations, account
   disable and session revocation are not added to a static host. This remains
   work under the security area (#96, #97).
4. **No licence or preference store.** Licence assignment and central
   preferences need an application server and a metadata store. Local
   appearance remains per browser profile.
5. **Platform owns resources, routing and schedules.** CPU and memory limits,
   routing rules, TLS and scheduled jobs stay with the container, reverse proxy
   and orchestrator. The host does not pretend to manage them.
6. **Explicit boundary map.** Every #111 scope item appears in the dialog and
   in `docs/system-administration.md` as built in, read-only or
   integration-backed. It names the prerequisite. No checkbox is presented as
   shipped when it is not.
7. **Limits stay in one register.** The new limits are LIM-071 to LIM-077 in
   `docs/limitations-prd.md`.

## Alternatives considered

- **Local user and password store.** Rejected: it would create a second
  identity system, need password reset, session storage, hashing, lockout and
  audit, and would be less safe than an identity provider. It would also make
  the claim of central administration false.
- **Runtime configuration endpoint.** Rejected: changing `HOST` or `PORT` in a
  running process is not reliable. A restart is the normal deployment action,
  and a write endpoint would add an unauthenticated control surface.
- **Fake user, group and licence editors over local storage.** Rejected: they
  would not control access to anything and would mislead an operator.
- **Embedded resource manager and scheduler.** Rejected: the host is one static
  process. The container or orchestrator already owns these functions.
- **Authenticated admin API.** Rejected for this release: it needs an identity,
  session and permission model that does not exist. The public status endpoints
  already carry the information; a proxy can restrict them.
- **A multi-environment manager.** Rejected: environments are separate
  deployments. One process should report one environment, not switch between
  several.

## Consequences

- An operator can see whether the serving process is healthy and how it
  performs, without a new credential.
- The view is not a control plane. Changes use environment variables, a
  redeploy, the container platform or the identity provider.
- The view is unauthenticated like the endpoints it reads. A deployment that
  exposes sensitive operational values must restrict it at the proxy.
- The view reports one process. Fleet aggregation remains a metrics-store and
  dashboard concern.
- There is no audit trail of administrative actions because there are no
  administrative write actions.
- Desktop users can open the view, but the desktop build does not run the
  deployment host. The dialog explains this instead of showing invented data.

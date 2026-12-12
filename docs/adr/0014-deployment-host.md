# ADR 0014 — Optional static deployment host

- **Status:** Accepted
- **Date:** 2026-12-12
- **Context:** Issue #113, enterprise infrastructure integrations

## Decision

Asteron adds an optional static host for the browser build, and documents every
enterprise integration as a server-side boundary.

1. **The host is static.** `server/serve.cjs` serves `dist` and nothing else. It
   has no data access, no credentials, no analysis and no write endpoint. The
   local-first default is unchanged.
2. **Health checks are explicit.** `/healthz` reports that the process is alive.
   `/readyz` reports that `index.html` is readable and returns 503 otherwise.
   The container declares a health check against `/healthz`.
3. **Deployment is reproducible.** A multi-stage `Dockerfile` builds the client
   and runs the host as a non-root user. CI runs the deployment check, builds
   the image and checks the running container.
4. **Integrations stay boundaries.** AWS, Azure, Google Cloud, LDAP, Active
   Directory, OIDC, OAuth 2.0, relational databases, warehouses, lakes, object
   storage and external applications are documented with their prerequisites.
   No SDK, driver or client secret is added to the renderer or the image.
5. **No fake configuration.** The host reads only `HOST`, `PORT` and
   `ASTERON_DIST`. It does not define environment variables for integrations
   that do not exist.

## Alternatives considered

- **A full application server with connectors and identity.** Rejected for this
  release: it would move data and credentials into a new trust boundary and
  needs its own security model. The issue allows documented boundaries.
- **Electron-only deployment.** Rejected: the browser client already exists and
  an enterprise host needs a health-checkable artifact.
- **Cloud SDKs in the renderer.** Rejected: credentials would reach the client
  and the local-first default would break.
- **Reserved environment variables for future connectors.** Rejected: unused
  configuration looks implemented and invites secrets into the wrong place.
- **Kubernetes manifests and autoscaling.** Deferred: the Dockerfile is the
  portable unit. A platform team can add its own manifests.

## Consequences

- TLS, authentication, rate limiting and request logging belong to a reverse
  proxy. The host documents this limit.
- Health endpoints are unauthenticated and reveal only status and file size.
- The container image is unsigned and has no orchestration manifest.
- Connectors and identity remain separate work under the data, security and API
  areas. The integration map is the contract for those future adapters.

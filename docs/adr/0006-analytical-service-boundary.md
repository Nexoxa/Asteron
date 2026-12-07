# ADR 0006: Analytical service boundary

- Status: accepted
- Date: 2026-12-07

## Context

Asteron is local-first and has no application server. Python, R, enterprise R,
external ML libraries and server-side model execution cannot be bundled safely
into the renderer. Sending rows automatically would break the local-first
default.

## Decision

Add an explicit analytical-service client in `src/lib/analysisService.ts` and a
Statistics workspace in `src/components/ExternalAnalysis.tsx`. The operator
supplies an authenticated endpoint. The client validates HTTPS (or loopback
HTTP), constructs a versioned request with a runtime, profile, script and an
explicit data scope, and accepts a validated JSON response.

The default scope is **column metadata only**. Sample rows and all filtered rows
are separate choices. Nothing is sent until the user presses **Run on service**.
The endpoint and bearer token are kept in component memory and are not stored in
snippets, local storage, documents or logs. Reusable snippets contain only the
name, runtime and script.

## Alternatives

- Bundle CPython and R runtimes in Electron. Rejected: large, platform-specific,
  difficult to patch, and still not an enterprise R runtime.
- Execute arbitrary scripts in the renderer or a Web Worker. Rejected: no
  process isolation or server-side governance, and Python/R are not available.
- Send rows automatically when the panel opens. Rejected: violates the
  local-first and explicit-consent rules.

## Migration

A future hosted deployment can implement the documented contract behind its
existing identity and data-governance layer. The browser contract, snippets and
response rendering stay the same. `docs/analysis-service.md` is the prerequisite
and integration guide.

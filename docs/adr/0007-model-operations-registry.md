# ADR 0007: Model operations registry

- Status: accepted
- Date: 2026-12-07

## Context

Asteron can train and evaluate local models and execute scripts on an external
analytical service. Operational use needs model identity, metadata, versions,
approval and monitoring, without turning the local-first client into a database
of customer rows or credentials.

## Decision

Add a local model registry (`src/lib/modelRegistry.ts`, `src/components/ModelRegistry.tsx`)
stored in browser local storage. Entries contain metadata, a portable model
recipe or service model reference, metrics, monitoring rules and run history.
Rows, endpoint credentials and bearer tokens are never stored.

Versioning creates a new draft in the same lineage. Approval requires an
approver identity; retirement keeps the version inspectable, and a retired
version cannot be approved again. Monitoring rules evaluate numeric latest-run
metrics and report flagged, within-rule or not-evaluated status. Operators can
record a new run with a row count, metrics and a note; that run becomes the
latest run for every rule. Live scoring remains on the opt-in
analytical-service boundary documented in ADR 0006 and
`docs/analysis-service.md`.

## Alternatives

- Store the registry in an application database. Rejected for this release:
  Asteron has no application server; a hosted deployment can implement the same
  contract behind an authenticated service.
- Store fitted model binaries in local storage. Rejected: opaque, large and
  runtime-specific. Recipes and service model ids are portable and inspectable.
- Enforce approval only in the browser. Rejected as a security boundary; the
  registry records approval metadata, while the analytical service must enforce
  identity and deployment policy.

## Migration

A hosted deployment can mirror registry metadata and run history into its
catalog while keeping the same local entry shape. Scheduled evaluation and
alert delivery are external prerequisites, documented in
`docs/model-operations.md`.

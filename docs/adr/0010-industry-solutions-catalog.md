# ADR 0010 — Industry solutions are catalog entries, not vertical applications

- Status: accepted
- Date: 2026-12-10
- Related: issue #122 (Industry-specific solutions), `src/lib/industrySolutions.ts`, `src/components/Dialogs.tsx`, `docs/industry-solutions.md`

## Context

The backlog lists 13 industry capabilities: manufacturing, oil and gas, energy,
chemicals, pharmaceuticals, life sciences, healthcare, logistics,
transportation, supply chain, financial services, retail and research and
development.

Asteron is a general analytical workspace. Building 13 separate vertical
applications would duplicate filters, charts, statistics and document handling,
and would require proprietary schemas and customer data. Documenting the
industries without an in-app entry point would leave users without a starting
point, and claiming certified domain models would overstate what a local
analytics workspace can validate.

The acceptance criterion allows a capability to be available in Asteron or to be
documented as integration-backed with its prerequisite. The question is how to
make that distinction usable without hiding it.

## Decision

1. **Ship a catalog, not vertical applications.** The Data source dialog has an
   **Industry solutions** tab with 13 entries. Each entry names the industry,
   the workflow, the measures to inspect and the recommended workspace.
2. **Map to synthetic samples where they exist.** Twelve entries open a bundled
   sample: production line, energy field, process line, plate assay,
   distribution network, private banking or retail sales. Samples remain
   synthetic and local.
3. **Refuse to bundle sensitive data.** Healthcare has no sample. Its card opens
   the local file tab and states that a de-identified extract is required. No
   patient data is shipped, uploaded or requested from a service.
4. **Use existing analytical semantics.** The catalog does not add a fixed
   industry schema. Measures, groups and dates are column selections, so a
   customer's own table works with the same charts and statistics.
5. **Name the missing integrations.** LIMS, EMR/EHR, SCADA/historian, market
   data, routing and telemetry connectors are documented as opt-in
   integration-backed capabilities. The catalog never pretends to be one.
6. **Keep the catalog data-driven and tested.** `INDUSTRY_SOLUTIONS` is a typed
   list. A test compares its industries and order with `docs/features.json`, and
   checks every sample key builds rows.

## Alternatives considered

- **13 vertical apps.** Rejected: duplicated core, large maintenance surface,
  no customer data, and it would imply domain certification the app cannot
  provide.
- **Documentation only.** Rejected: users would have no in-product route from an
  industry need to a working analysis.
- **Integration-only catalog.** Rejected as the sole answer: most industries
  can start from a local file today, and making every entry depend on a
  connector would block local-first use.
- **Bundled healthcare sample.** Rejected: even synthetic patient-like data
  invites confusion about clinical validity. A de-identified local file is the
  honest prerequisite.

## Consequences

- Every listed industry has a discoverable entry point and a documented
  workflow or prerequisite.
- The catalog is workflow-level guidance. It is not a certified industry model,
  a regulatory product or a substitute for domain validation.
- No proprietary assets, credentials or customer operational data are added.
- Remote industry systems remain opt-in integrations. Their absence is visible
  in the docs and in each card's scope.
- Future domain packs can add deeper models without changing the catalog
  contract; they must keep the local-first default and the documented
  prerequisites.

# Asteron roadmap

Asteron is developed issue by issue from the [feature inventory](docs/feature-inventory.md). This roadmap describes sequencing and outcomes, not dates. Milestone names match the GitHub milestones.

## Where we are

**Foundation — usable local analytics**

- 29 visualization types, multi-page dashboards, text areas and 12-column layouts.
- CSV/TSV/JSON import, paste and HTTP endpoints, GeoJSON map layers.
- Type inference, calculated columns, formulas, filters, marking, details-on-demand, bookmarks, undo/redo.
- Portable `.asteron` documents plus Electron desktop packaging and `.dxp` migration.
- Offline maps with bundled boundaries and synthetic sample analyses.

The 2.1.0 release establishes the open-source project, issue backlog, native identity and a tested core engine. The focus now shifts from breadth to depth.

## Next: Core analytics

**Outcome:** a credible single-user analytical workflow from raw file to governed dashboard.

- Excel and delimited-file import hardening, explicit schema and type overrides.
- Visual preparation: join, aggregate, pivot/unpivot and filter steps with lineage and preview.
- Missing-value, duplicate and data-quality tooling.
- Chart depth: secondary axes, annotations, reference bands, conditional formatting, keyboard interaction.
- Dashboard export to PDF/PNG and reusable templates.
- Browser authoring parity and mobile-safe reading layouts.

Exit signal: a user can load two files, join them, reshape, analyze, mark, save and share a dashboard without scripting.

## Following: Advanced analytics

**Outcome:** statistics and models are first-class citizens, not separate notebooks.

- Descriptive statistics workspace with distributions, correlation matrices and confidence intervals.
- Hypothesis tests and regression diagnostics with assumptions and effect sizes shown.
- Time-series exploration and forecasting.
- Model training, validation, comparison and scoring with reproducibility metadata.
- Python/R-style data-function boundary with explicit inputs, outputs and sandboxing.
- Statistical process control, reliability and process-capability workflows.

Exit signal: a quality engineer can run a defensible analysis and export its method, assumptions and results.

## Following: Platform and operations

**Outcome:** teams can share governed analyses and operate Asteron as a service.

- Shared Library, folders, ownership and permissions.
- OIDC/OAuth SSO, role-based access and audit trails.
- REST API, typed SDK and Mods packaging/distribution.
- Scheduled refresh and report automation.
- Server deployment profiles, containers, health checks and observability.
- Embedding surface for portals and custom applications.

Exit signal: two teams share one governed analysis without duplicating credentials or data, and administrators can audit access.

## Later: AI, geospatial and industry

**Outcome:** assisted and domain-specific analytics with explicit trust boundaries.

- Natural-language copilot with server-side keys, review-before-apply and data minimization.
- Recommendation engine for relevant visuals and follow-up questions.
- Geospatial layers, spatial joins and WMS support.
- Streaming ingestion and live dashboards with visible freshness.
- Industrial solution packs for manufacturing, energy, reliability and process engineering.
- Built-in data science templates for common operational questions.

Exit signal: an operator can move from an alert to a reviewed, reproducible analytical action without exporting data to an ungoverned tool.

## How work is selected

1. **Correctness and trust** before surface area: parsing, access control and reproducibility outrank new chart types.
2. **Local-first default**: remote services are opt-in, explicit and documented.
3. **Small vertical slices**: every issue should produce something a user can try, not only infrastructure.
4. **Community capacity**: issues labeled `good first issue` are kept genuinely self-contained.

## Non-goals

- Binary compatibility with third-party proprietary analysis-file internals or their extension formats.
- Reproducing vendor-specific licensing, edition enforcement or proprietary algorithms.
- A hosted data warehouse. Asteron analyzes data; it does not replace the system of record.

## Updating this roadmap

Roadmap changes are discussed in GitHub issues. When a milestone's scope changes, update the affected entries in `docs/features.json`, regenerate the inventory and adjust the corresponding GitHub milestone. Do not silently remove capabilities; mark them deferred with a rationale.

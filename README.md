<div align="center">
  <img src="docs/assets/asteron-banner.svg" alt="Asteron — visual analytics, without the black box" width="100%" />
</div>

# Asteron

**Open-source, local-first visual analytics and data science workspace.** Explore data, build multi-page analytical applications, and keep every analysis as a portable, inspectable document.

[![CI](https://github.com/Nexoxa/Asteron/actions/workflows/ci.yml/badge.svg)](https://github.com/Nexoxa/Asteron/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-2ba3ae.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/Nexoxa/Asteron)](https://github.com/Nexoxa/Asteron/issues)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

Asteron is an analytical studio built around a simple idea: the analysis should be as portable and understandable as the data. It runs entirely on your machine, stores analyses as readable JSON documents, and keeps the visualization layer extensible.

> **Project status:** early, actively developed (`2.44.0`). The workspace is usable today; the 19-area capability backlog is public and tracked issue by issue.

## What works today

| Area | Available now |
| --- | --- |
| **Visuals** | 29 chart types — bar, Pareto, line, area, pie, donut, combo, scatter, 3D scatter, bubble, treemap, heat map, cross table, table, box plot, waterfall, parallel coordinates, network, bullet, trellis, 3D bar, 3D pie, graphical table, summary table, map, KPI, gauge, beeswarm and Gantt — with reference lines, bands and markers, fitted curves and error bars on the charts that can project them |
| **Data in** | CSV, TSV, JSON, pasted tables, HTTP CSV/JSON endpoints with live polling, keyed append, a capped buffer and visible freshness, ten synthetic datasets (retail, private banking, plate assay, brand share, a production line, a process line, a distribution network, a pump fleet, an oil and gas field and a directional well survey pad), and an industry solutions catalog that maps all 13 backlog industries to a sample or a documented local-file prerequisite, and keyed joins (inner, left, right, full outer) that enrich the data with reference tables |
| **Reuse** | Local page templates for reusable visualizations and dashboard pages, with missing-column checks; reusable URL connection settings, scripts, statistical models and portable `.asteron` applications |
| **Preparation** | Type inference, calculated columns, a formula engine (math, text, date, conditional and window functions), cleaning steps (duplicate rows, missing values, invalid records, types, text, replacements, dates and outliers) and transformation steps (rename, split, combine, conditional, math, string, date arithmetic, group and aggregate, sort, pivot, unpivot and append from a reference table) with a live row preview and recorded lineage, global filters, column profiling with a quality score, IQR outliers and distributions, a missing-data and date-cadence overview with incomplete-row marking, and preparation lineage |
| **Aggregation** | Sum, average, count, distinct count, minimum, maximum, median, standard deviation and variance — per group in charts, cross tables, summary tables, KPI cards and maps |
| **Statistics** | Descriptive statistics on the filtered scope, switchable between all rows, the marked selection and the unmarked remainder — mean, median, mode, quartiles, range, variance, standard deviation and standard error, skewness, kurtosis, frequency and cumulative distributions, plus a Pearson correlation matrix and ranked relationships. Probability analysis covers normal, binomial, Poisson, exponential and Weibull readouts, a fitted normal with kernel density and a normal Q-Q plot, a marked-vs-unmarked Kolmogorov–Smirnov comparison, and hypothesis tests — one-sample, independent (Welch or pooled) and paired t-tests, one-way and two-way ANOVA, MANOVA, chi-square goodness-of-fit and independence, Mann-Whitney, Wilcoxon, Kruskal-Wallis, Friedman, Jarque-Bera and Anderson-Darling normality, Levene and variance F-tests — on the current scope with effect sizes, confidence intervals and assumption notes, plus a sampling section with t-based mean intervals at 90/95/99%, sample-size planning for a target margin and a seeded bootstrap distribution of the mean — and a regression workspace covering simple, multiple and polynomial least squares, exponential nonlinear curve fitting and logistic regression, with coefficient tables and standard errors, confidence and prediction intervals, R², adjusted R², F and likelihood-ratio tests, leverage, Cook’s distance, residual summaries and plots, and Durbin-Watson, plus a time-series workspace with day/week/month/quarter/year bucketing, trend and additive seasonality, moving averages, autocorrelation, period-over-period and year-over-year comparisons, trailing-window anomaly detection, and local forecasts (last value, seasonal last, linear trend, trend plus season and Holt-Winters) scored against a held-out window, plus a supervised workspace that trains and compares linear or logistic regression, decision trees, random forests, gradient boosting, support vector machines and neural networks on one seeded holdout — with ranked feature selection, regression or binary-classification targets, model comparison, metrics and confusion matrices, feature importances, held-out predictions and new-row prediction — plus a predictive-modelling workspace with guided demand, equipment-failure, product-quality, operational-performance, customer-behaviour, production-defect and future-measurement use cases, chronological or random validation, actual-versus-predicted charts and tables, residual and probability-calibration diagnostics, segment error analysis and future-row scoring, plus an unsupervised workspace with k-means, Ward/complete/average/single agglomerative clustering and DBSCAN, a PCA projection, silhouette and method comparison, cluster profiles and distinguishing patterns, distance and singleton outlier detection, and nearest-neighbour similarity, plus a model-development workspace with categorical or numeric outcomes, calendar-derived features, holdout and k-fold cross-validation, confusion matrices and per-class metrics, regression diagnostics, feature importance, a future-row scoring form and portable model recipes, plus an external-analysis workspace for operator-supplied Python, R and enterprise R services with explicit data scopes, server-side scripts and ML, reusable snippets and returned result tables, plus a model registry with local recipes and service model references, metadata, versions, approval, retired-version control and monitoring runs that immediately feed the latest metrics and rules, plus a spatial analytics workspace with a centre-and-radius location scope, square-kilometre grid grouping, DBSCAN geographic hotspots, per-group spatial comparison, quadrant and Moran's I pattern tests, point-in-polygon map-layer overlays and drill-down into cells, hotspots and features, plus an industrial asset workspace over well, facility, depot and store tables — asset register by type, nearest-site coverage with p50/p90 distance, activity ageing with a stale threshold, and pipeline length plus corridor proximity from line layers — plus a predictive-maintenance workspace with equipment health (MTBF, MTTR, availability), monthly/weekly failure trends, fitted per-machine degradation, robust abnormal-reading detection, editable condition limits, failure-interval forecasts with confidence and a transparent 0–100 priority score with reasons, plus a reliability workspace with right-censored Weibull fitting and profile intervals, Kaplan–Meier survival with Greenwood intervals, failure rates and MTBF per unit, lifetime estimates (B10, median and mean), failure-pattern classification and a risk-based maintenance ranking, and a process-engineering workspace with parameter profiles, group comparisons and ANOVA, a machine operating-condition matrix, robust deviation and half-split shift detection, an observed operating window with recommended directions, and an energy-analytics workspace with per-well decline fits and forecasts, production-gap opportunities, monthly energy and cost intensity, facility shares, drilling rates, reservoir pressure–depth views, spatial well patterns and a rotatable 3D well-spacing view with nearest-neighbour distances, stacked-well detection and hull acres per well |
| **Explore** | A local recommendation panel over the current filtered rows: the strongest Pearson relationship, a group difference confirmed by one-way ANOVA, chart suggestions (bar, line, cross table, scatter, box) that can be added to the page in one click, missing-value and constant-column warnings, IQR outliers, strong skew and dominant-category notes — deterministic, explainable and computed on the machine with no model call. An optional OpenRouter section takes a user-supplied key, sends only an aggregate profile (never rows), keeps the key in memory and returns reviewable model suggestions |
| **What-if** | Base and two parameter scenarios over the filtered rows — multiply or offset any numeric driver, measure any numeric column, compare categories and threshold counts, with signed deltas and percentages |
| **Industry: manufacturing** | Bundled Production Line sample — 1,200 work orders over 12 weeks with yield, defect rate, downtime, cycle time, availability and OEE, plus authored production, quality and equipment pages that reuse the aggregation, Pareto, bullet, waterfall, trellis and process-control views |
| **Alerts** | Threshold rules over the filtered rows — watch any aggregate of a numeric measure or the row count, trigger above or below a threshold, follow the rule's live value and status in the panel, and get an in-app notification when a rule starts to fire; webhook, email and chat delivery are integration-backed |
| **Process control** | Individuals (I-MR), X-bar/R and attribute p/c/u control charts with 3σ limits, gap-aware moving ranges and subgroups, phase limits, selectable Nelson rules on every chart, distribution diagnostics, optional specification limits and Cp/Cpk/Pp/Ppk capability |
| **Interaction** | Cross-visual marking with Shift/Ctrl additive selection, keyboard-operable marks (Enter/Space) in every visualization, marked-vs-unmarked comparisons and calculations, details-on-demand, drill-down hierarchies with breadcrumb navigation, drill-through from charts into the details table, bookmarks, undo/redo, Find, editing/viewing modes |
| **Dashboards** | Multiple pages, authored text areas, resizable visualization cards, images, hyperlinks, action buttons (page navigation, panels, marking, filters, parameters), embedded pages that load only on request in a sandbox, document parameters, a 12-column layout and a guided page tour |
| **Appearance** | Per-browser theme (light, dim workspace, high contrast), six accent colors, four chart color schemes including a color-blind-safe set, and reduced motion — stored on the machine, never in the analysis document |
| **Filtering** | Value checkbox lists (or a pasted list), numeric ranges, date windows, formula expressions and several filters at once, applied to every visualization and saved with bookmarks |
| **Maps** | Bundled US and world reference geometry, point and bubble layers, heat/density display, a choropleth layer that shades regions by an aggregated measure (state codes match names), continuous color and pan/zoom. Up to 12 custom GeoJSON or local ESRI Shapefile layers can be shown together with per-layer visibility, fill, stroke, opacity, feature/reference role and ordering; polygons become features, lines become polylines for pipeline and route geometry (GeoJSON or ESRI polyline shapefile), and points become a table (WGS84 only). Image and WMS layers are documented integration-backed boundaries |
| **Desktop** | Electron shell with native Open/Save dialogs, single-instance file opening, Windows `.asteron` file association, **File → Open Recent**, remembered window size and position, and an `F1` **About** report of the installed version and desktop capabilities |
| **Documents** | Portable `.asteron` JSON analyses containing data, pages, filters, map layers, bookmarks and alerts. Earlier `.dxp` documents open for migration |

Asteron does **not** yet ship database connectors, Excel import, a visual preparation graph, push-based streaming, enterprise identity, shared libraries or a hosted Copilot. Those are explicitly tracked in the [feature inventory](docs/feature-inventory.md) and the [issue backlog](https://github.com/Nexoxa/Asteron/issues). The complete register of known limits is [docs/limitations-prd.md](docs/limitations-prd.md).

## Quick start

Requires **Node.js 20 or newer** and npm.

```bash
git clone https://github.com/Nexoxa/Asteron.git
cd Asteron
npm install
npm run dev
```

Open <http://127.0.0.1:5273>. The app starts with a synthetic retail dataset; use **Data source** to load your own file or another sample.

### Desktop build

```bash
npm run desktop:dev     # Electron against the Vite dev server
npm run build           # TypeScript check + production bundle
npm run desktop         # build, then launch Electron from dist/
npm run desktop:smoke   # headless build-and-launch smoke check
```

### Windows installer

```bash
npm run package:win
```

The unsigned NSIS installer is written to `release/Asteron-Setup-<version>.exe`. Windows SmartScreen may warn because the build is not code-signed.

### Browser deployment

```bash
npm run build
npm run serve:dist     # http://127.0.0.1:8080
```

The host serves the static browser build and adds `GET /healthz`, `GET /readyz` and `GET /metrics` for a load balancer, metrics scraper or container platform. It writes one-line JSON request logs to stdout with a request ID, and `LOG_FORMAT=text` gives a human-readable line. It has no data access, credentials or server-side analysis. `HOST`, `PORT`, `ASTERON_DIST`, `ASTERON_ENV` and `LOG_FORMAT` configure it. `npm run deploy:diagnose` checks a running host. Open **Help → Deployment status** in the served build for a read-only view of the environment, health checks and performance values.

```bash
docker build -t asteron .
docker run --rm -p 8080:8080 asteron
```

See [docs/observability.md](docs/observability.md) for the metrics, log fields, Prometheus scrape and alert examples, [docs/system-administration.md](docs/system-administration.md) for the read-only deployment status and administration boundaries, and [docs/enterprise-infrastructure.md](docs/enterprise-infrastructure.md) for the container details and integration boundaries.

## Analysis documents

`File → Save Analysis` writes an `.asteron` file: UTF-8 JSON containing the dataset, pages, visual specifications, filters, styled map layers and bookmarks. It is intentionally diff-friendly and needs no server to reopen.

Earlier builds used the `.dxp` suffix. Asteron still opens those documents through **File → Open** and writes a normal `.asteron` file on save. Only the `.asteron` suffix is registered for double-click, so ordinary `.json` files are never hijacked.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│ Electron (native menus, file dialogs, file association)     │
├─────────────────────────────────────────────────────────────┤
│ React workspace: pages, filters, marking, bookmarks          │
│  ├─ src/charts/     29 renderers + registry                  │
│  ├─ src/components/ filter, data, details, dialogs           │
│  └─ src/lib/        data engine, formulas, aggregation, geo  │
├─────────────────────────────────────────────────────────────┤
│ In-memory rows + portable .asteron document                  │
└─────────────────────────────────────────────────────────────┘
```

Everything analytical runs locally. There is no account, telemetry, or upload path. The browser build is the same application without the native shell.

| Path | Purpose |
| --- | --- |
| `src/App.tsx` | Analysis document state, pages, marking, save/open, desktop bridge |
| `src/lib/` | Dataset generation, filtering, aggregation, formulas, CSV/JSON parsing, scales, GeoJSON |
| `src/charts/` | Visualization renderers and the chart registry |
| `src/components/` | Panels, dialogs, visualization frame |
| `electron/` | Main process, native menus/dialogs and preload bridge |
| `server/` | Optional static deployment host with health, metrics and diagnostics |
| `Dockerfile` | Multi-stage container for the browser build |
| `public/geo/` | Offline US-state and world-country boundaries |
| `docs/features.json` | Source of truth for the 19-area capability inventory |
| `scripts/sync-issues.mjs` | Renders the inventory and syncs GitHub labels, milestones, epics and issues |
| `samples/` | Ready-to-open `.asteron` example analyses |

See [docs/architecture.md](docs/architecture.md) for the data flow and extension points, and [docs/desktop-application.md](docs/desktop-application.md) for the desktop capability map and limits.

## Backlog and roadmap

The complete capability inventory lives in [`docs/features.json`](docs/features.json) and is rendered to [`docs/feature-inventory.md`](docs/feature-inventory.md):

- **19** capability areas → 19 GitHub epics
- **103** deliverable capability issues
- **961** named features across data, preparation, visualization, statistics, machine learning, geospatial, streaming, dashboards, automation, collaboration, security, APIs, deployment, clients and AI

Milestones are grouped into **Core analytics**, **Advanced analytics**, **Platform and operations**, and **AI, geospatial and industry**. Pick an issue, comment to claim it, and follow the workflow in [docs/issue-workflow.md](docs/issue-workflow.md). See [ROADMAP.md](ROADMAP.md) for the current focus.

Maintaining the backlog is reproducible:

```bash
npm run issues:render                  # regenerate docs/feature-inventory.md
npm run issues:sync                    # create missing labels, milestones, epics and issues
npm run issues:sync -- --refresh       # update generated bodies on existing issues
```

`gh` must be authenticated with write access to the target repository. The sync is idempotent by issue title.

## Development checks

```bash
npm test
npm run build
npm run desktop:smoke
npm run desktop:parity
npm run deploy:check
npm run deploy:diagnose   # with a running deployment host
```

The test suite runs on Vitest. The build runs `tsc --noEmit` followed by a Vite production bundle. CI runs the tests and build on every push and pull request.

## Contributing

Contributions are welcome — connectors, visualizations, accessibility fixes, documentation and tests. Read [CONTRIBUTING.md](CONTRIBUTING.md), then pick a `good first issue` or a `[version]` candidate from the backlog. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

Security reports go through the private process in [SECURITY.md](SECURITY.md), not public issues.

## License

Released under the [GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`). Copyright © 2026 Nexoxa and Asteron contributors.

The AGPL is a strong copyleft license, chosen so the project cannot be taken private. Anyone who distributes Asteron, or runs a modified version as a network service, must publish the complete corresponding source of that version under the same terms. Forks, hosted derivatives and embedded copies therefore stay open instead of becoming closed products. Inbound contributions are accepted under the same license, as described in [CONTRIBUTING.md](CONTRIBUTING.md).

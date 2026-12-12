# Changelog

All notable changes to Asteron are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Excel, JSON/NDJSON and delimited-file import hardening
- Visual joins, aggregation and pivot steps with lineage
- Statistical analysis workspace and model evaluation
- Shared Library and role-based access for team deployments

See the [feature inventory](docs/feature-inventory.md) and the [GitHub milestones](https://github.com/Nexoxa/Asteron/milestones) for the full backlog.

## [2.44.0] — 2026-12-12

### Added

- **System administration.** **Help → Deployment status** in the served browser build is a read-only view of the host's environment, version, uptime, three service checks and request, 5xx, error-rate, approximate p95 latency, in-flight, memory, CPU and event-loop values. It reads `/healthz`, `/readyz` and `/metrics` and names all 11 #111 scope items as built in, read-only or integration-backed with the prerequisite. It has no write action, form or stored credential. `src/lib/deploymentAdmin.ts`, `src/components/DeploymentStatusDialog.tsx` and `test/deploymentAdmin.test.ts` (12 tests) cover metric parsing, request and p95 summaries, ready and not-ready reports, missing metrics, formatting, the capability map, endpoint order and the not-served error.
- **Deployment environment label.** The host reads `ASTERON_ENV` (letters, digits, `.`, `_`, `-`; at most 32 characters; default `local`), rejects an invalid value at startup and reports it in `/healthz`, `/readyz` and `asteron_build_info`. The container sets `ASTERON_ENV=production`.
- **System administration documentation.** `docs/system-administration.md` maps the 11 #111 capabilities, the configuration and the read-only view. ADR 0016 records the decisions. The limitations PRD adds LIM-071 to LIM-077, for 77 tracked limits.

## [2.43.0] — 2026-12-12

### Added

- **Monitoring and observability.** The deployment host now writes one-line JSON start, stop, request, client-error and server-error logs to stdout with an `X-Request-Id`, status, path, duration and byte count; it never logs the query string, headers, body, row values or client address, and `LOG_FORMAT=text` gives a human-readable line. `GET /metrics` exposes Prometheus text metrics for liveness, readiness, build information, requests by method and status, in-flight requests, a duration histogram, response bytes, process CPU and memory, and event-loop lag. `/healthz` and `/readyz` now report the version. `npm run deploy:diagnose` checks health, readiness, metrics and the browser entry point against `DEPLOY_URL` and prints a pass/fail report; it refuses credentials in the URL. `server/logger.cjs`, `server/metrics.cjs` and `server/diagnostics.cjs` hold the logic; `test/observability.test.ts` (9 tests) covers JSON and text log formats, request IDs, log fields, query-string omission, metric series, readiness failure, diagnostics, bad URLs, malformed HTTP and a failing logger. `npm run deploy:check` now checks 6 items including metrics and logs, and CI requests `/metrics` and runs the diagnostics inside the container. `docs/observability.md` maps all eight #112 capabilities and records the limits; ADR 0015 records the decisions.
- **Limitations PRD.** `docs/limitations-prd.md` is the central register of known product, integration, desktop, browser, deployment, security and observability limits, with stable IDs, impact, mitigation and source issue. `README.md`, `docs/issue-workflow.md`, `docs/enterprise-infrastructure.md`, `docs/desktop-application.md` and `docs/browser-analytics.md` link to it.

### Changed

- The deployment host reads `LOG_FORMAT` (`json` by default, `text` for people), echoes or generates `X-Request-Id` and exports `/metrics`; the container sets `LOG_FORMAT=json` and `STOPSIGNAL SIGTERM`.

## [2.42.0] — 2026-12-12

### Added

- **Optional deployment host and health checks.** `server/serve.cjs` serves the production browser build with `GET /healthz` (liveness) and `GET /readyz` (readiness), immutable caching for hashed assets, an SPA fallback for client routes, path-traversal rejection and `GET`/`HEAD` only. It has no data access or credentials. `npm run serve:dist` starts it on `127.0.0.1:8080`; `HOST`, `PORT` and `ASTERON_DIST` configure it. A multi-stage `Dockerfile` runs it as a non-root user with a container health check, and CI runs `npm run deploy:check`, builds the image and checks the running container. `test/deployServer.test.ts` (7 tests) covers health, readiness, static types, fallback, traversal, methods, `HEAD` and a missing bundle. `docs/enterprise-infrastructure.md` maps all twelve #113 integrations to their server-side prerequisites and records the limits; ADR 0014 records the decisions.

### Fixed

- **Uninstaller file association.** The NSIS uninstaller now removes the `.asteron` extension key and Explorer's `OpenWith` entries when they still point at Asteron. Before this change, uninstall left a broken association to a deleted executable. `build/installer.nsh` holds the cleanup.
- **Window state and recent list with a byte-order mark.** A hand-edited `window-state.json` or `recent-analyses.json` that starts with a UTF-8 BOM is now read instead of ignored. Tests cover both files.

## [2.41.0] — 2026-12-12

### Added

- **Desktop build information and recent analyses.** **Help → About Asteron** (`F1`) reports the installed version, platform, Electron, Chromium and Node versions, and marks the eight #114 desktop capabilities as built in, integration-backed or not installed. It replaces the hardcoded 2.27.0 text and focuses **Close** on open, with Escape to dismiss. The native **File → Open Recent** menu remembers up to eight analyses in the Electron profile, records opens and saves, removes a missing file when it is clicked, and offers **Clear recent analyses**. The shell also remembers window size, position and maximized state, and ignores a saved position that is no longer on any display. `electron/recentFiles.cjs`, `electron/windowState.cjs` and their tests cover parsing, deduplication, bounds and off-screen recovery. `npm run desktop:parity` now checks the recent menu, About with real mouse input and Escape, and the saved window state. `docs/desktop-application.md` maps the issue's eight capabilities and records the limits.

## [2.40.0] — 2026-12-10

### Added

- **Desktop and browser parity check.** `npm run desktop:parity` builds the production bundle and drives real Chromium mouse and keyboard input through the desktop shell against `test/fixtures/desktop-parity.asteron`: it opens a two-page document, unchecks a filter value, marks a bar, drills into a category and resets with the breadcrumb, runs a dashboard action button, opens Find with Ctrl+K and closes it with Escape, starts the guided tour and moves it with Next, then saves through the native File menu and reopens the file with its pages, filter and components intact. `electron/main.cjs` gains a `--parity` path that reports each step and exits non-zero on a failure; `docs/browser-analytics.md` maps issue #115's eight browser capabilities and records the browser checks and the remaining limits.
- **Embedded page link.** An embedded-page card now shows an **↗** link in its header that opens the same URL in a new tab, so a site that refuses framing still has a path. `docs/ui-customization.md`, ADR 0012 and the card header styles record it.

## [2.39.0] — 2026-12-10

### Added

- **Interface appearance.** **Appearance** in the title bar and **View → Appearance…** set a per-browser theme (light, dim workspace or high contrast), an accent color (teal, blue, violet, rose, amber or slate), a chart color scheme (default, color-blind-safe Okabe–Ito, warm or cool) and reduced motion. Settings persist under `asteron.appearance`, are validated against fixed lists, and never enter the analysis document. The dim theme keeps cards and side panels light so chart ink stays readable, and high contrast strengthens borders and the focus ring. `src/lib/appearance.ts`, `src/components/AppearanceDialog.tsx` and `test/appearance.test.ts` (6 tests) cover parsing, storage fallback, root attributes, swatches and palette switching.
- **Guided analytical interfaces.** **Guide** in the title bar and **View → Start guided tour** walk the pages in tab order. The bar shows the page title and its first text line, and Next, Previous, the left/right arrow keys and Escape control it. `src/lib/guide.ts`, `src/components/GuideBar.tsx` and `test/guide.test.ts` (4 tests) cover step notes, index lookup, clamping and progress.
- **Embedded pages.** The dashboard component dialog adds an **Embedded page** component. It stores only an http(s) URL, shows the host, and creates a sandboxed, no-referrer iframe only after the reader presses **Load embedded page**; credential and non-http(s) URLs are rejected. `src/lib/embed.ts` and `test/embed.test.ts` (3 tests) cover accepted URLs, rejected schemes and frame keys. `docs/ui-customization.md` maps all ten issue #117 capabilities to built-in or extension-backed behaviour, and ADR 0012 records the theme, guide and embed decisions.

## [2.38.0] — 2026-12-10

### Added

- **Local page template library.** **Templates** in the toolbar and **Insert → Page templates…** save a page's text, visualization specs and dashboard components under a name, then apply it as a new page on the current table. Templates store definitions only (no rows, filters, URLs or credentials), keep up to 30 entries in the browser, show missing columns before apply and skip visuals that cannot render. `src/lib/pageTemplates.ts`, `src/components/PageTemplatesDialog.tsx` and `test/pageTemplates.test.ts` (6 tests) cover validation, storage, column fit, new ids and component copy. ADR 0011 and `docs/reusable-content.md` map every reuse capability from issue #121, including the integration-backed Mods and central-library boundaries.

## [2.37.0] — 2026-12-10

### Added

- **Industry solutions catalog.** **Data source → Industry solutions** lists all 13 backlog industries in order. Twelve entries open a bundled synthetic sample and name the measures and workspace to use; healthcare opens the local file tab with a de-identified-data prerequisite because no patient data is bundled. No proprietary schema or industry model is claimed. `src/lib/industrySolutions.ts`, `src/components/Dialogs.tsx` and `test/industrySolutions.test.ts` (5 tests) cover the catalog, sample builds and the healthcare boundary. ADR 0010 records the decision; `docs/industry-solutions.md` maps each industry and its limits.

## [2.36.0] — 2026-12-09

### Added

- **Directional survey well path separation.** The Statistics panel detects survey tables (`Well`, `MD`, and either `TVD`/`Northing`/`Easting` or inclination/azimuth), groups stations by well and reports the shortest 3D distance between station-to-station segments. Supplied positions are used directly; otherwise TVD and plan coordinates are integrated with the minimum-curvature method. The section adds a plan view, closest-approach MD/TVD, 1,000 ft and 500 ft pair counts and a closest-pair table. The new **Well Survey Pad** sample has 4 wells, 14 stations and a 600 ft closest pair. `src/lib/wellPath.ts`, `src/components/WellPathSeparation.tsx` and `test/wellPath.test.ts` (10 tests) cover geometry, minimum curvature, supplied positions, thresholds and the sample. `docs/well-path-separation.md` documents inputs and limits.
- **Real-time visualization.** `docs/real-time-visualization.md` maps issue #74's charts, streaming line, KPI, trend, time-based monitoring and dashboards to the existing visuals, which now refresh from the live table. It records the reconnect, backpressure and stale-data behaviour verified for issue #73.

## [2.35.0] — 2026-12-09

### Added

- **Live URL polling.** An HTTP CSV or JSON source can now poll at 5 s, 15 s, 30 s, 1 min, 5 min or 15 min. Replace mode refreshes the table; **Append rows** adds new events with optional key de-duplication and a 50,000-row newest-first buffer. The status bar shows a live, stale, error, paused or manual badge, the last update age and failure count, with pause/resume, **Refresh now**, a 15-second request timeout and exponential retry backoff capped at two minutes. Default filters widen to include new rows until the user changes a filter. `src/lib/refresh.ts`, `src/App.tsx` and `test/refresh.test.ts` (11 tests) cover migration from minute-based documents, due and pause rules, backoff, freshness states, append/dedupe/cap and new columns. `docs/real-time-ingestion.md` maps issue #73's six capabilities and documents the transport, buffer and filter semantics.

## [2.34.0] — 2026-12-09

### Added

- **3D well spacing.** The energy workspace adds a **Well spacing (3D)** section over the current scope. It keeps the latest wellhead per well, projects the selected facility, formation or all wells to local kilometres, and reports pairwise surface, vertical and straight-line 3D distances, nearest neighbours, convex-hull area, acres per well and stacked wells. A drag-rotatable 3D view draws the wellheads, total depth and nearest-neighbour links; the pair table lists true distances. `src/lib/wellSpacing.ts`, `src/components/WellSpacing.tsx` and `test/wellSpacing.test.ts` (8 tests) cover wellhead extraction, distance identities, stacked wells, nearest selection, hull area, single-well guards and the deterministic sample. `docs/industrial-visualization.md` maps issue #72's six capabilities to the chart, Process, Energy, Map, Spatial and Production Line workspaces and documents the spacing method, display exaggeration and limits.

## [2.33.1] — 2026-12-09

### Fixed

- **Energy guess on imported field data.** A column named `Cost per kWh` could be chosen as the consumption measure because its name contains `kWh`, which produced tiny energy totals and a near-zero intensity. Tariff, cost and price columns are now excluded from the energy guess; the tariff selector still finds them. `src/lib/energy.ts`, `test/energy.test.ts` (9 tests).

## [2.33.0] — 2026-12-09

### Added

- **Energy analytics.** The Statistics panel adds an **Energy analytics** workspace over the current scope. It fits per-well exponential decline curves with R², latest-quarter gaps and status, next-12-month rates and cumulative oil; ranks underperforming wells by lost barrels per month with a stated check; summarises monthly energy, cost and kWh per barrel with facility shares and half-split consumption and intensity changes; reports drilling depth, rate of penetration, days, feet per day and days per 1,000 ft; and plots reservoir pressure against depth with formation summaries and gradients. Column selectors cover date, well, facility, formation, oil, gas, water, energy, tariff, depth, ROP, drilling days and reservoir pressure. `src/lib/energy.ts`, `src/components/EnergyAnalysis.tsx` and `test/energy.test.ts` (8 tests) cover column guessing, decline fits, well performance, opportunities, energy trends, drilling and reservoir summaries; `docs/energy-analytics.md` maps all ten capabilities, including time-series, sensor and spatial analysis, and documents methods, limits and verification.
- **Energy Field sample.** 20 wells across four basins over 24 months, with oil, gas and water rates, energy use and tariff, reservoir pressure, depth, rate of penetration, drilling days and coordinates, plus three underperformers and one outperformer, so the workspace opens on a complete example. `src/lib/data.ts`.

### Fixed

- **Coincident spatial points.** Nearest-neighbour distance, expected distance and density now count each unique coordinate once while still reporting row and coincident counts. Repeated monthly well rows no longer produce a zero-distance pattern, and the summary states how duplicates are handled. `src/lib/spatial.ts`, `src/components/SpatialAnalysis.tsx` and `test/spatial.test.ts`.
- **Energy workspace noise.** Datasets without oil, energy or well columns now show a compact empty state with a collapsed manual mapping section instead of thirteen visible selectors. `src/components/EnergyAnalysis.tsx`.

## [2.32.0] — 2026-12-08

### Added

- **Process engineering.** The Statistics panel adds a **Process engineering** workspace over the current scope. It profiles every numeric parameter (count, mean, SD, CV, p5–p95, drift over row order, lag-1 autocorrelation and robust outliers), compares one parameter across machines or shifts with standardised offsets and a one-way ANOVA, maps a machine-by-parameter operating-condition matrix with high/low offsets, finds robust deviations with per-group baselines, scans half-split stability shifts, and builds an observed operating window from the best-performing quarter with recommended directions, effect sizes and p10–p90 ranges. Column selectors cover grouping, parameter, response and maximise/minimise. `src/lib/process.ts`, `src/components/ProcessEngineering.tsx` and `test/process.test.ts` (10 tests) cover profiles, comparisons, conditions, deviations, shifts, optimisation and the fixture; `docs/process-engineering.md` maps all eleven capabilities, including the existing SPC and capability charts, and documents methods, limits and verification.
- **Process Line sample.** 480 readings across four machines with temperature, pressure, flow, speed, output and viscosity, plus a hot machine, a pressure offset, a temperature drift and three spikes, so the process workspace opens on a complete example. `src/lib/data.ts`.

### Fixed

- **Duplicate React key in the sampling histogram.** Bins that formatted to the same label produced duplicate keys and repeated console warnings; the bin index now keeps each rect unique. `src/components/SamplingAnalysis.tsx`.

## [2.31.0] — 2026-12-08

### Added

- **Reliability engineering.** The Statistics panel adds a **Reliability engineering** workspace over the current scope. It builds time-to-failure spells from a recorded duration column or from intervals between dated failures with a right-censored tail, then reports a maximum-likelihood Weibull fit (shape, scale, profile-likelihood 95% interval, mean/median/B10 life), an exponential fit compared by AIC, a Weibull probability plot with median ranks, Kaplan–Meier survival steps with Greenwood intervals and median survival, failure rates and MTBF per equipment, fleet reliability and expected failures at a chosen horizon, failure-pattern classification (wear-out, infant mortality, random, mixed) and a transparent risk-based maintenance ranking with bands and actions. Column selectors cover equipment, date, failure flag, time to failure, downtime/consequence and criticality. `src/lib/reliability.ts`, `src/components/ReliabilityAnalysis.tsx` and `test/reliability.test.ts` (17 tests) cover column guessing, spell building, censored fits, lifetime identities, patterns, survival, rates, prediction and risk; `docs/reliability-engineering.md` documents inputs, methods, limits and verification.
- **Pump Fleet Reliability sample.** Twelve pumps with 120 failure spells and 12 right-censored tails, run hours, downtime and criticality, so the reliability workspace opens on a complete time-to-failure example. `src/lib/data.ts`.

## [2.30.0] — 2026-12-08

### Added

- **Predictive maintenance.** The Statistics panel adds a **Predictive maintenance** workspace over the current scope. Column pickers choose the equipment, date, failure flag, downtime, condition measure and criticality columns (`Machine` preferred over `Line`; `1/0`, `yes/no` and worded failures all read). It reports equipment health (events, failures, MTBF, MTTR, availability, last failure, days since), a maintenance trend by month or ISO week with an earlier-versus-recent comparison, a fitted per-machine degradation trend with a chooseable degrading direction, robust median/MAD abnormal readings, condition bands against editable warning/critical limits seeded from the 90th/95th percentiles, a failure forecast from inter-failure intervals with due dates and confidence, and a transparent 0–100 maintenance priority score with bands and stated reasons. Interval extrapolation is labelled a heuristic; fitted failure models remain in Model development, Supervised and the model registry. `src/lib/maintenance.ts`, `src/components/MaintenanceAnalysis.tsx` and `test/maintenance.test.ts` cover column guessing, extraction, health metrics, trends, degradation, outliers, condition bands, forecasts and prioritisation; `docs/predictive-maintenance.md` documents methods, limits and verification.

### Fixed

- **Polyline shapefiles now load.** An ESRI polyline shapefile becomes a line layer instead of being refused, drawing as polylines on the map and feeding the industrial pipeline length and corridor analysis. Multi-part records become `MultiLineString`; Z/M variants read their XY geometry. `src/lib/shapefile.ts` and `test/shapefile.test.ts`.

## [2.29.0] — 2026-12-08

### Added

- **Industrial asset geography.** The Statistics panel adds an **Industrial assets** workspace over the current scope for well, facility, depot, distribution-centre and store tables. Column pickers select the asset id, asset type, status, last-activity date and measure, with names such as `Well`, `Asset Type`, `Status`, `Spud Date`, `Last Delivery` and `Gas MCF` guessed first. The register counts assets by type with measure totals and newest activity; **Site coverage** assigns every demand row to its nearest site by great-circle distance and reports the covered share inside a coverage radius, mean, median and p90 distance, per-site assigned/covered load and the farthest uncovered points; **Geographical asset monitoring** ages each asset from its last activity against an as-of day and flags anything past a stale threshold; **Pipeline network** reads visible line layers for segment lengths, network totals per layer and the assets inside a corridor width of the nearest segment. Reservoir geometry, pipeline flow and connectivity, routed distances and live asset feeds remain documented integration-backed prerequisites. `src/lib/industrialSpatial.ts`, `src/components/IndustrialSpatial.tsx` and `test/industrialSpatial.test.ts` cover column guessing, extraction, type counts, coverage assignment and load, monitoring ages, line lengths, point-to-segment distance and corridor assignment; `docs/industrial-spatial.md` and ADR 0009 document the methods, limits and boundary.
- **Line map layers.** Layers can now hold `LineString` and `MultiLineString` features alongside polygons: they load from GeoJSON, save and reopen with `.asteron` documents, draw as polylines on the map and extend chart bounds. Polygon analyses ignore lines and line analyses ignore polygons, so one layer can carry both. `src/lib/geo.ts`, `src/charts/MapChart.tsx` and `test/geo.test.ts`.
- **Distribution Network sample.** Ten distribution centres and 108 stores with asset type, status, weekly demand, last-delivery dates and coordinates — 118 rows for coverage, ageing and corridor analysis without an import.

## [2.28.0] — 2026-12-08

### Added

- **Spatial analytics.** The Statistics panel adds a local **Spatial analytics** workspace over the current scope. From a latitude and longitude column it reports point, unique-location and coincident-row counts, centroid, extent, bounding area, density and a Clark–Evans nearest-neighbour readout; a centre-and-radius **Location scope** filters every analysis below without touching the workspace's global filters. Square-kilometre **Grid grouping** cells, DBSCAN **Geographic hotspots**, a per-group **Layer comparison** of count, centroid, mean nearest distance, standard distance and measure mean, quadrant χ² balance and global Moran's I on a chosen measure provide distribution, comparison, clustering and pattern analysis. **Drill** on a grid cell, hotspot or map-layer feature scopes the detail tables, and **Mark these points** sends the drilled rows through the normal marking model. Visible GeoJSON/Shapefile feature layers loaded through **File → Map layers…** are tested point-in-polygon with matched, outside and per-feature counts; reference and hidden layers are ignored. Reservoir mapping, pipeline-network analysis, routed supply-chain distances and live asset topology are documented as integration-backed with their prerequisites rather than invented from a point table. `src/lib/spatial.ts`, `src/components/SpatialAnalysis.tsx`, `test/spatial.test.ts` and `test/spatial-perf.test.ts` cover coordinate extraction, haversine distances, extents, radius and rectangle filtering, distance bands, grid cells, DBSCAN, group comparison, quadrant balance, Moran's I, polygon holes, visible-layer summaries and a city-scale calculation run. `docs/spatial-analytics.md` and ADR 0008 document the methods, limits, verification steps and industry boundary.

## [2.27.0] — 2026-12-08

### Added

- **Multiple map layers.** A map can now draw up to 12 custom GeoJSON or local ESRI Shapefile feature layers together with the bundled US/world reference basemap. **File → Map layers…** provides per-layer visibility, fill, stroke and opacity, a feature/reference role that controls stacking, ordering and removal, plus a reference-basemap toggle with attribution. Layers save and reopen with `.asteron` documents (schema version 10), and older single-`mapLayer` documents migrate to one layer. Marker, heat and choropleth remain per-visualization data layers and can sit over the feature layers. `src/lib/geo.ts`, `src/charts/MapChart.tsx`, `src/components/MapLayersDialog.tsx`, `src/App.tsx` and `test/geo.test.ts`; `docs/map-layers.md` and ADR 0004 document the layer model and the integration-backed image/WMS boundary.
- **Monitoring runs in the model registry.** A registered model now has a **Record monitoring run** form for a row count, numeric metric values and a note. The new run becomes the latest run, so latest metrics and every monitoring rule evaluate it immediately; runs never store rows or credentials. `src/lib/modelRegistry.ts`, `src/components/ModelRegistry.tsx` and `test/modelRegistry.test.ts`; `docs/model-operations.md` and ADR 0007 document the record shape and scheduled-run boundary.

### Fixed

- A retired model version can no longer be approved. The registry disables approval and `approveModel` rejects it with a message to create a new version instead.

## [2.26.0] — 2026-12-07

### Added

- **Model registry and monitoring.** The Statistics panel adds a local registry for local recipes and service model references. Each entry records metadata (owner, description, tags), task, target, features, algorithm, metrics, parameters, a portable recipe or service model id, version, approval identity, monitoring rules and run history; rows, training data, endpoint credentials and bearer tokens are never stored. New version creates a draft in the same lineage, approval requires an approver, retirement keeps the version inspectable, and monitoring rules compare latest-run metrics with `>`, `>=`, `<` or `<=` thresholds. Local models register directly from the Model development recipe; service models register from the External analysis response when it returns a model id. `src/lib/modelRegistry.ts`, `src/components/ModelRegistry.tsx` and `test/modelRegistry.test.ts` cover creation, service references, lineage versions, approval, retirement, metadata, rules, storage and malformed entries. `docs/model-operations.md` and ADR 0007 document live scoring, scheduling prerequisites and the external policy boundary.

## [2.25.0] — 2026-12-07

### Added

- **External analysis service.** The Statistics panel adds an opt-in workspace for Python, R and enterprise R scripts on an operator-supplied analytical service. The endpoint must be HTTPS (loopback HTTP is allowed for local development), and the default payload is column metadata only; sample rows (25–250) and all filtered rows are separate explicit choices. A bearer token is held only in the panel's memory, a 30-second timeout applies, and the response is validated as columns, rows, logs, metrics and an optional model id. The panel includes Python/R/enterprise-R summary templates, a scikit-learn training/scoring template, reusable snippets stored as script text only, and a result table. `src/lib/analysisService.ts`, `src/lib/scriptLibrary.ts` and `src/components/ExternalAnalysis.tsx`; `test/analysisService.test.ts` covers endpoint validation, data scopes, request construction, bearer auth, response validation, failures and snippet storage. The contract and prerequisites are in `docs/analysis-service.md`; ADR 0006 records the decision. This is the server-side boundary for Python/R integration, external ML libraries and model execution through analytical services; no runtime is bundled and no row is sent automatically.

## [2.24.0] — 2026-12-07

### Added

- **Model development and evaluation.** The Statistics panel adds a model-development workspace for the current scope. It supports numeric regression and categorical classification with two to eight classes, so outcomes such as machine, shift, product, defect type or failure are modelled directly instead of being forced through a numeric threshold. Numeric features can be combined with calendar-derived features (year, month, day, weekday and trend) from a chosen date column. Every run reports a seeded holdout and k-fold cross-validation; classification reports accuracy, macro F1, log loss, a full confusion matrix and per-class precision, recall and F1, while regression reports RMSE, MAE and R². The workspace compares linear/logistic regression, CART trees and random forests, ranks feature importance, scores a future row with optional date parts, and produces a portable `asteron-model` recipe that can be copied or loaded to reproduce the configuration. `src/lib/modeldev.ts`, `src/components/ModelDevelopment.tsx` and `test/modeldev.test.ts` cover multiclass evaluation, calendar features, regression, scoring, recipe fields and class validation. Training and scoring remain local; deployment is documented as an authenticated external scoring boundary in ADR 0005.

### Changed

- The bundled Production Line sample now includes a real binary `Failure` field, and the equipment-failure preset targets it instead of proxying failure with high downtime. The sample has 18 columns.

## [2.23.0] — 2026-12-07

### Added

- **Predictive modelling.** The Statistics panel adds a Predictive modelling workspace with guided use cases for demand, equipment failure, product quality, operational performance, customer behaviour, production defects, future measurements and a custom model. Each preset selects an available numeric outcome and a task; where an outcome has no binary field, failure and defect risk are represented by thresholding downtime or defect rate. The selected model — linear/logistic regression, decision tree, random forest, gradient boosting, SVM or neural network — is trained on either a chronological holdout of the latest rows or a seeded random holdout, with the date column and test size explicit. The section reports actual-versus-predicted values, a future-holdout timeline for chronological runs, residuals, probability calibration for classification, Brier and log loss, bias, MAE, RMSE, MAPE or probability tolerance counts, the largest misses, error by a chosen segment, model parameters and a future-row scenario with a latest-row shortcut. `src/lib/predictive.ts` and `src/components/PredictiveModelling.tsx`; `test/predictive.test.ts` covers preset availability and targets, regression and classification error summaries, Brier/log loss, worst errors, segment errors and calibration. The supervised engine now supports chronological splitting and single-model training; `test/supervised.test.ts` covers both. All fitting, scoring and error analysis run locally; this remains the documented local-first exception to the server-side model-execution note.

## [2.22.0] — 2026-12-07

### Added

- **Supervised machine learning.** The Statistics panel adds a Supervised section for the current scope: choose a numeric outcome and up to eight ranked features, then train and compare six local model families on one seeded holdout — linear or logistic regression, a CART decision tree, a random forest, gradient boosting, a linear support vector machine and a one-hidden-layer neural network. Regression reports RMSE, MAE, R² and MAPE; binary classification thresholds the numeric outcome at a user threshold (the median by default) and reports accuracy, precision, recall, F1, AUC and a confusion matrix. Every model is trained on the same rows and scored on the same held-out rows, with a model comparison table, feature importances, held-out predictions, recorded parameters and a form that predicts a new row. Features are ranked by absolute Pearson correlation with the outcome and standardized before fitting. `src/lib/supervised.ts`; `test/supervised.test.ts` covers feature ranking, the deterministic split, exact linear recovery, all six regression and classification families, metrics and confusion totals, importances, reproducibility, prediction, missing-row handling and degenerate inputs. All training, evaluation and prediction run locally in the renderer; no rows leave the workspace. This is an explicit local-first exception to the server-side model-execution note in the capability issue: Asteron has no application server, and a future hosted deployment must move fitting behind an authenticated service without changing this result contract.

## [2.21.0] — 2026-12-07

### Added

- **Unsupervised machine learning.** The Statistics panel adds an Unsupervised section for the current scope: choose up to six numeric features, then cluster complete rows with seeded k-means++, agglomerative hierarchical clustering (Ward, complete, average or single linkage) or DBSCAN with an automatic epsilon based on the 85th percentile of min-points-neighbour distances. The section projects the rows on the first two principal components, colours them by cluster and marks DBSCAN noise; compares the three methods by cluster count, noise and silhouette; reports original-scale cluster profiles against the overall means and the two strongest distinguishing features per cluster; flags distance outliers, singleton clusters and noise; and lists the closest row pairs. Feature standardization, k, linkage, epsilon, minimum points and the seed are all explicit, and inertia, silhouette, PCA variance and model parameters are recorded. Hierarchical clustering uses a deterministic 300-row sample on larger inputs and then assigns every row to its nearest centroid; complete cases only. `src/lib/clustering.ts`; `test/clustering.test.ts` covers extraction, standardization, k-means reproducibility, all four linkages, deterministic sampling, DBSCAN noise and automatic epsilon, exact PCA recovery, silhouette, outlier and singleton detection, patterns, similarity and degenerate inputs. Everything runs locally; no rows leave the workspace.

## [2.20.0] — 2026-12-07

### Added

- **Time-series analytics.** The Statistics panel adds a Time series section for the current scope: choose a date column and numeric measure, bucket by day, week, month, quarter or year, and aggregate by sum, average, count, minimum or maximum with gaps carried through as zero for sums/counts and blank for averages/extrema. The section reports the latest value, change against the previous period and a year ago, best and worst periods, least-squares trend (slope and R²), additive seasonality with its strength, autocorrelation lags, and a trailing moving average on the chart. Trailing-window anomaly detection flags values beyond 2.5 standard deviations from the preceding periods. Forecasts are fitted locally with last value, last season, linear trend, trend plus seasonal index or additive Holt-Winters; a holdout comparison scores every method by RMSE, MAE and MAPE and marks the winner. `src/lib/timeseries.ts`; `test/timeseries.test.ts` covers bucketing and gap filling, ISO weeks, trend and moving averages, exact seasonal recovery, autocorrelation, anomalies, period comparisons, each forecaster, a hand-computed backtest and short-history edge cases. All calculations run on the current filtered rows in the workspace; no model service or data transfer is involved.

## [2.19.0] — 2026-12-06

### Added

- **Regression analysis.** The Statistics panel adds a regression workspace for the current scope: simple and multiple least squares with any numeric predictors, polynomial least squares through degree 6, exponential curve fitting for y = a·e^(b·x) with Gauss-Newton, and logistic regression for binary 0/1 outcomes with iteratively reweighted least squares. Each model reports estimated coefficients with standard errors, two-sided t or z statistics and p-values, R²/adjusted R² or McFadden's pseudo R², residual standard error or RMSE, the overall F or likelihood-ratio test, AIC and Durbin-Watson where defined. Diagnostics cover leverage, Cook's distance, influential rows and standardized residual outliers; the panel plots the fitted curve or actual-vs-fitted values and residuals against fitted values, summarises the residual quartiles, and predicts new responses with a 95% mean-response and prediction interval. `src/lib/regression.ts`; `test/regression.test.ts` checks hand-computed simple and multiple fits, exact polynomial and exponential recovery, the closed-form 2×2 logistic fit and score equations, intervals, diagnostics and degenerate inputs.

## [2.18.0] — 2026-12-06

### Added

- **Optional AI suggestions in Explore (OpenRouter).** The Explore panel accepts a user-supplied OpenRouter key and asks a model for additional exploration ideas. The key lives only in renderer memory (survives panel switches, cleared on reload or **Clear key**), is never written to storage, logs or an `.asteron` document, and is sent only to `openrouter.ai`. The request contains an aggregate-only profile — row/column counts, types, cardinality, missing counts, numeric summaries and common values for low-cardinality text columns; no rows and no high-cardinality identifiers. Suggestions are reviewable text and never change the analysis automatically. Default model `openrouter/free`. `src/lib/ai.ts`; `test/ai.test.ts` covers minimization, response parsing, error mapping and the request contract.

## [2.17.1] — 2026-12-06

### Fixed

- **Narrow-window layout.** At 760 px and below the side panel now stacks below the dashboard as a full-width bottom panel (capped at 45vh) with a horizontal authoring rail, instead of taking 100% of the flex row and squeezing the canvas to 16 px. Charts keep the full window width and render again in the default 730 px preview.

## [2.17.0] — 2026-12-06

### Added

- **Explore recommendations.** A new Explore side panel profiles the current filtered scope and ranks local, explainable suggestions: the strongest Pearson relationship, a group difference confirmed by one-way ANOVA, bar, line, cross-table, scatter and box charts that can be added to the active page in one click, missing-value and constant-column warnings, IQR outliers, strong skew and dominant categories. Categorical-only scopes fall back to a table of the rows in scope. Recommendations are deterministic and run entirely on the machine — no model call and no data leaves the workspace. `src/lib/explore.ts`; `test/explore.test.ts` covers ranking, chart specs, quality checks, the empty scope and the limit.

## [2.16.0] — 2026-12-06

### Added

- **Sampling analysis.** The Statistics panel adds a Sampling section for the active numeric column: a t-based confidence interval at 90%, 95% or 99%, the number of rows needed to reach a target margin of error (a normal start refined with the t critical value), and a percentile bootstrap distribution of the mean over 1,000 seeded resamples with its interval and a **Resample** action that advances the seed. The same methods cover the confidence intervals reported by the t-tests, completing the inferential-statistics scope alongside 2.15.0’s hypothesis tests. `src/lib/sampling.ts`; `test/sampling.test.ts` checks hand-computed intervals, that the planned size actually meets the half-width, monotonicity in margin and level, and bootstrap determinism.

## [2.15.0] — 2026-12-06

### Added

- **Statistical tests.** The Statistics panel now runs sixteen hypothesis tests on the active scope (all filtered rows, the marked selection or the unmarked remainder), each with a two-sided p-value at the 5% threshold, an effect size, confidence intervals where they apply and assumption notes:
  - one-sample, independent-samples (Welch by default, optionally pooled) and paired-samples t-tests;
  - one-way ANOVA and two-way ANOVA with a per-term F/df/p/partial-η² table (Type I sums of squares), plus MANOVA on Wilks’ Λ with Bartlett’s approximation;
  - chi-square goodness-of-fit (equal expected counts) and chi-square independence with Cramér’s V;
  - Mann-Whitney U, Wilcoxon signed-rank, Kruskal-Wallis H and Friedman tests, using exact null distributions for small untied samples and a tie- and continuity-corrected normal approximation otherwise;
  - Jarque-Bera and Anderson-Darling normality tests, Levene’s variance-homogeneity test (Brown-Forsythe medians) and a two-sample variance F-test.
  The panel preselects low-cardinality factors, caps factor tests at a workable number of groups with an actionable message, and explains the method beside every result. `src/lib/tests.ts` holds the pure calculations; `test/tests.test.ts` checks the t, F and chi-square distributions against published critical values and every test against a hand-computed example (29 tests).
- Categorical-only datasets keep the Statistics panel: the scope control moved above the numeric summary and the hypothesis tests render without numeric columns (chi-square goodness-of-fit and independence).

## [2.14.2] — 2026-12-05

### Fixed

- **Save analysis keeps its name.** The download is named from the dataset (`127-0-0-1.asteron`), not a random `.tmp` — the anchor is attached to the page so Chromium honours `download`. The name rule lives in `analysisFileName` and is unit-tested.

## [2.14.1] — 2026-12-05

### Added

- **Automation survives save and reopen.** The `.asteron` document (version 9) now stores the analysis schedule and its run history; a reopened document restores the interval and the recorded runs, while older documents open with a fresh manual schedule.

## [2.14.0] — 2026-12-05

### Added

- **Analytical automation.** The status bar schedules the analysis itself (`manual` / 1 / 5 / 15 / 30 min) with **Run analysis now**: a run refreshes the URL source when there is one, re-applies the recorded cleansing and transform steps, commits the resulting dataset and records `{rows, preparation steps, outcome, time}`. The last twenty runs are kept and the last run is shown; a failure records `failed · <message>`. Replaying preparation re-derives the data from the raw rows instead of stacking steps, so repeated runs stay idempotent.

## [2.13.1] — 2026-12-05

### Added

- **Visible Save analysis.** The status bar now offers **Save analysis** beside **Save report**, so the document can be written without the File menu or Ctrl+S, and a save/reopen can be checked in the browser. `?analysis=<url>` opens a saved document from a link.

## [2.13.0] — 2026-12-05

### Added

- **Saved reports and URL sources persist.** The `.asteron` document (version 8) now stores saved reports (name, page, interval, run history) and the URL source, so a reopened analysis keeps its recurring reports and can refresh its endpoint again. Older documents open with no reports and no URL source.

## [2.12.0] — 2026-12-05

### Added

- **Saved reports.** The status bar can save the active page as a named recurring report, run it on an interval (manual, 1, 5, 15 or 30 min) with **Run now**, and export the page's filtered rows as CSV. Each run is recorded — outcome, row count and time (`describeRun`) — and keeps the latest twenty runs, so an export is observable without changing the analysis.

## [2.11.0] — 2026-12-05

### Added

- **URL source automation.** A dataset loaded from an endpoint is remembered as a URL source; the status bar shows it with a refresh interval (manual only, or every 1/5/15/30 min) and a **Refresh now** button. A due refresh fetches the endpoint again and re-applies the recorded cleansing and transform steps, then reports the rows and steps re-applied (or the HTTP failure). Prefer an explicit action: with an interval set, the app also checks every 15 s.

## [2.10.1] — 2026-12-03

### Added

- **Phone-width dashboards.** Below 760 px the canvas becomes a single column, the menu bar wraps, the side panel spans the full width under the page, dialogs fit the viewport, field grids stack and the preview table scrolls sideways, so a KPI or visualization dashboard can be read and operated on a phone. Keyboard focus order is unchanged.

## [2.10.0] — 2026-12-03

### Added

- **Reference tables and append.** File → Add reference table… loads a second table into the analysis document (the Data panel lists it), and Transform data → Append table unions its rows into the prepared table by aligning columns by name, filling missing columns with blanks and promoting a column to text when the two tables disagree on its type. Reference tables save and reopen with the `.asteron` document, which completes the data-transformation scope (append datasets).

### Fixed

- **Month and year steps clamp to month end.** `2024-01-31` plus one month is `2024-02-29`, not `2024-03-02` (the bare `Date` overflow), and `2024-02-29` plus one year is `2025-02-28`.
- **Unpivoted value column keeps its type.** Unpivoting only numeric columns gives a numeric value column instead of text; a mixed set (number and date) gives text. `test/transform.test.ts` covers the clamp, the value type and append.

## [2.9.0] — 2026-12-03

### Added

- **Data transformation steps.** File → Transform data… builds a prepared table from ordered steps with a live row preview, never editing the source: rename a column, split by a delimiter, combine columns, create a conditional column, apply a mathematical transformation (round, absolute, floor, ceiling, add, subtract, multiply, divide), apply a string transformation (upper, lower, proper, trim, replace, substring), add or subtract days, months, years or hours from a date, group and aggregate rows, sort, pivot rows into columns, and unpivot columns into rows. Prepared names stay unique (`… (prepared 2)`), and every step is recorded on the dataset and rendered in Data → Lineage (`src/lib/transform.ts`, `src/components/TransformDataDialog.tsx`, `test/transform.test.ts`).

## [2.8.1] — 2026-12-03

### Fixed

- **Cleaning preview no longer mutates the source.** `applyCleanOps` copies the table's column objects before a type change, so previewing steps leaves the loaded dataset's column types and rows untouched (`test/clean.test.ts` asserts the source JSON is byte-identical and its `Amount` type stays `number`).
- **Repeated cleaning steps get unique column names.** A second date-part or outlier step names its new column `… (prepared 2)`, `… (prepared 3)` and so on instead of colliding, and the second step still reads the original source column (`Ship Date`).

## [2.8.0] — 2026-12-03

### Added

- **Data cleansing.** File → Clean data… applies steps to a copy of the table with a live row preview and an ordered step list: remove duplicate rows (by keys or every column), drop or fill missing values, filter invalid records, correct data types, standardize and replace text, remove columns and rows by value, harmonize categories, clean control characters, extract date parts and flag outliers by IQR or z-score. Each step is recorded on the dataset and appears in the lineage panel, so a prepared table explains how it was produced (`src/lib/clean.ts`, `src/components/CleanDataDialog.tsx`, `test/clean.test.ts`).
- **Desktop map-layer import.** The desktop File → Load map layer picker accepts GeoJSON and ESRI Shapefiles, and finds a `.shp`'s `.dbf` and `.prj` sidecars next to it, so the desktop client uses the same parser, name and error messages as the browser. `npm run desktop:smoke` imports `samples/coastal-zones.shp` through the real menu and checks the layer, its attributes and its source in the map footer.

## [2.7.9] — 2026-12-03

### Added

- **ESRI Shapefile map layers.** A `.shp` with its optional `.dbf` and `.prj` sidecars can be opened from the map-layer picker: polygon shapes become a map layer with the attribute table kept as feature properties, and point shapes become a data table with Latitude/Longitude so markers, filters, aggregation and marking apply. Only WGS84 coordinates are accepted; another projection is refused with its name and a reprojection instruction. `src/lib/shapefile.ts` parses the format without a dependency and `test/shapefile.test.ts` covers it with synthetic binary fixtures. ADR 0004 records the decision and documents WMS services as integration-backed.

## [2.7.8] — 2026-12-03

### Added

- **Manufacturing analytics.** A bundled `Production Line` sample (1,200 work orders over 12 weeks, 6 machines, 3 shifts) carries planned and actual units, defect counts and types, downtime, cycle time, yield, defect rate, efficiency, availability and OEE, with three authored pages — Production performance, Quality and Equipment & efficiency — that use the existing aggregation, bullet, waterfall, Pareto, heat map, box plot, trellis and cross-table renderers plus the Process tab p-chart. `docs/industry-manufacturing.md` records the assumptions and the capability mapping; `test/industry.test.ts` covers the dataset invariants and the authored roles.

## [2.7.7] — 2026-12-03

### Added

- **Alerts.** Threshold rules watch an aggregate — sum, average, minimum, maximum, median, distinct count or standard deviation — of a numeric measure, or the row count, over the filtered rows, and trigger when the value passes the threshold. `src/lib/alerts.ts` evaluates them, the Alerts panel edits and monitors them with a live value and status, and a rule that starts to trigger raises an in-app notification. Rules are document content: they travel with undo, bookmarks and saved analyses (`alerts` in the `.asteron` document, schema version 7), and a rule that watched a removed calculated column is dropped with it. Webhook, email and chat delivery are documented as integration-backed capabilities that need a connected service. See `docs/adr/0003-alerts.md`; `test/alerts.test.ts` covers the evaluation.
- **A fitted trend now follows Log X and Log Y.** A linear or quadratic fit on a log axis is computed on the transformed values, so the curve lands where the points are plotted; the exponential model is not offered on a log Y axis, where it is undefined, and the dialog resets it to linear.

### Changed

- Reference bands render from one ordered, clipped rectangle, and bar whiskers share one component; the value axis now also covers the error extents, so a whisker tip is no longer cut at the plot edge.

## [2.7.6] — 2026-12-03

### Added

- **Fitted curves and a fit annotation.** The scatter and bubble fit line can now be linear, quadratic or exponential. The fitted path is clipped to the plot and the chart annotates the fit type, R² and row count next to it. Fitting lives in `src/lib/fit.ts` and is covered by `test/fit.test.ts`.
- **Error bars on bar charts.** Non-stacked bars can show standard error, standard deviation or 95% confidence whiskers when the aggregation is average, so the bar is the mean the whisker describes. Widths come from `src/lib/variation.ts` and are covered by `test/fit.test.ts`. The option is disabled for stacked bars and non-average aggregations.
- ADR 0002 now covers how analytical overlays (reference marks, fitted curves, error bars) are carried by the visualization spec.

## [2.7.5] — 2026-12-03

### Added

- **Reference bands and reference markers.** Scatter and bubble charts, plus line and area charts for Y bands, can now shade a value range and pin a labelled X/Y point alongside the existing reference lines. Bands accept reversed ends, clip to the visible domain, follow log axes and carry their own label and color; markers are skipped when they fall outside the domain. Both are edited in the visualization dialog and stored in the document (`refBands`, `refMarkers`). See `docs/adr/0002-chart-annotations.md`.
- `test/annotations.test.ts` covers band ordering, domain clipping and marker inclusion.

### Changed

- `markProps` now owns pointer activation as well as keyboard activation, removing 22 duplicated click handlers and repeated modifier checks from the chart renderers. Table rows announce their leading cell values instead of "Row N", parallel-coordinate lines announce up to three axis values, and the focus-outline rules were consolidated.

## [2.7.4] — 2026-12-03

### Added

- **Keyboard marking on every visualization.** Bars, pie and donut slices, treemap cells, heat-map cells, box plots, map regions and markers, scatter points, network links and nodes, Gantt bars, bullets, KPI breakdowns, table rows and parallel-coordinate lines are now focusable, carry an `aria-label`, and mark with Enter or Space; Shift, Ctrl or Meta keep the mark additive. The shared helper lives in `src/charts/primitives.tsx` and is covered by `test/keyboard.test.ts`.
- Parallel coordinates can mark from the chart itself: clicking a line marks its row (a wider transparent stroke makes thin lines easy to hit), and each line is keyboard-operable. Previously the chart only reflected an existing marking.

## [2.7.3] — 2026-12-03

### Added

- **Choropleth map layer.** Maps gain a third layer beside markers and heat: each basemap region is shaded by an aggregated measure joined on a region column. USPS state codes match the bundled US geometry (`NY` reads as `New York`), a continuous legend states the measure's range, hovering names the region's aggregation and row count, and clicking a region marks its rows. The visualization dialog offers Markers, Heat and Choropleth and preselects a State-like column when Choropleth is chosen.
- **Probability and distribution analysis in the Statistics panel.** Normal, binomial, Poisson, exponential and Weibull probabilities report P(X ≤ x), P(X ≥ x) and the density or point mass. The active numeric column also gets a method-of-moments normal fit with a histogram, a kernel-density estimate and the fitted curve, a normal Q-Q plot, and a two-sample Kolmogorov–Smirnov comparison of the marked and unmarked distributions at the 5% critical value.

### Fixed

- Parallel-coordinates axes printed ranges as `k4–1311`; they now use compact formatting such as `4.03–1.3k`.

### Changed

- `applyFilters` builds its column conditions and expression filters in a single pass instead of filtering the entry list and mapping it again.

## [2.7.2] — 2026-12-03

### Changed

- `applyFilters` no longer needs a compound early return: expression entries are separated from column filters by a type guard, and the function returns early only when neither kind is present.

### Docs

- Added `docs/adr/0001-calculated-expressions.md`, recording why calculated columns, expression filters and the preparation panel share one evaluator, the alternatives considered and the migration path to the preparation graph.

## [2.7.1] — 2026-12-03

### Fixed

- The visualization dialog's validation memo ignored the drill-down order, so typing a valid order such as `Category > Sub-Category` left the "needs at least two known columns" error on screen and kept Apply disabled until some other field changed. The memo now depends on the drill text and the column list, and Apply unlocks as soon as the order parses.

## [2.7.0] — 2026-12-03

### Added

- **Filter by expression.** The filter panel has an Expression block that evaluates a formula per row (`[Sales] > 4000 and [Region] = "West"`) and filters the whole workspace with it. An invalid expression shows its parser error and filters nothing; applying one counts toward the active-filter badge and it travels with bookmarks and `.asteron` documents.
- **Paste a list into a category filter.** Values separated by commas, semicolons or newlines select the matching checkboxes, so a list from a spreadsheet can be applied at once.
- The filter panel now spells out how hierarchical categories are filtered: combine the parent and child columns (for example Category and Sub-Category) in the same panel.

### Fixed

- The Bookmarks and Parameters popovers opened partly outside the window when their toolbar buttons sat near the left or right edge, leaving their entries unclickable. Both are now measured on open and pinned inside the viewport, and they scroll when the window is short.

## [2.6.1] — 2026-12-03

### Fixed

- Dashboard component cards collapsed to their header (about 2 px) and overlapped the cards below, because the page grid sized their rows from a content-height flex body with a zero basis. Components now carry an explicit height (defaults: image 180 px, hyperlink 110 px, button 84 px, editable in the component dialog), so each card and every card after it lays out at its real size; components saved without a height use the defaults.

## [2.6.0] — 2026-12-03

### Added

- Dashboard components on any page: an image (a URL or a local file stored in the document), a hyperlink that opens in a new tab, and an action button. Buttons open a page, step to the next or previous page, open a side panel, clear the marking, reset all filters or set a document parameter. Components are authored from the toolbar, the Insert menu and Find, and persist in the `.asteron` document (schema version 6).
- Document parameters: name values in the new Parameters toolbar popover and reference them as `{{name}}` in page text, component titles, captions and button labels, so authored narrative follows the current values. Action buttons can set a parameter, and parameters travel with bookmarks and document undo/redo.
- `src/lib/dashboard.ts` with a Vitest suite covering token substitution, parameter upsert and normalization, page stepping with wraparound, action summaries, component validation (only `http(s)`, `mailto:` and `data:image:`/local targets) and defensive component reading.

### Changed

- The analysis document schema is now version 6. Version 5 documents open unchanged; pages simply have no components and no parameters until they are added.
- Titles, captions and button labels on dashboard components substitute document parameters in viewing mode.

## [2.5.3] — 2026-11-30

### Added

- What-if panel (toolbar, rail, View menu and side tab): adjust one numeric driver by a multiplier or offset, measure any numeric column with sum, average, count, minimum or maximum, and compare a base value with two scenarios as live cards. Optional breakdowns compare each category by base and scenario, and a threshold reports how many rows sit above it under each setting. Scenarios are projections over the filtered rows; the dataset, charts and saved analysis are untouched.
- `src/lib/scenario.ts` with eight tests covering driver-only adjustment, KPI adjustment, blank handling, every aggregation, threshold counts, grouped comparisons and delta signs.

## [2.5.2] — 2026-11-30

### Added

- u-charts in the Process panel: defects per unit with an optional exposure column and Poisson limits, alongside the existing p and c charts. Phase controls compute limits from a selected phase and list each phase's centre and limits; individual Nelson rules can be switched off without changing the chart. A distribution note calls out strong skew or lag-1 autocorrelation before signals are read.
- Missing-data overview in the Data panel: complete and incomplete row counts, the columns responsible, and a one-click action that marks every incomplete row for details and cross-visual comparison.
- Date-cadence profile for date columns: median interval, largest gap and the number of intervals beyond 1.5× the median, so irregular time series are visible before charting.
- `src/lib/profile.ts` coverage for the missing overview and date cadence, and `src/lib/spc.ts` coverage for u-charts and distribution diagnostics.

## [2.5.1] — 2026-11-30

### Added

- Attribute control charts in the Process panel: a p-chart of defect rate and a c-chart of defect counts for any classification column and value, with binomial or Poisson limits, subgroup summaries and Nelson rule signals. Attribute charts work even when a dataset has no numeric columns.
- Nelson rule signals are now reported for moving-range and subgroup-range charts, not just the centre chart.

### Fixed

- Missing values in the monitored column no longer compact the series: they keep their position, break moving ranges and subgroup formation, and are reported as omitted rows. Rule windows never span a gap, and the chart line breaks rather than joining across one.
- Specification limits are cleared when the monitored variable changes, so capability is not computed with another variable's limits.
- The Process panel renders for categorical-only datasets instead of reporting that there are no numeric columns.

## [2.5.0] — 2026-11-30

### Added

- Process control panel (Process tab, toolbar and View menu) for any numeric variable in the filtered scope: individuals (I-MR) and X-bar & R control charts with 3σ limits, moving-range and subgroup-range charts, optional specification limits, Cp/Cpk from the within-subgroup sigma, Pp/Ppk from the overall deviation, in-spec and defect rates, and a compact summary of Nelson rule 1–8 signals. Subgroups use the standard A2, D3 and D4 constants for n = 2–10 and report any trailing rows that do not form a complete subgroup.
- `src/lib/spc.ts` with a Vitest suite covering moving-range limits, X-bar/R constants, capability indices, one-sided specifications, degenerate sigma and rule summaries.

## [2.4.0] — 2026-11-30

### Added

- Marked-vs-unmarked comparison in details-on-demand: the share of filtered rows in the selection and a per-numeric-column table of marked and unmarked means, with row and sum details in each cell's tooltip.
- Statistics scope control: the whole panel — descriptive statistics, distributions, correlation matrix and ranked relationships — can run on all filtered rows, the marked selection or the unmarked remainder.
- A Clear marking action in details-on-demand, and additive selection (Shift, Ctrl or Cmd) now behaves the same in every chart, including bars, pies, treemaps, line charts, cross tables and summary tables.
- `src/lib/selection.ts` with a Vitest suite covering scope splitting and marked/unmarked summaries.

### Fixed

- Right and full outer joins keep their unmatched rows visible: the preview now shows left-only and right-only samples with their null cells, and applying or undoing a join restarts filters from the current table's extents instead of hiding blank-side rows behind stale selections.
- A right or full join on differently named keys writes the reference key into the left key column, so unmatched right rows keep the value they were matched on.
- Default range filters no longer treat missing numbers as zero, and default range and date filters keep rows with missing values until the filter is explicitly narrowed.

## [2.3.0] — 2026-11-29

### Added

- Drill-down hierarchies: any visualization can declare an ordered drill path (for example Category > Sub-Category > Product) and an on-click action. Clicking a mark narrows the rows and regroups the chart by the next level, with a breadcrumb bar to step back, jump to a level or reset, and a "deepest level" indicator.
- Drill-through: an on-click action that marks the clicked rows and opens the details-on-demand table for them.
- `src/lib/drill.ts` with a Vitest suite covering drill-path parsing, depth resolution, row filtering, clicked-value inference and stack limits.
- Keyed joins against a reference table, loaded by paste, file or JSON, with inner, left, right and full outer join types, key normalization (case, whitespace and numeric/string forms), duplicate-key expansion, column-name suffixing and a live preview of result rows and match statistics.
- `src/lib/join.ts` with a Vitest suite covering every join type, unmatched sides, key normalization, duplicate keys, name clashes and differently named keys.
- Every join is applied through the document history, so it can be undone, and the joined table keeps the existing pages.

## [2.2.0] — 2026-11-29

### Added

- Statistics panel: descriptive statistics for any numeric column of the filtered selection — count, missing, sum, mean, median, mode, minimum, maximum, range, quartiles, interquartile range, sample variance, standard deviation, standard error, skewness and kurtosis.
- Frequency distribution and cumulative distribution view for the selected column.
- Pearson correlation matrix with ranked strongest relationships, computed per column pair on rows where both values are present.
- `src/lib/stats.ts` with a Vitest suite covering central tendency, percentile interpolation, sample variance, moment skewness and kurtosis, bimodal detection, distribution bins and correlation edge cases.
- Data profiling in the Data panel: dataset quality score, empty cells, duplicate records, and expandable per-column detail with distinct counts, mean/median, quartiles, IQR outliers, strongest linear relationship and a binned distribution.
- Preparation lineage: an ordered source → calculated-column → filter view derived from the analysis document, so the stored formulas are the reproducible history.
- `src/lib/profile.ts` and `src/lib/lineage.ts` with their own Vitest suites.
- Standard deviation and variance aggregations, selectable in the visualization dialog and applied consistently by charts, pivot cross tables, KPI/gauge/bullet cards and maps.
- Summary tables now include a per-group standard deviation column.
- Window and over-expression functions in the formula engine: `RUNNINGSUM`, `RUNNINGAVG`, `MOVINGAVG`, `RANK`, `PCTOFTOTAL`, `LAG` and `LEAD`, usable in calculated columns alongside ordinary expressions.

### Changed

- Relicensed the project from MIT to the **GNU Affero General Public License v3.0 or later** so distributed or hosted derivatives must publish their source.
- Removed third-party product names and trademark disclaimers from the documentation and the in-app About text.
- Version bumped to 2.2.0.

## [2.1.0] — 2026-11-29

### Added

- Beeswarm and Gantt visualizations, completing the ten core visualization types and bringing the catalog to 29 charts.
- Vitest regression suite covering formulas, CSV/TSV/JSON parsing, aggregation and pivots, filters, bundled analyses, trellis grouping, Gantt scheduling and beeswarm layout.
- CI now runs the test suite before the production build.

### Changed

- Trellis panel grouping moved into a reusable, tested helper.
- Updated project documentation to 2.1.0.

## [2.0.0] — 2026-11-29

### Added

- Pareto chart with ranked contributions and a cumulative percentage line.
- Donut chart with a center total for part-to-whole analysis.
- Repository governance: contribution guide, code of conduct, security policy, roadmap, issue templates, PR template and CI build.
- Structured 19-section capability inventory (`docs/features.json`) with a generated Markdown mirror and idempotent GitHub issue synchronization.
- `docs/architecture.md` and `docs/issue-workflow.md`.

### Changed

- Renamed the project and application to **Asteron**.
- New native analysis format: `.asteron`. Earlier `.dxp` documents still open for migration; saving writes `.asteron`.
- Updated Electron application id, window title, installer name, file association and desktop smoke checks.
- Replaced the README with project documentation focused on the open-source roadmap and current capability status.
- Standardized repository, homepage, issue and keyword metadata on `Nexoxa/Asteron`.

### Removed

- Repository screenshots showing the previous product branding.

## [1.1.0] — 2026-11-28

### Added

- 25 visualization types, including maps, 3D charts, trellises and cross tables.
- Multi-page dashboards, text areas, bookmarks, undo/redo, Find and editing/viewing modes.
- Calculated columns, global filters, cross-visual marking and details-on-demand.
- Electron desktop shell with native file dialogs, Windows installer and `.dxp` file association.
- Bundled offline map geometry and synthetic sample analyses.

[Unreleased]: https://github.com/Nexoxa/Asteron/compare/v2.15.0...HEAD
[2.16.0]: https://github.com/Nexoxa/Asteron/releases/tag/v2.16.0
[2.15.0]: https://github.com/Nexoxa/Asteron/releases/tag/v2.15.0
[2.2.0]: https://github.com/Nexoxa/Asteron/releases/tag/v2.2.0
[2.1.0]: https://github.com/Nexoxa/Asteron/releases/tag/v2.1.0
[2.0.0]: https://github.com/Nexoxa/Asteron/releases/tag/v2.0.0
[1.1.0]: https://github.com/Nexoxa/Asteron/releases/tag/v1.1.0

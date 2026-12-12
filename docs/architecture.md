# Asteron architecture

Asteron is a local-first analytical workspace. The browser and Electron builds share one React application; the desktop shell adds native file access and OS integration without moving analytical logic into the main process.

## Design constraints

1. **The document is the product.** An `.asteron` file must contain everything needed to reopen an analysis, without a server or hidden database.
2. **Data does not leave the machine by default.** Network access happens only after an explicit user action, such as fetching a URL.
3. **Visualizations are replaceable.** Every chart implements the same props contract and is registered in one catalog.
4. **Every interaction composes.** Filtering, marking and page layout operate on shared state, not chart-local state.
5. **No proprietary assets or formats are required.** Bundled map geometry is public domain, samples are synthetic, and the document schema is plain JSON.

## Runtime layers

```
┌───────────────────────────────────────────────────────────────┐
│ Electron main process                                          │
│  menus · native open/save · single instance · window security  │
├───────────────────────────────────────────────────────────────┤
│ Preload bridge (contextBridge, typed calls only)               │
├───────────────────────────────────────────────────────────────┤
│ React renderer                                                 │
│                                                                │
│  App state ── pages ── visual specs ── filters ── marking      │
│      │                                                         │
│      ├── selectors: applyFilters, aggregation, formulas        │
│      ├── chart registry: 29 renderers + shared primitives       │
│      ├── panels: filters / data / details / alerts / dialogs   │
│      └── persistence: .asteron JSON (schema version 5)          │
└───────────────────────────────────────────────────────────────┘
```

The renderer is the trust boundary for imported data. Electron runs with `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`; the preload exposes a small, explicit API (`window.desktop`) rather than Node primitives.

## Data model

```ts
type Column = { name: string; type: 'number' | 'string' | 'date'; calculated?: boolean; formula?: string };
type Dataset = { name: string; columns: Column[]; rows: Row[] };
type Page = { id: string; title: string; text: string; vizzes: VizSpec[] };
```

- Rows are plain objects keyed by column name.
- Filtered rows are derived, not mutated. Charts receive the filtered set plus the global marked row-id set.
- `__id` is assigned to imported rows and used for cross-visual marking and details-on-demand.
- Filter state is a column-keyed map of range, value-list or date filters.
- A calculated column stores its formula alongside its values so the analysis explains how it was produced.

Current limitations are intentional and tracked in [`docs/limitations-prd.md`](limitations-prd.md): one prepared table plus reference tables, in-memory rows, no database or push-stream connectors, and no server-side query pushdown. Formulas support row and window functions, but not grouped aggregation inside one expression.

## Import pipeline

```
File / paste / URL / sample
        │
        ▼
parser (CSV/TSV/JSON)  →  column inference  →  Dataset
        │
        ▼
default filters  →  derived filtered rows  →  visuals
```

- CSV parsing handles quoted fields, embedded newlines and escaped quotes.
- JSON import accepts an array of records or an object containing an array.
- Types are inferred from present values; dates are normalized to `YYYY-MM-DD` where recognized.
- URL import is an explicit CORS-bound fetch from the renderer.
- Map layers are GeoJSON or ESRI Shapefiles parsed into normalized features and bounds; bundled US/world geometry stays local. Up to 12 local layers are drawn together with the optional reference basemap, each with visibility, fill, stroke, opacity and a feature/reference role. Shapefiles must be WGS84, and point shapefiles load as data with Latitude/Longitude. See `docs/map-layers.md` for data, image and WMS boundaries.

Planned connectors will add a server-side boundary and must not ship credentials in the renderer.

## Formula engine

`src/lib/formula.ts` implements a small lexer, recursive-descent parser and evaluator.

- Column references use `[Column Name]` and support spaces.
- Expressions support arithmetic, comparison, boolean logic, `IF`, `COALESCE`, text, numeric and basic date functions.
- `computeFormula` validates referenced columns, evaluates every row, infers the result type and returns a structured error with a character position.
- Calculated columns are appended to the dataset and can be used by filters and visuals like any other column.

Planned expression work includes aggregates, window/`OVER` frames, ranking, cumulative calculations and expression-based filtering.

## Hypothesis tests

`src/lib/tests.ts` holds the test calculations and the distribution functions they need, separate from the Statistics panel that renders them.

- Student t, F and chi-square probabilities come from regularized incomplete beta and gamma functions; critical t values are found by inverting the t CDF.
- t-tests, one-way and two-way ANOVA, MANOVA, chi-square tests, rank tests, normality tests and variance-homogeneity tests return a common `TestOutcome` with the statistic, degrees of freedom, two-sided p-value, effect size, a plain-language summary and assumption notes.
- Two-sided p-values use exact null distributions for small untied Mann-Whitney and Wilcoxon samples, and continuity-corrected normal approximations otherwise. Two-way ANOVA uses Type I sums of squares in the order A, B, A×B; MANOVA uses Wilks’ Λ with Bartlett’s approximation.
- `test/tests.test.ts` checks the distributions against published critical values and every test against hand-computed examples.

`src/lib/sampling.ts` covers sampling analysis: the t-based confidence interval for a mean, the sample size needed for a target margin (normal approximation refined with the t critical value), and a percentile bootstrap of the mean. The bootstrap uses a seeded mulberry32 generator, so the same values, level and seed reproduce the same resampled means; `test/sampling.test.ts` covers the hand-computed interval, the achieved half-width at the planned size and determinism.

`src/lib/regression.ts` fits the regression workspace. Ordinary least squares covers simple, multiple and polynomial models and returns coefficients, standard errors, t statistics and intervals, R², adjusted R², the overall F test, AIC and Durbin-Watson. Exponential regression fits y = a·e^(b·x) by Gauss-Newton from a log-linear start, and logistic regression uses iteratively reweighted least squares with McFadden's pseudo R² and a likelihood-ratio test. Complete cases are used throughout, so a row enters only when the outcome and every predictor are finite. Leverage, Cook's distance and standardized residuals drive the diagnostics; the same coefficient covariance supplies confidence intervals for the mean response and prediction intervals for new rows. `test/regression.test.ts` checks hand-computed simple and multiple fits, exact polynomial and exponential recovery, the closed-form 2×2 logistic fit and score equations, prediction intervals, diagnostics and degenerate inputs.

`src/lib/clustering.ts` covers unsupervised learning. Complete rows are extracted for up to six numeric features and optionally standardized by the sample standard deviation. K-means uses a seeded k-means++ start and Lloyd iterations with empty-cluster re-seeding; agglomerative clustering scans Ward, complete, average or single linkage over a deterministic 300-row sample on large inputs and assigns every row to the final centroids; DBSCAN builds radius neighbourhoods and starts epsilon at the 85th percentile of min-points-neighbour distances. PCA is a Jacobi eigen-decomposition of the feature covariance, silhouette compares each row with its own and the nearest other cluster, distance outliers use a robust z above 5 or singleton clusters, and nearest-neighbour pairs provide similarity. Labels are ordered by size for stable colours. `test/clustering.test.ts` covers extraction, standardization, deterministic k-means, every linkage, sampling, DBSCAN noise and automatic epsilon, exact PCA recovery, silhouette, outliers, patterns and similarity. Nothing leaves the renderer.

`src/lib/supervised.ts` covers supervised learning. A task is either regression on a numeric outcome or binary classification after thresholding that outcome at a chosen value (the median by default). Complete rows are extracted for the selected features, ranked by absolute Pearson correlation with the outcome, standardized, and split once with a seeded shuffle or, when a date column is declared, a chronological holdout so every model sees the same training and held-out rows. Linear regression solves the normal equations with an intercept; logistic regression uses gradient descent; CART trees split on variance or Gini impurity; random forests bootstrap rows and features; gradient boosting fits shallow trees to residuals; the support vector machine is a linear hinge or epsilon-insensitive model; and the neural network is one tanh hidden layer trained by gradient descent. Regression is scored by RMSE, MAE, R² and MAPE; classification by accuracy, precision, recall, F1 and AUC with a confusion matrix. The run returns per-model predictions, importances, parameters, a comparison and a best model, and `predict` accepts raw feature values for a new row. `test/supervised.test.ts` covers ranking, random and chronological splits, exact linear recovery, every model family, single-model selection, metrics, reproducibility, prediction, missing rows and degenerate inputs.

`src/lib/predictive.ts` turns those scored rows into a predictive-modelling workflow. Guided presets map the current numeric columns to demand, equipment-failure, quality, operational-performance, customer-behaviour, production-defect and future-measurement outcomes; the selected model is trained on a chronological holdout by default when the data has a date column, otherwise a seeded random holdout. Actual-versus-predicted errors cover signed bias, MAE, RMSE, MAPE, probability tolerance counts, Brier score and log loss; segment analysis groups the same errors by a categorical column; and calibration bins compare predicted probabilities with observed outcomes. `test/predictive.test.ts` covers presets, regression and classification error summaries, worst errors, segment aggregation and calibration. `src/components/PredictiveModelling.tsx` renders the same flows and a future-row scenario. Nothing leaves the renderer.

`src/lib/modeldev.ts` provides the model-development workspace. It extracts complete rows for a numeric or categorical outcome (two to eight classes), optional numeric features and optional calendar parts (year, month, day, weekday and a trend index). Features are standardized, then a seeded holdout and k-fold cross-validation are scored. Regression supports linear least squares, CART trees and random forests; classification supports multinomial logistic regression, CART trees and random forests with a full confusion matrix and per-class precision, recall and F1. The result carries feature importance, predictions, fold results, a future-row scorer and a portable `asteron-model` recipe. `test/modeldev.test.ts` covers multiclass evaluation, calendar features, regression, scoring and class validation. Training and scoring stay local; recipe deployment is an explicit integration boundary with an authenticated external scoring service, as recorded in ADR 0005.

`src/lib/analysisService.ts` and `src/components/ExternalAnalysis.tsx` add the opt-in analytical-service boundary. The operator supplies an HTTPS endpoint (loopback HTTP is allowed for development), a Python/R/enterprise-R runtime, a script and a data scope. The default scope sends column metadata only; sample rows (25–250) and all filtered rows are explicit choices. The client validates the endpoint, rejects credentials in the URL, applies a 30-second timeout, sends an optional bearer token held only in component memory, and validates returned columns, rows, logs, metrics and model id. `src/lib/scriptLibrary.ts` stores reusable snippets as script text only; credentials and data never enter storage. The request/response contract and prerequisites are in `docs/analysis-service.md`; ADR 0006 records the decision. This provides integration-backed Python, R, enterprise R, external ML and server-side model execution without bundling a runtime or moving data automatically.

`src/lib/modelRegistry.ts` and `src/components/ModelRegistry.tsx` add model operations on top of local recipes and service references. A registry entry records name, owner, description, tags, task, target, features, algorithm, metrics, parameters, a portable recipe or service model id, version, status, approval identity, monitoring rules and run history. Entries never include rows, training data, endpoint credentials or bearer tokens. Versioning creates a new draft in the same lineage, approval requires an approver and retirement keeps the version inspectable. Operators record monitoring runs with a row count, numeric metrics and a note; the newest run supplies the latest metrics and every rule evaluates it immediately. Monitoring rules compare latest-run numeric metrics with `>`, `>=`, `<` and `<=` thresholds and show flagged, within-rule or not-evaluated status. Retired versions cannot be approved. Storage is local (`asteron.model-registry`); a hosted deployment can mirror the same shape behind its catalog. Scheduled evaluation and alert delivery are external prerequisites, documented in `docs/model-operations.md`; ADR 0007 records the decision.

Model execution is deliberately local. This is an explicit exception to the server-side execution note in the 7.1 capability template: Asteron has no application server, the renderer is the trust boundary, and no row, parameter set or model leaves the device. A future hosted deployment must move fitting behind an authenticated endpoint and keep the same scored-output contract.

`src/lib/timeseries.ts` covers time-series analysis. Rows are bucketed into an evenly spaced day, ISO-week, month, quarter or year series with the chosen aggregation, and gaps are filled so elapsed time is explicit. Trend is least squares over the period index; seasonality is an additive monthly, quarterly or weekday index after detrending, with its share of detrended variance; autocorrelation is computed on overlapping pairs. Forecasts are local and deterministic — last value, seasonal last, linear trend, trend plus season and additive Holt-Winters — and `backtest` holds out the final periods to score RMSE, MAE and MAPE before the UI marks the best method. Anomalies compare each value with the trailing window and fall back to the series spread when that window is flat. Nothing leaves the renderer; `test/timeseries.test.ts` covers bucketing, trend, seasonal recovery, lags, anomalies, comparisons, every forecaster and a hand-computed backtest.

## Exploration recommendations

`src/lib/explore.ts` turns a column profile into ranked, explainable suggestions for the current filtered rows. It is deliberately local and deterministic: there is no model call and no data leaves the workspace.

- Chart suggestions carry a `VizSpec` without an id, so the Explore panel can add them to the active page through the same save path as authored visualizations.
- Relationships use Pearson correlation; group differences reuse the one-way ANOVA from `tests.ts`; outliers use the 1.5×IQR rule; skewness, missing counts, cardinality and dominant-category share describe data quality and shape.
- `test/explore.test.ts` covers ranking, chart specs, quality checks, categorical-only scopes, the empty scope and the limit.

### Optional model suggestions

The Explore panel can call OpenRouter with a user-supplied key. There is no server and no stored credential: the key lives in React state, is cleared on reload and is sent only to `openrouter.ai`.

- `buildDatasetProfile` is the privacy boundary. It serializes aggregate statistics only; high-cardinality text values are dropped, and no row is ever included.
- `requestAiSuggestions` takes an injectable `fetch`, so the request contract is unit-tested without network access.
- `parseAiSuggestions` accepts strict JSON, fenced JSON and a bare array, then caps the result at five reviewable suggestions. Errors map to actionable messages for 401/402/429, timeouts and malformed output.
- Suggestions are text only; nothing is applied to the analysis without the user acting on it.

## Visualization layer

All charts implement `ChartProps`:

```ts
type ChartProps = {
  rows: Row[]; columns: Column[]; spec: VizSpec;
  marked: Set<number>; onMark(ids: number[], additive: boolean): void;
  width: number; height: number; mapLayer?: MapLayer | null;
  mapLayers?: MapLayer[]; showBasemap?: boolean;
};
```

`src/charts/registry.tsx` maps each `VizType` to a renderer and declares the roles (`x`, `y`, `colorBy`, `sizeBy`, `panelBy`) shown by the properties dialog. This is the seam for a future public Mods SDK: a packaged visualization should be able to declare metadata, receive the same props and register without modifying the workspace shell.

Interaction conventions:

- Click marks the rows represented by a bar, slice, point or category; marking is intentionally not a filter.
- Charts dim non-marked marks when a marking exists.
- Empty results render an explicit empty state, not a broken axis.
- Numeric color columns use a continuous ramp; categorical columns use the shared palette.

## Persistence

`File → Save` serializes:

```json
{
  "app": "asteron",
  "version": 10,
  "savedAt": "2026-11-29T00:00:00.000Z",
  "dataset": { "name": "...", "columns": [], "rows": [] },
  "pages": [],
  "filters": {},
  "mapLayer": null,
  "mapLayers": [],
  "showMapBasemap": true,
  "bookmarks": [],
  "alerts": []
}
```

There is no hidden state. Opening a document restores the dataset, pages, filters, map layers (including visibility and styling), the reference-basemap toggle, bookmarks and alerts; an older document's single `mapLayer` becomes one layer. Bookmarks additionally capture a point-in-time page/filter/marking snapshot. Earlier `.dxp` documents are accepted on open and saved as `.asteron`.

Schema changes must be additive where possible. When a field is removed or semantics change, increment `version` and add a migration in the open path. Do not silently reinterpret old documents.

## Optional deployment host

`server/serve.cjs` serves the production browser build for an enterprise host.
It exposes `GET /healthz` (liveness), `GET /readyz` (readiness) and
`GET /metrics` (Prometheus text), serves hashed assets with immutable caching,
falls back to `index.html` for client routes, rejects path traversal and accepts
only `GET` and `HEAD`. It writes one-line JSON request logs to stdout with an
`X-Request-Id`, but no query string, header, body, row value or client address.
`ASTERON_ENV` labels the environment in health and metrics. The browser build
has a read-only **Help → Deployment status** view over the health and metrics
endpoints. It has no data access, credentials or analysis. The multi-stage `Dockerfile`
runs it as a non-root user with a container health check, and CI runs the
deployment check, builds the image, checks the running container and runs the
diagnostics command. Cloud, directory, database, warehouse, lake, object-store
and enterprise-application integrations remain documented server-side
boundaries; see `docs/enterprise-infrastructure.md`,
`docs/observability.md` and `docs/system-administration.md`.

## Native desktop boundary

`electron/main.cjs` owns:

- Application menu and accelerators (`Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+E`, `F1`).
- Native open/save dialogs and extension enforcement.
- A machine-local recent-analysis list (up to eight paths) and remembered window size, position and maximized state, both in `userData` and never in the document.
- The About dialog's installed version, platform and Electron/Chromium/Node facts, exposed over one read-only IPC call.
- Single-instance lock, second-instance file opens and macOS `open-file`.
- Navigation lockdown: external HTTP(S) links open in the system browser; in-app navigation is restricted.
- Permission denial for renderer permission requests.
- A smoke-test path used by `npm run desktop:smoke`.
- A parity path used by `npm run desktop:parity`, which drives real mouse and
  keyboard input over the synthetic fixture and checks filters, marking,
  drill-down, dashboard components, Find and native save/reopen.

The renderer never receives filesystem paths for writes; it sends validated string content and a suggested name over IPC.

## Security posture

- Imported cell text is rendered through React escaping; there is no `dangerouslySetInnerHTML` for data.
- Remote URL fetches are explicit and CORS-constrained; no background sync.
- No telemetry, analytics or account system.
- Clipboard, file and URL inputs are treated as untrusted.
- Electron renderer sandbox and navigation allowlist are part of the contract.

See [SECURITY.md](../SECURITY.md) for reporting and threat-model details.

## Extension roadmap

1. **Preparation graph**: editable steps with preview and lineage, replacing one-shot calculated columns.
2. **Connector boundary**: server-side connection service, credential references and schema discovery.
3. **Mods SDK**: explicit manifest, sandboxed component loading and a stable theme/interaction API.
4. **Platform API**: versioned analysis, library and job endpoints with OIDC-based access.
5. **Data functions**: declared inputs/outputs, isolated execution and model metadata.

Each of these changes needs an ADR under `docs/adr/` before implementation. The architecture will favor boring, inspectable mechanisms over hidden magic.

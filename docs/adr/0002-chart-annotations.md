# ADR 0002 — Chart annotations live in the visualization spec

- Status: accepted
- Date: 2026-12-03
- Related: issue #119 (Advanced analytical elements), `src/charts/ReferenceMarks.tsx`, `src/lib/annotations.ts`, `src/lib/fit.ts`, `src/lib/variation.ts`

## Context

Thresholds, target ranges and pinned points are analysis content, not chart decoration: they belong to the saved document, travel with bookmarks and undo/redo, and must survive a reload. They also need the chart's own scales and domains, including log axes, which are computed inside each renderer.

Three shapes cover the current scope: a line at one value on an axis, a shaded band between two values, and a labelled marker at an X/Y coordinate. Different chart types accept different subsets — a categorical X axis cannot take a numeric X line or band, and a marker needs two numeric axes.

## Decision

Annotations are optional arrays on `VizSpec`: `refLines`, `refBands`, `refMarkers`. Each entry carries its own `id`, values, optional label and optional color.

1. **One renderer.** `ReferenceMarks` receives pixel scales, plot rectangle, domains and the log flags, then draws the supported subset. Renderers only pass what they can project: line/area pass a Y scale; scatter/bubble pass both scales.
2. **Domain clipping is shared and unit-tested.** `src/lib/annotations.ts` orders band ends (high-to-low input is accepted) and clips a band to the visible domain; markers outside the domain are skipped. Log domains are converted back to raw values before clipping so the chart's own scale remains the single source of positioning.
3. **Editors sit with the visualization.** The visualization dialog edits lines, bands and markers next to the chart's data roles, validates numeric ends, and drops entries a newly chosen chart type cannot render.
4. **Derived overlays follow the same rule.** A fitted curve is `fit` (`linear`/`quadratic`/`exponential`) on the spec and is computed from the visible rows; its R² and row count are the statistical annotation. Error bars are `errorBars` (`se`/`sd`/`ci`) and only apply when the bar itself is the mean, so the whisker describes the value it is drawn around. Neither option stores derived numbers, so filters, marking and resizing stay consistent.
5. **The document stays backward compatible.** All fields are optional; a document without them loads unchanged, and unknown fields are not invented on save.

## Alternatives considered

- **Global page annotations positioned in pixels.** They would not follow filters, resizing or log axes, and would be meaningless after a data source change.
- **Per-chart switches with hard-coded thresholds.** Would not survive save/reload as analysis content and could not be labelled per document.
- **A generic annotation plugin layer.** Too much machinery for three shapes that every current renderer can draw with a scale and a plot rectangle.

## Consequences

- Annotations and derived overlays are inspectable JSON and behave like any other spec field for undo, bookmarks and duplication.
- The supported subset is explicit per chart type; adding a renderer means deciding which annotations it can project rather than inheriting an inconsistent set.
- Interactive annotations (dragging a threshold on the chart) are not covered; they would edit the same spec fields and do not require a schema change.

# ADR 0008 — Spatial analytics run locally on points in WGS84

- Status: accepted
- Date: 2026-12-08
- Related: issue #64 (Spatial analytics), `src/lib/spatial.ts`, `src/components/SpatialAnalysis.tsx`, `docs/spatial-analytics.md`, ADR 0004

## Context

The backlog asks for location filtering, geographic grouping, distribution and
pattern analysis, clustering, point-based analysis, comparisons, drill-down and
multilayer analysis. It also lists specialised industry workflows such as
reservoir mapping, pipeline networks and routed supply chains.

Asteron already renders an offline map with bundled reference geometry and local
GeoJSON/Shapefile layers (ADR 0004). The analysis question is whether the new
capabilities should be a GIS engine, a remote spatial service, or a local
extension of the statistics workspace over the rows already loaded.

## Decision

1. **Spatial analytics is a workspace over the current statistics scope.** It
   reads the filtered rows (or the marked/unmarked scope selected in the
   Statistics panel) and never changes the dataset or the global filters.
2. **Inputs are ordinary columns.** A latitude and a different longitude column
   supply WGS84 decimal degrees; an optional numeric measure and an optional
   group column drive averages and comparisons. Rows without valid coordinates
   are skipped and counted rather than silently dropped or coerced.
3. **Calculations are pure and local.** `src/lib/spatial.ts` implements
   haversine distance, extents, radius and rectangle filters, adaptive distance
   bands, a local equirectangular kilometre grid, DBSCAN hotspots, group
   comparison, Clark–Evans nearest-neighbour index, quadrant balance and
   Moran's I. Nothing is sent to a geocoder, routing API or tile server.
4. **The radius scope and drill-down are analysis-local.** They narrow every
   spatial table below them and produce a breadcrumb, but they do not rewrite
   workspace filters. The bridge back to the rest of the application is the
   existing marking model: **Mark these points** marks the active spatial
   selection so other visuals and details-on-demand follow it.
5. **Map layers participate as polygon overlays.** Visible feature layers
   loaded through **File → Map layers…** are tested point-in-polygon, with
   matched and outside counts per feature. Reference and hidden layers are
   ignored. Polygon holes are respected; polyline, raster and WMS layers are
   not treated as fillable areas.
6. **Industry workflows that need topology or live services are
   integration-backed.** Facility, store, distribution-centre and well-point
   analyses work on a point table. Reservoir zones require explicit polygon
   geometry and a CRS, pipeline flow and connectivity require line geometry and
   a network service, and routed distances require a routing service. The
   application documents these prerequisites instead of inventing them from
   points and straight-line distance.
7. **Grid and pattern results state their limits.** The kilometre grid is a
   local projection around the current centroid, not a projected CRS at
   continental scale; Clark–Evans and quadrant χ² are indicators, and Moran's I
   uses k-nearest-neighbour weights. Coincident rows (many records sharing one
   city coordinate) are reported explicitly so zero distances are not read as
   errors.

## Alternatives considered

- **Bundle a full GIS/CRS library.** Large dependency and bundle cost for
  point analysis that fits in one tested module; a projected CRS can be added
  later behind the same result contract.
- **Call a hosted spatial service.** It would send coordinates and measures off
  the machine and break the offline, no-upload promise.
- **Make spatial scope a global filter.** A radius or drill would then persist
  invisibly across pages and fight the ordinary filter panel; marking is the
  established cross-visual mechanism.
- **Treat industry network questions as point problems.** Reporting pipeline
  connectivity or routed distances from a point table would look analytical
  while being wrong.

## Consequences

- All algorithms are unit-tested in `test/spatial.test.ts` without a browser.
- The workspace scales with the filtered row count: DBSCAN, nearest-neighbour
  index and Moran's I are quadratic in points, which is acceptable for the
  desktop-scale datasets the app targets and is bounded by the statistics
  scope. Coincident city coordinates reduce the effective unique-location
  count.
- The map and the spatial workspace stay separate: the map renders layers, the
  workspace analyses rows. A future spatial chart type can consume the same
  pure functions without changing this decision.
- Adding a projected CRS or a routing integration is a new explicit input, not
  a change to the local point model.

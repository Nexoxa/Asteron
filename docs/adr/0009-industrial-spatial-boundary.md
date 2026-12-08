# ADR 0009 — Industrial asset geography extends the local point model with line layers

- Status: accepted
- Date: 2026-12-08
- Related: issue #65 (Industrial spatial analytics), `src/lib/industrialSpatial.ts`, `src/components/IndustrialSpatial.tsx`, `docs/industrial-spatial.md`, ADR 0008

## Context

The backlog lists industrial location workflows: well and drilling locations,
reservoir mapping, pipeline networks, manufacturing facilities, distribution
centres, supply-chain geography and geographical asset monitoring.

The spatial workspace (ADR 0008) already analyses WGS84 point rows and overlays
them on polygon layers. It has no asset vocabulary, no notion of a site versus
demand, no activity ageing, and no line geometry: the layer model accepted only
`Polygon` and `MultiPolygon`, so pipeline data could not even be loaded.

Two questions follow. Should Asteron add a GIS/asset-management subsystem or an
industrial domain model with its own repository? And should pipeline, routing and
asset-monitoring gaps be approximated from point data?

## Decision

1. **Extend the local point model, do not add a subsystem.** The industrial
   workspace is a section of the Statistics panel over the same scope, columns
   and marking model. It reuses the spatial engine's haversine distance and
   coordinate extraction.
2. **Add line geometry to the layer model.** `LineString` and `MultiLineString`
   join polygons in `GeoGeometry`, are parsed and restored with the same layer
   validation, draw as polylines on the map, and feed pipeline length and
   corridor analysis. Polygon analyses ignore lines and line analyses ignore
   polygons, so one layer can hold both.
3. **Keep industrial semantics in columns, not in a fixed schema.** Asset id,
   type, status, last-activity date and measure are column selections, so wells,
   plants, depots and stores all work without inventing a domain schema or
   requiring a particular vendor's model.
4. **Name what needs a service.** Reservoir geometry, pipeline flow/connectivity,
   routed distances and live asset telemetry stay explicitly integration-backed
   with their prerequisites instead of being derived from straight-line
   approximations and presented as domain truth.
5. **Stay offline and deterministic.** No geocoder, routing API, tile request or
   asset feed is called. Every figure is reproducible from the loaded table and
   layer files.

## Consequences

- Industrial users get a usable asset register, coverage and corridor analysis
  from files they already have, with no credentials and no data leaving the app.
- Line layers are now part of the document schema. Older documents load
  unchanged; documents with line layers are readable by any build that ships
  this ADR, and the schema version is unchanged because the geometry union is
  additive.
- The workspace cannot answer flow, capacity, pressure or true travel distance
  questions. That limit is documented per capability rather than hidden.
- A future hosted deployment that adds a GIS or asset service must keep the
  offline path and the documented contracts, and must not silently replace
  straight-line results with service results.

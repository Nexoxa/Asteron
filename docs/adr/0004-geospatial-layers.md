# ADR 0004 — Geospatial layers are local files in WGS84, remote services opt-in

- Status: accepted
- Date: 2026-12-03
- Related: issue #62 (Geographic data formats), `src/lib/geo.ts`, `src/lib/shapefile.ts`, `src/charts/MapChart.tsx`

## Context

A map visual needs boundaries and points, and the project promises that it works offline and that no data leaves the machine without an explicit action. Analysts, however, bring ESRI Shapefiles and ask for WMS or other map services, which by definition live on a remote server.

## Decision

1. **Bundled basemaps stay local and public-domain.** US states and world countries are simplified Natural Earth / PublicaMundi geometry loaded from `/geo`; there is no tile server and no API key.
2. **GeoJSON is parsed in the renderer.** Polygon and MultiPolygon features become a `MapLayer`; any other geometry is refused with a clear message.
3. **ESRI Shapefiles are read locally, without a dependency.** `src/lib/shapefile.ts` reads the `.shp` header and records plus the optional `.dbf` attribute table:
   - polygon (types 5/15/25) records become `MapLayer` features, with DBF attributes kept as feature properties and the label taken from a name-like field;
   - point (1/11/21) and multipoint (8) records become a dataset with `Latitude`/`Longitude` and the DBF columns, so the ordinary map roles, filters, aggregation, marking and details apply;
   - null shapes are skipped; polyline shapes are refused because a filled layer cannot represent them.
4. **Only WGS84 coordinates are accepted.** The bundled basemap is WGS84, so a `.prj` that declares another projection is refused with the projection named and a reprojection instruction, instead of drawing the shapes in the wrong place. Without a `.prj` the coordinates are assumed WGS84.
5. **Remote services are integration-backed, not built in.** WMS and other map services, and raster map images (tiles), require an explicit user-supplied service URL plus its attribution and usage terms; nothing is fetched by default and no layer loads without the user’s action. The offline basemap is vector, so no raster imagery is bundled (size and licensing).
6. **The layer shows its source.** The map footer names the layer and where it came from, so a shapefile layer is distinguishable from GeoJSON and from a bundled basemap.

## Alternatives considered

- **Embedding a shapefile/geospatial library.** A parser dependency for a format that fits in ~250 lines, with its own license and bundle cost, was not worth it.
- **Converting shapefiles on a server or through a hosted service.** It would send user data off the machine and break the offline promise.
- **Silently reprojecting unknown CRS files.** Guessing a projection puts shapes in the wrong place while looking correct; refusing with the declared name is honest.
- **Bundling raster basemap images.** Adds tens of megabytes and licensing questions for a vector basemap that already renders offline.

## Update — multiple layers (2.27.0)

The layer model now carries an id, kind (`feature` or `reference`), visibility,
fill, stroke and opacity. Analyses can hold up to 12 local layers, drawn together
with the bundled reference basemap; the layer manager controls visibility,
ordering, styling and the basemap toggle. Data layers (markers, heat,
choropleth) remain visualization properties. Image and WMS layers stay
integration-backed under the original decision: they require an operator-supplied
service, attribution and explicit action. See `docs/map-layers.md` for the
operational details.

## Consequences

- Shapefile import runs in the renderer, so it is covered by unit tests with synthetic binary fixtures rather than by a browser interaction test; the native file picker cannot be automated by the preview tooling.
- Both the browser file input and the desktop File menu accept a `.shp` together with its `.dbf` and `.prj` sidecars: the browser hands over every selected file and the desktop layer menu finds the sidecars next to the chosen `.shp`, so one parser and one error message serve both clients.
- Region matching and choropleth shading keep working for GeoJSON and shapefile layers, because both produce the same `MapLayer` shape.
- Adding WMS support later means a new opt-in input that supplies the service URL and attribution, not a change to this layer model.
- Multiple local layers share the same normalized layer shape, so region matching, marking and persistence do not need a second code path.

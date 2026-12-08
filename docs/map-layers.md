# Map layers

Asteron renders geospatial data in the renderer from local geometry. There is no
tile server, API key or automatic remote request.

## Layer types

| Layer | Status | How it works |
| --- | --- | --- |
| Marker | Available | A map visualization with latitude/longitude roles; marker size and color can carry measures. |
| Heat | Available | The same located rows rendered as a local density surface. |
| Choropleth | Available | Regions from the bundled basemap or visible feature layers shaded by an aggregated measure, joined on a region column. |
| Feature | Available | Local GeoJSON or ESRI Shapefile polygons, with attribute fields kept on each feature. |
| Reference | Available | The bundled US-state/world-country basemap, plus any local feature layer whose role is set to **Reference**. Reference layers are drawn beneath feature layers and data marks. |
| Image | Integration-backed | Raster imagery needs a georeferenced source, bounds and attribution. Asteron does not bundle or fetch raster tiles; supply the image through an external map service or convert the boundary to GeoJSON. |
| WMS | Integration-backed | WMS needs a user-supplied service URL, layer name, CRS, attribution and usage terms. Nothing is requested automatically. Use a service you are authorized to access, export the needed geometry as GeoJSON/WGS84 Shapefile, and keep credentials in the operator's service. |

The offline basemap is simplified Natural Earth / PublicaMundi geometry (public
domain) loaded from `/geo`.

## Managing layers

**File → Map layers…** opens the layer manager. It provides:

- a visibility checkbox for every feature layer and the bundled reference basemap;
- fill, stroke and opacity controls per feature layer;
- a feature/reference role, which decides whether the layer is drawn beneath or
  above other feature layers;
- up/down ordering within each role and layer removal;
- **Add GeoJSON or shapefile…**, which appends a layer instead of replacing the
  current ones.

The status bar shows how many layers are visible. Layers travel with
`.asteron` documents (`mapLayers`, with the first layer also written to the
legacy `mapLayer` field) and are restored on open. Opening an older document with
only `mapLayer` creates one layer and keeps its custom-geometry role as the
basemap.

## Data layers

Marker, heat and choropleth are data layers configured per visualization in its
properties dialog. A data layer can sit over any number of visible feature
layers; choropleths match region names across all visible feature layers, and a
marker layer remains interactive over custom geometry.

## Format requirements

- GeoJSON must contain `Polygon`, `MultiPolygon`, `LineString` or
  `MultiLineString` features. Point data can be loaded as a table with
  latitude/longitude columns and shown as a marker layer. Areas and lines can be
  mixed in one layer: areas join choropleths and point-in-polygon overlays, while
  lines draw as polylines and feed pipeline length and corridor analysis in the
  industrial workspace. Point-only GeoJSON is rejected; load it as a table.
- Shapefiles must be WGS84 (EPSG:4326). Polygon and polyline shapefiles become
  feature layers (a polyline record with several parts becomes a
  `MultiLineString`); point shapefiles become data tables. `.dbf` attributes
  travel with the features and `.prj` is checked before the geometry is drawn.
- Layer geometry is simplified only by the bundled basemap; imported geometry is
  drawn as supplied. Very large files increase document size because layers are
  saved with the analysis.

## Attribution and external services

Local layers show their source in the layer manager. The bundled basemap's
attribution is shown beside the reference-basemap checkbox. If a future release
adds an image or WMS connector, the operator must supply the service URL,
attribution and usage terms, and the request must remain explicit and opt-in;
WMS credentials must stay in the service boundary and never enter the document,
browser storage or logs.

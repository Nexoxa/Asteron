# Spatial analytics

The **Statistics → Spatial analytics** workspace adds local, point-based spatial
analysis without a GIS service, tile request or remote database. It works on
the rows currently in the Statistics scope (all rows, the marked selection or
the unmarked remainder) after the ordinary filters have been applied.

## Inputs

- A latitude column and a different longitude column. Values must be
  WGS84/WGS84-compatible decimal degrees on a single row; numeric text is
  accepted.
- An optional numeric **Measure** for averages, sums and pattern weights.
- An optional **Layer / group** column for spatial comparisons. Common group
  names such as region, state, city, market, category, segment and facility
  are offered first.
- Rows with blank, non-numeric or out-of-range coordinates are skipped and the
  count is shown. Valid latitude is -90–90; valid longitude is -180–180.

The map's own point, heat and choropleth layers continue to work exactly as
before. The spatial workspace is a separate analysis of the same rows, not a
replacement map renderer.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Location-based filtering | **Location scope**: centre latitude/longitude and a radius in kilometres. Apply or clear the radius to scope every spatial table and drill-down below. |
| Geographic grouping | Square-kilometre **Grid grouping** cells, plus the **Layer / group** category grouping. |
| Spatial distribution analysis | Centroid, bounding extent and area, point density, nearest-neighbour distances and concentric distance bands from the active centre. |
| Spatial comparisons | **Layer comparison** table: point count, centroid, mean nearest distance, standard distance (spread) and measure mean per group. |
| Geographic clustering | **Geographic hotspots (DBSCAN)** with a haversine neighbourhood radius and a minimum-points threshold. Sparse rows are reported as noise. |
| Point-based analysis | Unique locations, coincident-row count, nearest points to the active centre, and a point table with row id, coordinates, distance, measure and group. |
| Spatial pattern detection | Clark–Evans nearest-neighbour index, quadrant χ² balance around the centroid, and global Moran's I on the selected measure. |
| Geographical drill-down | The **Drill** action on a grid cell, hotspot or map-layer feature; a breadcrumb shows the active scope and **All scoped points / Clear drill** returns to the parent scope. Drilled rows can be marked for cross-visual highlighting. |
| Multilayer spatial analysis | Category groups are compared as layers; visible GeoJSON/Shapefile **feature layers** are evaluated as point-in-polygon overlays, with matched and unmatched counts per layer. |
| Specialized spatial analysis in industry packages | Generic facility, store, well-point and distribution-centre workflows use the same point/grid/hotspot/overlay tools. Reservoir, pipeline-network and asset-topology models are integration-backed (see below). |

## Workflow

1. Open **Stats** and scroll to **Spatial analytics**.
2. Confirm the latitude and longitude columns. The app guesses names such as
   `Latitude`, `Latitude (deg)`, `Longitude` and `Lng`; any column can be
   selected manually.
3. Choose a measure and a group/layer column.
4. Read the global summary and Clark–Evans pattern note.
5. Optionally set a centre and radius and apply the location scope.
6. Adjust grid size, hotspot radius and minimum points.
7. Drill into a grid cell, hotspot or map-layer feature; mark the points if
   they should be highlighted in other visuals. Clear the drill to return.

The radius scope and drill are analysis controls. They do **not** rewrite the
workspace's global filters, so a spatial investigation can be cleared without
losing other filtering. **Mark these points** propagates the active spatial
selection through the normal marking model.

## Pattern methods and limits

- **Nearest-neighbour distances** use the haversine formula on the WGS84
  sphere (mean Earth radius 6,371.0088 km).
- **Clark–Evans index** is the observed mean nearest-neighbour distance divided
  by `0.5 / sqrt(density)` for the point bounding box. Values below 0.9 read as
  clustered, above 1.1 as dispersed; this is an indicator, not a significance
  test.
- **Grid cells** use kilometre coordinates in an equirectangular projection
  around the current centroid. Cell rows and columns are stable for a given
  centroid, but not a replacement for a projected CRS at continental scale.
- **DBSCAN** labels a point as core when its radius neighbourhood contains the
  minimum count including itself. Clusters are deterministic for the input
  order and are sorted by size.
- **Quadrant χ²** counts points relative to the centroid (NE, NW, SW, SE) and
  reports a three-degree-of-freedom χ² p-value. Uneven sampling and a small
  number of locations can make this test liberal.
- **Moran's I** uses row-standardized k-nearest-neighbour weights (four by
  default) and a normal approximation. It requires at least five measured
  points with variation.
- **Coincident rows** are common in city-level data: many orders share one
  city coordinate. The workspace reports the unique-location count and the
  coincident-row count so zero nearest distances and zero-radius hotspots are
  not mistaken for a data error.
- Distance bands adapt to the scoped extent, or to the radius when a location
  scope is active.

## Map layer overlay

The overlay reads the **visible feature layers** already loaded through
**File → Map layers…** and tests each point against their Polygon/MultiPolygon
geometry. Reference layers and hidden layers are ignored. The table reports
the point count, measure mean and layer share for every matched feature, and
each feature can be drilled into.

- The geometry must be WGS84, the same requirement as the map.
- A point can fall in overlapping features; each layer reports its own match.
- Points outside every polygon in a layer are counted as **outside**, so
  incomplete coverage is visible.
- The source/attribution string travels into the overlay note.
- Polygon holes are respected. Polyline and raster layers cannot be tested as
  filled areas.
- No geometry or row is sent to a service.

## Industry boundary

Manufacturing facility lists, distribution centres, stores and well-head point
tables work directly: use the site identifier as the group/layer, coordinates
as latitude/longitude and a production, volume or value field as the measure.
The [industrial asset workspace](industrial-spatial.md) adds site coverage,
activity monitoring and pipeline corridors over the same rows.

The following need domain data or a network/topology model and are therefore
**integration-backed**, not invented from a point table:

| Domain workflow | Prerequisite |
| --- | --- |
| Reservoir mapping and well spacing | Reservoir polygon/zone geometry with an explicit CRS; import as a feature layer or provide through an operator integration. |
| Pipeline flow, capacity and connectivity | A network/topology service. Line layers now give segment lengths and corridor proximity in the [industrial workspace](industrial-spatial.md), but connected-system and flow models cannot be derived from geometry alone. |
| Drilling and asset location monitoring | Live asset locations or a refreshable endpoint, plus explicit operator opt-in for remote data. |
| Supply-chain geography with routed distances | A routing service or precomputed network distances; haversine is straight-line distance. |

Import the domain geometry as WGS84 GeoJSON/Shapefile, or connect the operator's
service through the documented external-analysis boundary. Asteron does not
bundle proprietary reservoir, pipeline or routing data.

## Reproducible manual verification

1. Open the **Retail Sales** sample and select **Stats**.
2. Scroll to **Spatial analytics**. Confirm   `Latitude`/`Longitude` are chosen,
  950 points and 14 locations are reported, and the skipped-row note is
   absent.
3. Set the radius to `1000`, keep the centroid centre and choose **Apply
   radius**. Confirm the scope count drops to the points within 1,000 km and
   the distance bands rescale to the applied radius.
4. Choose **Drill** on the first grid row. Confirm the breadcrumb shows
   `Radius › Cell …`, the point count changes, and **Mark these points** marks
   the drilled rows.
5. Choose **Clear drill**, then **Clear radius**, and confirm the original 950
   points return.
6. Load a small WGS84 GeoJSON polygon layer through **File → Map layers…**,
   show it, and return to the spatial section. Confirm the **Map layer overlay**
   table reports matched and outside counts; drill one matched feature.
7. Tab through the latitude/longitude selects, radius inputs, Apply/Clear
   buttons, table Drill links and mark action. Confirm focus is visible and
   Enter/Space activates the buttons.

Automated coverage for the algorithms is in `test/spatial.test.ts`: extraction,
great-circle distance, extents, radius and rectangle filtering, bands, grid
cells, group comparison, DBSCAN, quadrant balance, Moran's I, point-in-polygon
holes and visible-layer summaries.

## Offline and privacy

All calculations, bundled geometry and local layer files stay in the renderer.
The workspace never calls a geocoder, routing API or tile server. WMS and image
layers remain the opt-in integration boundary described in
[`map-layers.md`](map-layers.md); this spatial workspace does not use them as a
data source.

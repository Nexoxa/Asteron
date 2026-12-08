# Industrial spatial analytics

The **Statistics → Spatial analytics → Industrial assets** workspace turns a
WGS84 asset table into an industrial asset register with site coverage,
activity monitoring and pipeline corridors. It reads the rows in the current
Statistics scope (all rows, the marked selection or the unmarked remainder), so
ordinary filters apply before anything is calculated. Nothing is sent to a
service, geocoder or routing API.

## Inputs

- **Latitude** and **Longitude** columns, the same WGS84 decimal degrees the map
  uses. Rows with blank, non-numeric or out-of-range coordinates are skipped and
  counted.
- **Asset id** — the well, facility, distribution centre or store identifier.
  Missing values fall back to `Row <id>`.
- **Asset type** — classifies assets for the register and decides which rows act
  as sites. Common names such as `Asset Type`, `Type`, `Category` and `Class`
  are guessed first.
- **Status** — carried into the register and the monitoring table.
- **Last activity** — any date column: spud date, last delivery, last
  inspection, last service. A date/time value is reduced to its day.
- **Measure** — an optional numeric field such as gas volume, weekly demand,
  throughput or revenue.

Column pickers list the dataset's own columns; the guesses are only defaults and
every choice can be overridden. A column that is not present can be left on
`Auto` or `None`.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Oil and gas well locations | The asset register over a well table: coordinates, operator/status attributes, a production measure and per-type counts. The bundled **Marcellus Production** sample is 900 wells with status, permit and spud dates, gas/oil/water volumes and coordinates. |
| Reservoir mapping | **Integration-backed**: import reservoir or zone polygons as a WGS84 feature layer and use the map point-in-polygon overlay in the spatial workspace. Asteron does not interpolate structure maps, net pay or volumetrics from well points, and does not invent reservoir geometry. |
| Drilling locations | Use the spud or permit date as **Last activity** and the permit count or footage as the measure. The asset register and the monitoring table then show drilling recency and stale locations by type. |
| Pipeline networks | Line layers (GeoJSON `LineString`/`MultiLineString`, or an ESRI polyline shapefile) loaded through **File → Map layers…** are drawn on the map and measured in this workspace: segment lengths, total network length per layer, and the assets inside a corridor width of the nearest segment. **Integration-backed**: flow, capacity, pressure, connected-systems analysis and leak/topology models need a network service and cannot be derived from line geometry alone. |
| Manufacturing facility locations | Tick the facility values in **Asset type** as sites; plants, refineries, depots and yards are recognised by name, and any type can be ticked manually. |
| Distribution centre locations | The same site selection drives **Site coverage** and per-site load (assigned demand points, covered count and measure sum). |
| Supply chain geography | Nearest-site assignment, the share of demand inside the coverage radius, mean/median/p90 distance and the farthest uncovered points. Distances are great-circle kilometres. **Integration-backed**: routed road/travel distance, drive-time service areas and freight cost need a routing service or precomputed network distances. |
| Geographical asset monitoring | Each asset is aged from **Last activity** against the chosen **As of** day and flagged when older than the stale threshold. **Integration-backed**: live telemetry, refreshable asset feeds and remote status require an operator endpoint with explicit opt-in. |

## Workflow

1. Open **Stats** and scroll to **Industrial assets**.
2. Confirm the asset id, type, status, date and measure columns.
3. Read the register by type and the summary: assets, types, sites, demand
   points, coverage, stale assets and pipeline length.
4. Tick the asset types that act as sites. Untick everything to make every row a
   site; untick nothing and cover the whole table.
5. Set the **Coverage radius** and read coverage, the per-site load table and the
   farthest uncovered demand points.
6. Set **As of** and **Stale after (days)** to review the oldest assets.
7. Load a WGS84 line layer, set the **Corridor width** and read segment lengths,
   assets per segment and the nearest assets inside the corridor.

## Methods and limits

- **Site coverage** assigns each demand point to its nearest site by haversine
  distance. Ties go to the lower row id, so the assignment is deterministic.
  A point counts as covered when its distance is less than or equal to the
  radius. `p90` is the nearest-rank 90th percentile of the assignment distances.
- **Site load** counts every assigned point, of which `covered` may be fewer; the
  measure sum adds the assigned values, so a site's load includes points outside
  the radius.
- **Monitoring** uses whole days: `floor((as-of − last activity) / 1 day)`. Dates
  after the as-of day clamp to zero, rows without a readable date are counted as
  undated and excluded from the median, and the stale rule is strictly greater
  than the threshold.
- **Pipeline length** sums great-circle distances between consecutive vertices.
  It is a length measure, not a flow or capacity model.
- **Corridor proximity** uses a point-to-segment distance in a local
  equirectangular projection around each asset, which is accurate at local and
  regional scale. Each asset is assigned to its single nearest segment; an asset
  near two crossing lines is counted once, under the nearer one.
- Polygon layers are not treated as corridors, and line layers are not used by
  the point-in-polygon overlay. A layer can hold both; each analysis reads the
  geometry it supports.

## Reproducible manual verification

1. Open the **Distribution Network** sample (10 distribution centres and 108
   stores) and select **Stats**.
2. Scroll to **Industrial assets**. Confirm `Latitude`/`Longitude`, `Asset`,
   `Asset Type`, `Status`, `Last Delivery` and `Weekly Demand` are selected, and
   that the summary reports 118 assets, 10 sites and 108 demand points.
3. Untick `Distribution centre` and confirm the site table disappears with the
   "Tick at least one asset type" note; tick it again.
4. Set the coverage radius to `500` and confirm `104 of 108 covered · 96.3%`
   with mean `134.5 km`, median `110.7 km` and p90 `199.2 km`; a radius of `250`
   narrows this to `99 of 108 · 91.7%`. The site table reports assigned and
   covered counts per centre.
5. Set **As of** to `2026-12-01` and **Stale after** to `30`; confirm 23 stale,
   92 fresh and 3 undated assets, and that the oldest row (`ST-079`, 210 days) is
   flagged stale.
6. Load a small WGS84 GeoJSON `LineString` layer through **File → Map layers…**,
   return to the workspace, and confirm the segment table lists lengths and the
   corridor note reports assets within the width. Confirm the same lines are
   drawn on a map visualization.
7. Open **File → Open analysis…** with `samples/marcellus-production.asteron` and
   confirm the well table selects `Well`, `Formation`/`Basin`, `Status`,
   `Spud Date` and `Gas MCF`, reports 900 assets and a gas total, and shows the
   "Tick at least one asset type" note because no facility type exists.
8. Tab through the column selects, site checkboxes, radius/date/threshold inputs
   and confirm focus is visible and Space toggles a checkbox.

Automated coverage is in `test/industrialSpatial.test.ts` (column guessing,
extraction, type counts, coverage assignment and load, monitoring ages, line
lengths, point-to-segment distance, corridor assignment) and `test/geo.test.ts`
(line layer parsing, mixed area/line layers, bounds).

## Offline and privacy

Asset rows, coordinates and loaded line geometry stay in the renderer. The
workspace calls no geocoder, routing service, tile server or asset API, and
saving an analysis stores the layer geometry in the portable `.asteron`
document. Live monitoring and routed distances remain opt-in integration
boundaries with an operator-supplied endpoint.

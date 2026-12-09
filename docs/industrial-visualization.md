# Industrial data visualization

The **Statistics → Energy analytics → Well spacing (3D)** section adds a
rotatable 3D well-spacing view, true pairwise distances and a spacing envelope
to the current scope. The other industrial visualization capabilities were
already available in the chart, Process, Map and Spatial workspaces; this page
maps each one and documents the new spacing method.

Everything is computed locally from the loaded rows. No directional survey,
reservoir simulator, GIS service or SCADA/historian feed is called.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Specialized time-series visualizations | **Line**, **Area**, **Combo** and **Trellis** charts, plus the **Time series** workspace for day/week/month/quarter/year buckets, trend, additive seasonality, moving averages, autocorrelation, period and year comparisons, trailing-window anomalies and local forecasts. |
| Industrial process visualizations | The **Process** panel: I-MR, X-bar/R and attribute p/c/u control charts, phase limits, Nelson rules 1–8, distribution diagnostics and Cp/Cpk. **Process engineering** adds parameter profiles, machine comparisons, an operating-condition matrix, deviations, shifts and an observed operating window. |
| Well and reservoir visualizations | **Energy analytics**: well decline and status, production opportunities, energy intensity, drilling, reservoir pressure against depth, formation pressure/depth/gradient and the well table. The **Well spacing (3D)** section adds the spatial view of wellheads and total depth. |
| 3D well-spacing analysis | **Well spacing (3D)**: one wellhead per well at its latest date, a local kilometre projection, surface, vertical and straight-line 3D distances, nearest neighbours, a convex-hull spacing envelope, acres per well, stacked-well detection and an interactive 3D view. |
| Spatial engineering visualization | **Map** for point, bubble, heat and choropleth layers with custom GeoJSON/ESRI layers; **Spatial analytics** for centroid, extent, density, nearest-neighbour pattern, distance bands, hotspots, quadrants, Moran's I and group comparisons; **Industrial spatial** for asset coverage, nearest-site distances, activity ageing and pipeline corridors. |
| Manufacturing-specific visual analytics | The **Production Line** sample and its Production, Quality and Equipment pages: yield and OEE KPIs, yield line, bullet, waterfall, defect Pareto, defect-rate heat map, cycle-time box plot and trellis. The **Process Line** and **Energy Field** samples cover process and oil-and-gas views. |

## Inputs

- **Well** — the identifier. One point is kept per well.
- **Date** — the production month or date. The latest dated row per well is
  used; rows without a readable date are skipped when a date column is chosen.
- **Latitude**, **Longitude** — WGS84 coordinates. Missing or out-of-range
  values are skipped.
- **Depth** — total depth in feet. A well without a positive depth is skipped.
- **Facility**, **Formation** — optional grouping. The **Spacing group** select
  offers all wells, each facility and each formation.

The regular Energy analytics selectors choose these columns; the spacing
section follows them. Without latitude, longitude or depth it shows a short
empty note.

## Methods and limits

- **Wellhead.** The latest dated row per well supplies latitude, longitude and
  total depth. This is one point at the bottom of the well, not a directional
  survey or a full well path.
- **Projection.** Surface positions use a local equirectangular projection
  around the selected group: east is longitude difference times
  `111.32 × cos(mean latitude)` and north is latitude difference times
  `110.574`. Surface pair distances use the great-circle haversine formula.
- **3D distance.** `sqrt(surface² + vertical²)`, with vertical difference in
  metres and the result in kilometres. This is a straight line between two
  wellheads at total depth. It is not the minimum separation between wellbores,
  so it cannot certify clearance or collision risk.
- **Nearest neighbour.** Each well is paired with the closest well by 3D
  distance, with stable name ordering for ties. Mean and median are over wells,
  not pairs.
- **Stacked wells.** A pair with surface distance below 50 m is labelled
  **Stacked**; its vertical separation and 3D distance are still reported.
  Stacked wells are highlighted in the table.
- **Spacing envelope.** The convex hull of the selected surface points gives an
  area; acres per well is `area × 247.105 / wells`. Across separate hubs this is
  a regional envelope, not a legal spacing unit or a drainage area. The view
  warns when all wells span more than one facility. A group with fewer than
  three distinct surface points has no hull area.
- **Display.** The 3D view rotates by dragging and resets on double-click.
  Depth is exaggerated so stacked wells remain visible; the table always shows
  true distances. The chart is a still SVG, and the table is the accessible
  record of every value.
- **Limits.** No directional surveys, lease lines, section grids, perforations,
  reservoir structure or production allocation are used. The spacing section
  does not replace a well-planning package or a reservoir model.

## Workflow

1. Load a well table with coordinates and total depth, or open **Energy Field**.
2. Select **Stats** and scroll to **Well spacing (3D)**.
3. Choose a facility or formation group, or keep **All wells** for the regional
   envelope.
4. Read the closest 3D pair, mean and median nearest distance, hull area and
   acres per well.
5. Drag the 3D view; confirm stacked wells sit below their surface partner.
6. Read the closest-pairs table for surface, vertical and 3D distance.
7. Use **Spatial analytics** for density, hotspots and distance bands, and
   **Map** for the geographic layers.

## Reproducible manual verification

1. Open **Energy Field** (20 wells, 24 months) and select **Stats**.
2. Scroll to **Well spacing (3D)**. Confirm the default group is
   `Facility · Eagle Ford Hub` with 5 wells, 10 pairs, closest 3D 10.91 km,
   mean nearest 20.82 km, median 13.66 km, hull 1.3k km² and 66.5k acres per
   well.
3. Set the group to **All wells**. Confirm 20 wells, 190 pairs, closest 3D
   0.31 km, mean nearest 20.91 km, median 20.65 km, hull 739.3k km², 9.1M acres
   per well and the multi-facility envelope note.
4. Set the group to `Facility · Permian Hub`. Confirm 5 wells, 10 pairs, mean
   nearest 26.85 km, hull 1.4k km² and 71.1k acres per well.
5. Drag the 3D view; it rotates. Double-click; it resets. Confirm the depth
   exaggeration label and that the depth axis is labelled.
6. Paste a three-well table with two wells at the same latitude and longitude
   and depths 9,000 ft and 12,000 ft. Confirm the pair reads surface 0.00 km,
   vertical 914 m, 3D 0.91 km, type **Stacked**, the row is highlighted and
   **Stacked pairs** is 1. The hull area is `—` because only two distinct
   surface points exist.
7. Set **Latitude** to `None`; the section shows its coordinate empty note.
8. Open **Retail Sales** and select **Stats**; the section stays empty because
   it has no coordinates.
9. Tab to the **Spacing group** select; it has a visible focus ring and a
   screen-reader label. Read the pair table with a screen reader; every row has
   text values.

Automated coverage is in `test/wellSpacing.test.ts` (8 tests): latest wellhead
selection, invalid-coordinate guards, surface/vertical/3D distance, stacked
wells, 3D nearest neighbour (not only surface nearest), convex-hull area and
acres per well, the single-well guard, and the deterministic Energy Field
(20 wells, 190 pairs, 4 facilities).

## Offline and privacy

Coordinates, depths and production rows stay in the renderer. The spacing
calculations make no network request. Saving an analysis stores only the data
the document already contains. Live directional surveys, GIS services,
well-planning systems and reservoir models remain opt-in integration
boundaries.

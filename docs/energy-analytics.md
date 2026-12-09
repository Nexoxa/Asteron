# Energy analytics

The **Statistics → Energy analytics** workspace turns an oil and gas production
table into well decline, production opportunity, energy intensity, drilling and
reservoir analysis. It reads the rows in the current Statistics scope (all rows,
the marked selection or the unmarked remainder), so filters apply first.
Everything is computed locally; no SCADA, historian, production allocation,
accounting or vendor API is called, and no row is sent anywhere.

## Inputs

- **Date** — the production month or date. Rows without a readable date are
  skipped by the time-based sections; a well still profiles from two dated
  months.
- **Well** — the well identifier. Every per-well section needs it.
- **Facility**, **Formation** — optional grouping columns for facility shares
  and reservoir summaries.
- **Oil rate**, **Gas rate**, **Water rate** — the production measures. Oil rate
  drives decline, forecast, water cut and optimisation.
- **Energy** and **Tariff** — consumption in kWh and an optional price per kWh.
  Without a tariff, cost cells show as missing rather than zero.
- **Depth**, **ROP**, **Drilling days**, **Reservoir pressure** — the drilling
  and reservoir measures.

Column names are guessed from common names: `Well`, `Well Name`, `Oil BBL/d`,
`Oil Rate`, `Gas MCF/d`, `Water BBL/d`, `Energy kWh`, `Tariff $/kWh`,
`Reservoir Pressure psi`, `Depth ft`, `ROP ft/hr`, `Drilling Days`, `Latitude`
and `Longitude`. Columns named with cost, price or tariff are not used as the
consumption measure; the tariff selector still finds them. Every selector can
be changed. A dataset without oil, energy or well columns shows a compact empty
state with a collapsed **Map columns manually** section, so unrelated tables
are not filled with energy controls.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Oil and gas data analysis | The summary (wells, months, average oil, water cut, energy, cost, kWh/bbl, peak month) and the well table with oil, gas and water rates. |
| Well performance analytics | **Well performance and decline**: log-linear decline fit, monthly and annual decline, R², latest-quarter gap, status, next-12-month rate and cumulative oil per well. |
| Reservoir data visualization | **Reservoir**: pressure-versus-depth scatter with one point per well, coloured by formation, plus a formation table with wells, mean pressure, depth, gradient and average oil. |
| Drilling data analysis | **Drilling**: measured depth, rate of penetration, drilling days, feet per day and days per 1,000 ft per well. |
| Production optimization | **Production optimisation**: wells more than 10% below their fitted decline, ranked by lost barrels per month, with actual versus predicted rate and a stated check. |
| Energy consumption monitoring | **Energy consumption**: monthly kWh, cost, oil and kWh/bbl for the recent 12 months, facility shares and cost, plus the fleet half-split change in consumption and intensity. |
| Equipment performance | Facility energy intensity and share isolate the hub with the highest consumption per barrel. For equipment health, failure modes and maintenance priority, use the **Predictive maintenance** and **Reliability engineering** workspaces. |
| Time-series analysis | The monthly energy trend is the field-level time series; the **Time series** workspace adds bucketing, trend, seasonality, autocorrelation, anomalies and forecasts for any numeric column. |
| Industrial sensor analysis | The **Process** panel and **Process engineering** workspace cover control charts, capability, parameter profiles, deviations and sensor-like condition measures. Paste or import sensor exports to use them. |
| Spatial well analysis | The **Spatial analytics** workspace uses `Latitude` and `Longitude` for centroid, extent, density, nearest-neighbour pattern, hotspots and distance bands; the **Map** workspace draws point and bubble layers. Repeated monthly rows at one well coordinate count once for nearest distances and density. |

## Workflow

1. Open the **Energy Field** sample and select **Stats**.
2. Confirm the date, well, facility, formation, oil, gas, water, energy, tariff,
   depth, ROP, drilling-days and pressure columns.
3. Read the summary, then the well table: decline, fit quality and status.
4. Open **Production optimisation** and review the wells below trend.
5. Read **Energy consumption** for the monthly and facility intensity trend.
6. Check **Drilling** for slow or expensive wells.
7. Check **Reservoir** for pressure-depth outliers and gradients.
8. Use **Spatial analytics** for well locations and the **Time series** workspace
   for a longer history or a forecast.
9. Test any recommended action in the field; this workspace does not write
   setpoints or allocate production.

## Methods and limits

- **Decline.** The fit is ordinary least squares of `ln(oil)` against the month
  index over the first 75% of a well's months (all months when there are fewer
  than twelve), with at least three points. Monthly decline is
  `1 − exp(slope)`, annual decline is `1 − exp(12 × slope)` and R² is on the log
  scale. This is an exponential decline; it does not model b-factor, water
  breakthrough, pressure support or shut-ins.
- **Status and opportunity.** The latest quarter's mean oil is compared with the
  fitted line at the same months. Below −10% is underperforming, above +10% is
  outperforming, otherwise on trend. Lost barrels are predicted minus actual
  rate times 30 days. The gap is an association with the fitted history, not
  proof that a well is choked or damaged; the action text is a prompt, not a
  diagnosis.
- **Forecast.** The next-12-month rate is the last observed rate times the fitted
  annual decline. Cumulative oil assumes 30 days per monthly row. A well with
  fewer than three months has no fit, forecast or status.
- **Water cut.** Water divided by oil plus water over the well's months, by
  volume. Gas is reported but is not converted to barrels or BOE.
- **Energy.** Monthly kWh is summed as recorded; cost is kWh times the tariff.
  Intensity is kWh over oil times 30 days. The half-split change compares mean
  monthly kWh in the earlier and recent halves; intensity change uses pooled
  kWh and barrels in each half. A missing energy column hides the section; a
  missing tariff makes cost missing, not zero. The workspace does not model
  flare, fuel gas, emissions or demand charges.
- **Drilling.** The first positive depth, ROP and recorded days per well are
  used. Without recorded days, days are depth / ROP / 24. Feet per day and days
  per 1,000 ft follow from those values. This is a summary of supplied
  measurements, not a bit-run or AFE cost model.
- **Reservoir.** The latest dated row per well supplies depth and pressure, so a
  repeated static depth does not average across months. Formation pressure and
  depth are means of those latest well readings; gradient is pressure over
  depth. The scatter colours by formation. Pressure is not corrected to a
  datum, and the view does not replace a reservoir simulator or volumetrics.
- **Spatial.** Every row with valid coordinates is a point, but rows that share
  a coordinate are counted once for nearest-neighbour distance and density;
  the summary still reports the row count and coincident rows. Monthly well
  rows therefore do not collapse the pattern to zero distance. Use **Map** for
  the geographic view and **Spatial analytics** for distance bands, hotspots,
  Moran's I and group comparisons.

## Reproducible manual verification

1. Open **Data source → Energy Field** (20 wells, 24 months, 16 columns) and
   select **Stats**.
2. Confirm the summary: 20 wells, 24 months, 699.8 bbl/d average oil, 33.3%
   water cut, 12.0M kWh, $1.3M, 1.19 kWh/bbl, peak 2025-01, 3 underperforming
   and 15.3k lost bbl/month.
3. Confirm the well table: Eagle Ford 01 at 965.6 bbl/d, 2.06% decline per
   month, R² 0.93 and on trend; the three underperformers sit below −30% and the
   single outperformer is above +10%.
4. Read **Production optimisation**: Gulf Coast 01 at 397.9 actual versus 612.9
   predicted bbl/d, −35.1%, about 6.5k lost bbl/month, with the artificial-lift
   check.
5. Read **Energy consumption**: 12.0M kWh, $1.3M, 1.19 kWh/bbl, consumption
   −20.6% and intensity +3.0% in the recent half. Eagle Ford Hub has the largest
   share (27.4%).
6. Read **Drilling**: Gulf Coast 05 at 13.9k ft, 43 ft/hr, 19 days, 731 ft/day
   and 1.37 days per 1,000 ft.
7. Read **Reservoir**: the scatter has 20 points; Frio has 5 wells, 5.0k psi,
   11.4k ft and a 0.44 psi/ft gradient.
8. Set **Energy** to `None`; the consumption section shows its empty note and
   the rest stays. Set **Tariff** to `No cost`; cost cells show `—` and
   intensity is unchanged.
9. Open **Spatial analytics**; it guesses `Latitude` and `Longitude`, reports
   20 locations, 460 coincident rows (monthly repeats), mean nearest 20.9 km,
   index 0.16 and a clustered pattern. Confirm the note says coincident rows
   count once.
10. Load **Retail Sales** and open **Stats**; Energy analytics shows the compact
    empty state and the manual mapping section stays collapsed.
11. Paste a text-only table; confirm the no-numeric workspace empty state.
12. Tab through the selects; confirm each has a visible focus ring and a
    screen-reader label.

Automated coverage is in `test/energy.test.ts` (9 tests): column guessing and
tariff exclusion, log-linear decline and R², per-well water cut and intensity,
underperformer detection and lost barrels, forecast identity, energy trend and
facility shares, half-split change, drilling fallback and reservoir gradients,
plus the deterministic 20-well fixture. `test/spatial.test.ts` covers
coincident coordinates.

## Offline and privacy

Production, energy, drilling and reservoir rows stay in the renderer. No SCADA,
historian, OPC-UA, allocation, accounting or GIS service is called. Saving an
analysis stores only the data the document already contains. Live tags,
setpoint writes, production allocation, tariff feeds and corporate reporting
remain opt-in integration boundaries with an operator-supplied endpoint.

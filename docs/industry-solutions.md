# Industry solutions

Open **Data source → Industry solutions** to start from an industry workflow.
Each card opens a synthetic sample or, where no safe sample exists, the local
file tab. The catalog is a starting point, not a certified industry model.

## Catalog

| Industry | Opens | Focus |
| --- | --- | --- |
| Manufacturing | Production Line | Yield, defects, OEE, downtime |
| Oil and gas | Energy Field | Decline, water cut, energy use, well spacing |
| Energy | Energy Field | kWh, tariff, pressure, drilling days |
| Chemicals | Process Line | Temperature, pressure, flow, output |
| Pharmaceuticals | Plate Assay Run | Dose response, inhibition, replicates, quality |
| Life sciences | Plate Assay Run | Replicates, controls, dose series, quality |
| Healthcare | Local CSV/JSON file | Waiting time, activity, cost, outcomes |
| Logistics | Distribution Network | Demand, coverage, delivery dates, centres |
| Transportation | Distribution Network | Delivery dates, straight-line distance, demand |
| Supply chain management | Distribution Network | Demand, allocation, delivery cadence, stock risk |
| Financial services | Private Banking Clients | Portfolio, segments, trades, activity |
| Retail | Retail Sales | Sales, margin, discount, regions |
| Research and development | Plate Assay Run | Compounds, doses, replicates, quality |

For directional survey separation in oil and gas, open the **Well Survey Pad**
sample from **Sample analyses**. It adds the **Well path separation** section in
Stats. See `docs/well-path-separation.md`.

## What is delivered

- An in-app catalog with all 13 capabilities in backlog order.
- Synthetic samples for 12 industries and a local-file path for healthcare.
- The existing statistics, preparation, visualization and dashboard workspaces
  operate on the chosen table. No fixed industry schema is required.
- Tests compare the catalog with `docs/features.json` and check that every
  sample opens with rows.
- ADR 0010 records why the catalog is not 13 vertical applications.

## Integration-backed boundaries

These are not bundled and are not simulated:

- LIMS, EMR/EHR, clinical coders and patient-data services.
- SCADA, historian, OPC-UA and live asset telemetry.
- Market-data, trading, payment and core-banking feeds.
- Routing, travel-time and transport-management services.
- Retail point-of-sale and supply-chain planning systems.

Load an export locally, or connect through a future opt-in integration. The app
does not send data to a remote service without an explicit user action.

## Limits

- The catalog gives a workflow and a sample, not an industry data model,
  regulatory rule or certified calculation.
- Healthcare requires a de-identified file; no patient data is bundled. The app
  does not de-identify data for you.
- Logistics and transportation distance is straight-line. Road distance,
  travel time and route optimisation need a routing service.
- Oil and gas survey separation is geometric. Survey error and collision
  standards are not modelled.
- Samples are synthetic and must not be used as benchmarks for real operations.

## Verification

1. Open **Data source → Industry solutions**.
2. Confirm 13 cards appear in backlog order, from Manufacturing to Research and
   development.
3. Open **Retail**. Confirm the title is **Retail Sales**, the table has 950
   rows, and the auto-generated pages use sales, profit and region columns.
4. Open the catalog again and choose **Healthcare**. Confirm the **CSV / JSON
   file** tab opens and the notice says no patient data is bundled and a
   de-identified local file is required.
5. Open **Oil and gas**, then open **Well Survey Pad** from Sample analyses.
   Confirm the well-path section reports 600 ft for the closest pair.

Automated coverage is in `test/industrySolutions.test.ts` (5 tests): exact
capability coverage and order, unique ids and required fields, valid sample
builds, the healthcare file prerequisite, and the survey sample reference.

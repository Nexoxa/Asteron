# Manufacturing analytics

Asteron ships a **Production Line** sample that turns the generic engines (aggregation, filtering, marking, process control, statistics and alerts) into a manufacturing workflow. It is a bundled, synthetic sample, not a connector to a plant system.

## Dataset

`src/lib/data.ts` builds `Production Line` from a fixed seed (`66009`), so the same document opens with the same numbers every time:

- 1,200 work orders over 12 weeks (2026-06-01 onwards), 6 machines across 3 lines (Stamping, Machining, Assembly), 3 shifts and 4 products.
- `Planned Units`, `Actual Units`, `Defective Units`, `Downtime Min`, `Cycle Time Sec`.
- Derived measures: `Yield %` (first-pass good units over actual units), `Defect Rate %`, `Efficiency %` (actual over planned), `Availability %` (shift minutes minus downtime over shift minutes) and `OEE %`.
- `Defect Type` (Dimensional, Surface finish, Assembly, Material, Electrical; `None` when an order carries no defects), so the attribute p-chart monitors how often a chosen failure mode appears across work orders.

### Assumptions

- A shift is 480 minutes. Downtime stays below that, so availability is never negative.
- Machines carry different baseline yields and downtime ranges; night shifts lose 25% more time to changeovers and run slightly slower.
- `Yield %` is a first-pass quality yield (good / actual), which is why it stays at or below 100 while `Efficiency %` can exceed 100 when the line beats plan.
- `OEE %` is availability × performance × quality, clamped to 100.
- All values are synthetic. No customer operational data is committed.

## Pages

`analysisFor()` authors three pages:

| Page | Content |
| --- | --- |
| **Production performance** | Planned/actual unit KPIs, first-pass yield and OEE; yield by line over time; actual vs planned units by machine (bullet); yield loss by machine (waterfall); downtime Pareto. The text names the alerts threshold on OEE. |
| **Quality** | Defective units, mean defect rate, cycle time and work-order KPIs; defect-type Pareto; defect rate by machine and shift with a Machine → Shift drill path; defect rate heat map; cycle-time box plot; work-order table. The text points at the Process tab p-chart on `Defect Type`. |
| **Equipment & efficiency** | Downtime by machine over time; downtime vs yield scatter; OEE gauge; availability by machine; planned vs actual units by product; cycle-time trellis by shift; yield cross table. |

## Capability mapping (issue #66)

| Capability | Where |
| --- | --- |
| Production performance analysis | Production performance page and KPIs |
| Production yield analysis | `Yield %`, yield by line over time, yield cross table |
| Manufacturing process monitoring | Process tab control charts (I-MR, X-bar/R, p/c/u) on cycle time and `Defect Type` |
| Quality analysis | Quality page: defect-rate heat map, box plot, cross table |
| Defect identification | Defect-type Pareto and `Defect Type` column |
| Production efficiency analysis | `Efficiency %`, planned vs actual bullet |
| Machine performance monitoring | Downtime by machine, trellis by shift, yield loss by machine |
| Equipment performance analysis | Availability, downtime and OEE views |
| Process optimization | Actual vs planned targets (bullet) and the OEE gauge |
| Root-cause investigation | Marking, drill-down Machine → Shift, details-on-demand and reference bands |
| Production variability analysis | Cycle-time box plot, trellis and control charts |
| Manufacturing KPI monitoring | KPI cards and threshold alerts over the filtered scope |

## Reproducing

1. `Data → Data source…` (or the toolbar **Data source**), choose the **Production Line** sample and load it.
2. The three pages appear as tabs; KPI cards, the yield line, bullet, waterfall, Pareto, heat map, box plot and trellis render from the filtered rows.
3. Filter `Machine` to `Press 04`; the KPI and charts follow the filtered scope.
4. On **Quality**, click a machine in the defect-rate bar to drill from Machine into Shift; the breadcrumb reads `All › Machine: Press 04` and Night shows the highest defect rate.
5. Open **Process**, switch to the attribute p-chart, pick `Defect Type` as the defect column and one defect type (for example `Assembly`) as the defective value; pick `Cycle Time Sec` for X-bar/R.
6. Add an alert on `OEE %` below 78 to see the in-app notification.
7. `npx vitest run test/industry.test.ts` covers the dataset invariants, the authored roles and the default filters.

## Limitations

- Live plant connectors (MES, historians, OPC-UA) are not shipped; this is a local sample. Importing plant exports through CSV/JSON works today.
- No batch genealogy or work-order scheduling. Predictive maintenance, reliability engineering, process engineering and energy analytics are available in the Statistics panel, with the **Pump Fleet Reliability**, **Process Line** and **Energy Field** samples. Fitted failure models stay in Model development and the model registry, not in the reliability defaults.

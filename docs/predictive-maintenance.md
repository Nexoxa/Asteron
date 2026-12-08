# Predictive maintenance

The **Statistics → Predictive maintenance** workspace turns an equipment event
table into health, condition, degradation, trend, failure-interval and priority
analysis. It reads the rows in the current Statistics scope (all rows, the
marked selection or the unmarked remainder), so filters apply first. Every
figure is computed locally; no maintenance system, telemetry feed or vendor API
is called, and no row is sent anywhere.

## Inputs

- **Equipment** — the machine, asset or unit identifier. `Machine`, `Equipment`,
  `Asset`, `Unit`, `Pump`, `Compressor` and `Tool` are preferred over a
  production `Line` column, which is used when no machine column exists.
- **Date** — the event date. Rows without a readable date are skipped and
  counted, because every calculation here is over time.
- **Failure flag** — `1`/`0`, `true`/`false`, `yes`/`no` and worded values such
  as `Failure`, `Breakdown` or `Fault` are all understood. Without it, events are
  still counted but no failure history exists.
- **Downtime** — repair or downtime minutes for the event.
- **Condition measure** — a numeric reading such as yield, cycle time,
  vibration, temperature, pressure or efficiency.
- **Criticality** — an optional class column (`Critical`, `High`, `A`, `1`…) that
  raises priority.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Equipment health monitoring | The **Equipment health** table: events, failures, MTBF, MTTR, availability, last failure and days since per machine, over the observed window between the first and last event in scope. |
| Equipment failure prediction | **Failure forecast** estimates the next failure from observed inter-failure intervals, with mean interval, next due date, days due, overdue/soon status and a confidence grade based on the number of intervals. |
| Condition monitoring | **Condition monitoring** compares each machine's latest reading with warning and critical limits (higher is worse). Limits start at the 90th/95th percentile of the latest readings and are editable. |
| Machine degradation analysis | **Machine degradation** fits a least-squares trend per machine over its readings in date order, reports the fitted change and slope per event, and labels the direction. A **Degrading when the measure is** choice separates "lower is worse" measures (yield, quality, efficiency) from "higher is worse" ones (cycle time, vibration). |
| Maintenance trend analysis | **Maintenance trend** buckets events, failures, failure rate and downtime by month or ISO week, and compares mean failures per bucket in the earlier and most recent half. |
| Abnormal equipment behaviour detection | **Abnormal equipment behaviour** flags readings beyond 3.2 robust standard deviations using a median/MAD z-score, so a few extreme readings do not mask the rest. |
| Predictive failure modelling | Interval extrapolation runs locally and is labelled a heuristic, not a probability. For a fitted model, use **Model development** or **Supervised** on labelled history, and **Model registry** for approval, versions and monitoring rules. Live condition feeds remain integration-backed. |
| Maintenance prioritization through analytical workflows | **Maintenance priority** ranks equipment 0–100 from normalised failure frequency and mean repair downtime, plus due/overdue forecasts, condition trend, condition band and criticality. Each row states its reasons and a band: Critical, High, Watch or Normal. |

## Workflow

1. Open **Stats** and scroll to **Predictive maintenance**.
2. Confirm the equipment, date, failure, downtime, condition and criticality
   columns; override any guess.
3. Read the summary: equipment, events, failures, downtime, availability,
   overdue, degrading, abnormal readings, condition alerts and high priority.
4. Work down **Maintenance priority**, opening the reason text for each machine.
5. Review health, trend, degradation and abnormal readings for the evidence
   behind the ranking.
6. Set the **As of** day and **Horizon (days)** to review the failure forecast.
7. Set **Warning at** and **Critical at** for the condition measure you care
   about.

## Methods and limits

- **Observed window** is the span from the first to the last event in scope, in
  days, inclusive. MTBF is the mean gap between consecutive failure dates and is
  empty with fewer than two failures. MTTR is the mean downtime of failed events.
- **Availability** is `(window minutes − downtime minutes) / window minutes`,
  clipped to 0–100%. It is observed availability over the window, not
  nameplate or scheduled availability, and a missing downtime value counts as
  zero downtime.
- **Failure rate** is failures per 30 days of the observed window; the trend
  table reports failures as a share of events in each bucket.
- **Degradation** needs at least three numeric readings per machine. The fitted
  change is `slope × (readings − 1)` relative to the first value, so one noisy
  final reading cannot invert the direction. Trends are per event order, not per
  day, and no seasonality or change-point model is applied.
- **Abnormal readings** need at least five readings and a non-zero median
  absolute deviation; with a perfectly flat measure nothing is flagged.
- **Condition bands** use the latest reading per machine: `>= critical` is
  Critical, `>= warning` is Warning. The limits are swapped if entered in the
  opposite order.
- **Failure forecast** extrapolates the mean interval from the last failure.
  Confidence is low under four intervals, medium under eight, high at eight or
  more. It says nothing about cause and does not model usage, load or repairs.
- **Priority score** is a transparent weighted sum capped at 100; it is an
  ordering aid, not a probability of failure or a work-order system. It uses
  only the columns in scope, so criticality appears only when a column supplies
  it.

## Reproducible manual verification

1. Open the **Production Line** sample and select **Stats**.
2. Scroll to **Predictive maintenance**. Confirm `Machine`, `Date`, `Failure`,
   `Downtime Min` and `Yield %` are selected and the summary reports 6
   equipment, 1,200 events, 379 failures, 55.3 d downtime, 89.0% availability,
   1 overdue and 6 high-priority machines.
3. Confirm the priority table ranks `Press 04` (75, Critical) with "69 failures
   in 84 days · 101 min mean repair · next failure past due (2026-08-22)".
4. Switch **Bucket** to `Week` and confirm weekly periods replace the monthly
   ones; switch **Equipment** to `Line` and confirm the health table groups by
   Machining, Assembly and Stamping instead of the six machines.
5. Set **Warning at** `95` and **Critical at** `96`; confirm four machines are
   Critical and one is Warning, and **Condition alerts** shows 4.
6. Set **Horizon (days)** to `0`; confirm only the overdue machine is reported
   as overdue and the rest read OK.
7. Tab through the column selects, bucket/direction selects, date, horizon and
   limit inputs; confirm focus is visible and the selects open with Enter.

Automated coverage is in `test/maintenance.test.ts`: column guessing (including
machine over line), failure-flag parsing, extraction and skipping, health
metrics, monthly and ISO-week trends, fitted degradation and direction
stability, robust outliers, condition bands and percentiles, failure forecasts,
and priority scoring with reasons.

## Offline and privacy

Event rows stay in the renderer. The workspace calls no telemetry, CMMS, EAM or
vendor service, and saving an analysis stores only the data the document already
contains. Live condition feeds, work-order integration and scheduled scoring are
opt-in integration boundaries with an operator-supplied endpoint.

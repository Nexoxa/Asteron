# Real-time visualization

Every visualization reads the current table. When a live URL source adds or
replaces rows, charts, KPIs, trend lines, tables, alerts and dashboards render
again from the new rows. No separate live-chart mode is needed.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Live charts | Every chart type on a page uses the live table. A line, bar, combo or scatter chart refreshes after each successful poll. |
| Streaming line charts | Use a **Line** chart with the event time on the category axis and the sensor or event measure on the value axis. New events extend the line. |
| Live KPI monitoring | Use a **KPI** card with a sum, mean, latest or other aggregation. The card value changes when rows arrive. |
| Real-time trend visualization | Use a line or trend chart over the event time column. The **Time series** section adds trend, moving averages, seasonality and forecasts over the same rows. |
| Time-based monitoring | Keep a timestamp column and use a date filter or the time-series buckets. Freshness is separate from event time. |
| Streaming dashboards | Put live charts and KPIs on one page. Every visual on that page reads the appended table. |
| Live operational dashboards | Add KPI cards, a line chart, a details table, threshold alerts and authored text to an operations page. The live badge and last-update age stay in the status bar. |

The live source controls, append/dedupe rules, freshness badge, buffer cap,
pause/resume, timeout, retry delay and filter widening are in
`docs/real-time-ingestion.md`.

## Reconnect and backpressure

- Reconnect is automatic. After a failure the source retries with a growing
  delay (`interval × 2ⁿ`, capped at 120 s), then returns to the normal interval
  after a success.
- Only one request is in flight. A slow poll delays the next one instead of
  stacking requests.
- Append mode keeps the newest 50,000 rows and exposes the dropped count.
- `LIVE`, `STALE`, `ERROR` and `PAUSED` badges make stale data visible. The
  summary shows the last-update age and failure count.
- These rules are documented and tested in `test/refresh.test.ts` (11 tests) and
  verified against a local endpoint in issue #73.

## Verification

1. Start an endpoint with a timestamp and one numeric measure. Each request
   should add one row.
2. Load the endpoint, choose append mode and a 5-second interval, and set a key
   that is unique per event.
3. Add a **Line** chart with the timestamp and measure, and a **KPI** card with
   the latest or mean measure.
4. Confirm the line extends and the KPI changes after each poll. Confirm the
   status bar shows `LIVE` and a recent update age.
5. Stop the endpoint. Confirm `ERROR` and a stale age. Restart it with new
   timestamps; confirm the line and KPI recover without a reload.
6. Pause and confirm the chart and KPI stop changing; resume and confirm they
   continue.

## Limits

- The shipped transport is HTTP polling, not server push. A chart updates at the
  poll interval, not at the instant an event occurs.
- Every poll re-renders from the current table. Very large tables cost more to
  aggregate; the 50,000-row buffer limits memory, not render time.
- There is no built-in history store. A saved analysis keeps the source settings;
  rows are held in memory.
- Event time comes from the data, not from the poll time. Late or out-of-order
  events are placed by their own timestamp.

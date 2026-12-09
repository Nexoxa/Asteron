# Real-time data ingestion

Asteron can poll an HTTP CSV or JSON endpoint as a live source. The source is
opt-in: the app makes no request until the user loads a URL, chooses an
interval and leaves the source unpaused. Data stays in the renderer; there is no
Asteron server.

The live controls sit in the status bar: a state badge, a freshness summary,
the poll interval, replace or append mode, an optional key column, pause/resume
and **Refresh now**.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Ingest streaming data | **Data source → Endpoint URL** loads an HTTP CSV or JSON payload. The status bar then polls it at 5 s, 15 s, 30 s, 1 min, 5 min or 15 min, or stays manual. |
| Connect to live data sources | The endpoint must allow CORS. Each request starts from the browser, has a 15-second timeout and re-applies the documented preparation steps. |
| Process continuously arriving events | **Append rows** merges each payload into the current table. An optional key column skips events whose key already exists, and a 50,000-row buffer keeps the newest rows and reports drops. |
| Incorporate industrial sensor data | Poll a sensor endpoint with one row per reading and columns such as `ts`, `temperature_c`, `pressure_bar`, `vibration_mm_s` and `line`. The existing Statistics, Process and time-series workspaces then operate on the live table. |
| Analyse operational event streams | Filters, marking, charts, statistics, alerts and the other workspaces use the current rows after every successful update. When the user has not narrowed the filters, the default filters widen to include new rows; user filters are kept. |
| Process time-dependent data | Keep a timestamp column and use the **Time series** workspace for buckets, trend, seasonality, autocorrelation, window anomalies and forecasts. Freshness is shown separately from event time. |

## Controls and semantics

- **Interval.** 5 s to 15 min, or manual only. A newly loaded source starts in
  manual mode; live polling is always an explicit choice.
- **Mode.** `Replace rows` replaces the table with each payload. `Append rows`
  keeps the current table and adds new events.
- **Key column.** In append mode, an incoming row whose key already exists is
  skipped. Empty keys are appended. With no key, every incoming row is
  appended, so use a key for cumulative endpoints.
- **Buffer.** Append mode keeps the newest 50,000 rows. Rows removed from the
  front are counted in the source tooltip; the data is not written to disk.
- **Freshness.** The badge is `LIVE` while data is recent, `STALE` when the last
  success is older than twice the interval (at least 30 s), `ERROR` after a
  failed request, `PAUSED` when paused and `MANUAL` without an interval. The
  summary states the last update age or the failure count.
- **Backoff.** After `n` failures the next attempt waits
  `interval × 2^n`, capped at 120 s. A success resets the failure count and
  resumes the normal interval.
- **Concurrency.** Only one request runs at a time. A slow request cannot stack
  more requests behind it; the next poll starts after the previous one ends.
- **Timeout.** A request that does not answer in 15 s is aborted and counted as
  a failure.
- **Preparation.** Each payload is parsed and the recorded cleaning and
  transform steps are applied before it is shown. Append mode is intended for
  event rows; a row-collapsing transform (group and aggregate, pivot) should use
  replace mode, because preparing each small payload separately can change the
  result.
- **Filters.** If the user has not changed a filter, the default filters are
  rebuilt after an update so new rows are visible. Once a filter is changed,
  it is kept and can hide new rows by choice.

## Limits

- The shipped transport is HTTP polling. WebSocket and server-sent events are
  not implemented; they remain opt-in integration boundaries, as do SCADA,
  OPC-UA, historian and message-broker connectors.
- The endpoint must allow cross-origin requests. Credentials, custom headers and
  server-side authentication are not part of this source.
- The source is held in the analysis document as its URL, interval, mode, key
  and counters. The rows are held in memory only; closing the page discards
  them unless the analysis is saved.
- Polling is not a delivery guarantee. A missed poll is not replayed; the next
  payload must contain the events the user needs, or use a key and a cumulative
  endpoint.
- The 50,000-row buffer is a memory guard, not a long-term archive.

## Reproducible manual verification

1. Start a local CORS-enabled CSV endpoint that adds one sensor row per
   request. Use columns `id,ts,temperature_c,pressure_bar,vibration_mm_s,line`.
2. In Asteron, open **Data source → Endpoint URL**, enter the URL and press
   **Fetch**. The status bar shows `MANUAL` and the row count.
3. Choose **Append rows**, set the key to `id`, then choose **every 5s**.
   Confirm the badge becomes `LIVE`, the summary shows the last update age, and
   the visible row count grows by one per poll. Repeated IDs are skipped.
4. Pause. Confirm the badge is `PAUSED`, the row count stays fixed and the
   summary says `paused`. Resume; the count grows again.
5. Stop the endpoint. Confirm `ERROR`, a failure count, a stale last-data age
   and a retry after the backoff rather than every 5 s.
6. Restart the endpoint with new IDs. Confirm the badge returns to `LIVE`, the
   failure count clears and the new rows appear.
7. Change a filter to a single category, then let a poll arrive. Confirm the
   filter is kept. Reset filters; confirm new rows become visible again.
8. Open **Stats** and the **Time series** workspace on the `ts` and sensor
   columns; confirm they use the live rows.
9. Tab to the interval, mode, key, pause and refresh controls; confirm each has
   a visible focus ring and a screen-reader label.

Automated coverage is in `test/refresh.test.ts` (11 tests): payload parsing,
HTTP errors, preparation replay, minute-to-second document migration, due and
pause rules, exponential retry delays, live/stale/error/waiting summaries,
append with key de-duplication, no-key append, buffer cap and new columns.
`test/automation.test.ts` covers the scheduled analysis path.

## Offline and privacy

No request is made until the user loads an endpoint. The URL and counters are
stored in the analysis document; credentials are not requested and rows are not
uploaded. All calculations stay in the renderer. Live push feeds, authentication
and broker connectors remain opt-in integration boundaries.

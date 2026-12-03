# ADR 0003 — Alerts are threshold rules carried by the document

- Status: accepted
- Date: 2026-12-03
- Related: issue #120 (Alerts and notifications), `src/lib/alerts.ts`, `src/components/AlertsPanel.tsx`

## Context

Analysts expect a chart or a page to tell them when a number crosses a line, not only to show it. A threshold rule has to survive save and reload, follow the filters and marking, and not fire on a stale copy of the data. Delivery outside the workspace (webhook, email, chat) needs a remote service, and the project keeps every remote call opt-in.

## Decision

A rule is analysis content and lives on the document beside `dataset`, `pages` and `parameters`.

1. **A rule watches one aggregate over the filtered scope.** `AlertRule` carries `measure`, `agg`, `op` (`above`/`below`), `threshold` and `enabled`. Without a measure the rule watches the row count; the aggregate is otherwise the same `aggValue` the charts use, so a rule and a bar cannot disagree about what "sum of Sales" means.
2. **Evaluation is pure and unit-tested.** `evaluateAlert` returns the aggregate, and the trigger state; `evaluateAlerts` maps the rules over one filtered row set. A disabled rule and a non-finite aggregate stay quiet instead of firing on 0.
3. **Notifications are in-app only by default.** The workspace announces a rule that *starts* to trigger while the document is open; opening a document records the current state silently, so a saved rule does not replay old notifications. The Alerts panel always shows the live value and status.
4. **Rules are undoable document state.** The Alerts panel edits them through the same `commit` path as pages, so undo/redo, bookmarks and saved `.asteron` documents cover them. A rule whose measured calculated column is removed is dropped with the column.
5. **Integration-backed delivery is a prerequisite, not a promise.** Webhook, email and chat delivery are documented as capabilities that need a connected, user-authorized service; nothing is sent from the workspace on its own.

## Alternatives considered

- **Page- or chart-local alert settings outside the document.** They would not survive save, undo, bookmarks or a data source change, and would be invisible to a reopened analysis.
- **Condition evaluation inside each renderer.** Charts already receive filtered rows and would compute the same aggregate several times, with the risk that a chart and the alert panel disagree.
- **A background scheduler that polls on a timer.** Nothing runs in the background while the document is closed, so polling would be a false promise of monitoring; evaluation on data, filter and rule changes is honest.
- **Shipping a built-in webhook sender.** It would send user data to a remote endpoint without an explicit connection and credentials.

## Consequences

- Alert rules are inspectable JSON and behave like any other document field for undo, bookmarks and save.
- The evaluation seam is one function, so an integration-backed notifier can subscribe to rule transitions later without changing the rule model.
- Delivery through a webhook, email or chat is explicitly incomplete until a service is connected; the panel says so.

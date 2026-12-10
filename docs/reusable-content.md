# Reusable content

Asteron reuses work locally. Templates, scripts and models stay on this device,
and a saved analysis is a portable `.asteron` file. No reusable object stores
customer rows or credentials.

## Page templates

Open **Templates** in the toolbar, or **Insert → Page templates…**.

- **Save current page** stores the page title, text, visualizations and dashboard
  components under a name.
- **Apply** creates a new page with new visual and component ids. The current
  data and filters are used.
- If a visual references a column that the current table does not have, it is
  skipped. The row shows the missing columns and the number of skipped visuals
  before you apply.
- The library keeps up to 30 templates in this browser. It stores definitions
  only, never data rows, filters, URLs or credentials.
- Delete a template with the ✕ button. Deleting does not change pages already
  created from it.

A template is useful for a standard overview, an operations page, a KPI layout or
a navigation page with buttons. It is not a data connection and does not include
the source table.

## Capability map for issue #121

| Capability | Where it is available |
| --- | --- |
| Reusable data connections | The URL source (URL, interval, mode, key) is saved in the `.asteron` document. Reopen the analysis to reuse it. |
| Reusable data functions | Calculated columns and formulas are recorded with the table. Reusable scripts are kept in the local script library. |
| Reusable visualizations | A page template stores each visualization spec, including type, columns, aggregation, references and layout width. |
| Reusable Mods | Not shipped. Custom visual components need the extension SDK, which stays an opt-in, integration-backed boundary. |
| Reusable dashboard templates | The page template library. |
| Shared analytical applications | Save and open `.asteron` documents. They contain data, pages, filters, parameters, map layers and bookmarks. |
| Reusable scripts | The local script library stores script text and runtime only. It does not store credentials or data. |
| Reusable statistical models | The model registry stores model definitions and run metadata locally. |
| Centralized analytical content | Local templates, scripts, models and documents. A shared multi-user library needs a trusted server with permissions; it is not simulated. |

## Recommended workflow

1. Build and review a page on one table.
2. Save it as a template with a clear name, such as `Monthly operations`.
3. Open the target table.
4. Apply the template. Read the missing-column warning and the skipped count.
5. Rename columns or remove skipped visuals only if the target table differs.
6. Save the analysis as `.asteron` if the reused page must travel with the data.

## Verification

1. On Energy Field, open **Templates**, enter `Energy overview` and save.
   Confirm the row reports 11 visuals.
2. Apply it. Confirm a new **Energy overview** page tab appears and the canvas
   has the text card plus 11 visual cards.
3. Open a table with different columns and apply the same template. Confirm the
   missing columns are listed and only the compatible visuals are counted.
4. Delete the template. Confirm the applied page remains.
5. From **Data source → Industry solutions → Healthcare**, choose a local
   synthetic file with columns `service,wait_days,activity,cost`. Confirm 4 rows
   and 4 columns load and the page title uses the file name.

Automated coverage is in `test/pageTemplates.test.ts` (6 tests): empty input,
definition-only storage and round-trip, malformed and capped libraries, column
fit and skipped visuals, new ids on apply, and component copy/remove/upsert.

## Limits

- Templates are local to this browser profile. They do not sync.
- A template matches columns by exact name. It does not infer renamed columns.
- The library is capped at 30 entries.
- Templates do not include data, filters, parameters, alerts, bookmarks or the
  source URL.
- Reusable Mods, a central library and role-based sharing need the extension and
  server boundaries in ADR 0011.

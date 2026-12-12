# Browser-based analytics

This page maps issue #115 to Asteron. The browser build is the same React
renderer as the desktop shell; Electron adds native file dialogs, a menu and the
file association. Nothing analytical runs in the Electron main process, so a
browser session uses the same data engine, visuals, filters and documents.

Start the browser build with `npm run dev` and open <http://127.0.0.1:5273>.
Build and serve the production bundle with `npm run build` and
`npm run preview`. The Vite base is relative, so the same `dist/` also loads
from `file://` and from Electron.

## Capability map

| Scope item | Status | Where it lives |
| --- | --- | --- |
| Open analyses in a browser | Built in | `File → Open` uses the upload input; `.asteron` and earlier `.dxp` files load from a local file. `Data source` loads CSV, TSV, JSON, pasted tables, URL endpoints and the bundled samples. |
| View dashboards | Built in | Pages, authored text, visualization cards, images, hyperlinks, action buttons and embedded pages render in the tab strip. |
| Interact with visualizations | Built in | Click, Shift/Ctrl click and keyboard marks; drill-down with breadcrumbs; drill-through to details; chart-local zoom and hover. |
| Apply filters | Built in | Value lists, pasted lists, expression filters, numeric ranges and date windows in the filter panel, applied to every visual and saved with the document. |
| Explore data | Built in | Data, Details, Statistics, Explore, Process, What-if and Alerts panels, plus Find (`Ctrl+K`). |
| Use browser-based analytical applications | Built in | Authoring and viewing modes; action buttons navigate pages, open panels, clear marking, reset filters and set parameters. |
| Access shared content | Built in, local | A saved `.asteron` file is the shared unit and reopens in any browser. A hosted shared library needs an authenticated server, recorded as an integration boundary in `docs/reusable-content.md`. |
| Use supported authoring capabilities | Built in | Text editing, visualization and component dialogs, parameters, bookmarks, undo/redo, page templates, Find and page tabs. |

## Desktop parity

`npm run desktop:parity` builds the production bundle and runs Electron with
`--dist --parity` in an offscreen window. It sends real Chromium mouse and
keyboard events (`webContents.sendInputEvent`) and checks, in order:

1. Native **File → Open Analysis** loads `test/fixtures/desktop-parity.asteron`
   with two pages, twelve rows, a dashboard action button and an embedded-page
   card.
2. A mouse click on the **Region → East** checkbox leaves 6 of 12 rows and one
   applied filter.
3. A mouse click on a bar marks the 2 rows in that category.
4. A mouse click on the drill bar opens the drill path, and the **All**
   breadcrumb resets it.
5. The action button opens the **Detail** page.
6. `Ctrl+K` opens Find with an input focused; `Escape` closes it.
7. Native **File → Save Analysis** writes the document with the filter, and
   **File → Open Analysis** restores its pages, filter and components.
8. Real mouse clicks start the guided tour, move it to page 2 with **Next** and
   close it with **Exit**.

The run prints one `PASS` or `FAIL` line per step and exits non-zero on a
failure. `ASTERON_PARITY_OPEN` and `ASTERON_PARITY_SAVE` override the fixture and
the output path; the default output is `asteron-parity.asteron` in the system
temp folder. The fixture is synthetic and safe to commit.

`npm run desktop:smoke` remains the faster boot check. The packaged Windows
build is `npm run package:win`.

## Browser checks

The browser path was exercised with real input before this page was written.
The checks that matter for a release:

- Open an analysis with the upload input and confirm the pages, filters and
  components return. The browser cannot automate a native file dialog; use a
  small `.asteron` file such as the parity fixture.
- Resize to 900 × 800 and 640 × 760. The toolbar wraps, the canvas and side
  panels keep working, and popovers stay inside the viewport.
- Drive filters with the mouse and keyboard, mark a bar, drill down and reset,
  and open Find with `Ctrl+K`.
- Check appearance settings (theme, accent, chart palette, reduced motion) and
  reload to confirm they persist under `asteron.appearance`.
- Confirm the embedded-page card creates no frame before **Load**, then shows a
  sandboxed frame and an **↗** link to the same URL.

## Limits

- **Native file dialogs.** A browser uses download and upload instead. This is a
  platform limit, not an application setting.
- **Framing.** An embedded page whose target sends `X-Frame-Options: DENY` stays
  blank in the frame. The card header's **↗** link opens it in a new tab.
- **Shared library and accounts.** There is no hosted account, role model or
  central library. The document file is the sharing mechanism; a team library
  needs an authenticated server.
- **Mods SDK.** New chart types and packaged components need the Mods SDK, which
  is not shipped. The chart registry is the seam where it will attach.
- **Remote services.** URL sources, the optional OpenRouter suggestions and an
  external analysis service are opt-in and must be configured by the user. No
  data is sent without that action.

## Related

- `docs/limitations-prd.md` is the central register of known limits.
- `docs/architecture.md` covers the renderer and native boundary.
- `docs/ui-customization.md` covers appearance, the guided tour and embedded
  pages.
- `docs/reusable-content.md` covers templates and the shared-library boundary.

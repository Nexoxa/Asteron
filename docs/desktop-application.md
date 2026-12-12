# Desktop application

This page maps issue #114 to Asteron. The browser and Electron builds run the
same renderer; the desktop shell adds native file access, operating-system
integration and machine-local preferences. Everything analytical stays local.

## What the desktop build adds

| Capability | Behaviour |
| --- | --- |
| Native menus | **File** (open, open recent, save, export), **Edit**, **View** (zoom, full screen), **Window** and **Help** (About, `F1`). |
| Native dialogs | Open and save analyses, export the filtered rows, and load map layers through the operating system's file dialogs. |
| Document opening | A `.asteron` file opens by double-click, from the command line, or through a second launch. One window handles every open request. |
| Recent analyses | **File → Open Recent** lists up to eight analyses from this machine, newest first. Saves and opens update the list. A file that no longer exists is removed when it is clicked. |
| Window memory | The shell saves the window size, position and maximized state in the Electron profile. A saved position that is no longer on any display is ignored, so the window cannot open off screen. |
| Build information | **Help → About Asteron** or `F1` shows the installed version, the platform, Electron, Chromium and Node versions, and whether this is an installed package or a development build. |
| Security | The renderer is sandboxed with context isolation and no Node access. External links open in the system browser. Permission requests are denied. |

The recent list and the window state are machine-local preferences. They are
stored in the Electron `userData` folder and are never written into an
`.asteron` document, so sharing an analysis does not share paths or window
geometry.

## Capability map

| Scope item | Status | Where it lives |
| --- | --- | --- |
| Windows desktop analyst experience | Built in | The NSIS installer, `.asteron` association, single-instance opening, native menus and dialogs, recent analyses and window memory. |
| Advanced analytical authoring | Built in | Editing and viewing modes, pages, text areas, dashboard components, bookmarks, Find, undo and redo. |
| Data preparation | Built in | Clean and transform steps, keyed joins, calculated columns, a live preview and recorded lineage. |
| Visualization creation | Built in | 29 chart types, the properties dialog, reference lines, bands and markers, and reusable page templates. |
| Statistical analysis | Built in | Descriptive statistics, hypothesis tests, regression, process control, time series and local supervised and unsupervised models. |
| Scripting and data functions | Integration-backed | Python, R and enterprise R run on an external analysis service that the user configures. The local snippet library stores script text only. No runtime is bundled. See `docs/analysis-service.md`. |
| Analysis configuration | Built in | Pages, filters, parameters, map layers, bookmarks, alerts, reports and schedules save in the portable `.asteron` document. |
| Extension support according to the installed version | Not installed | The chart registry is the extension seam. The Mods SDK, packaged components and a stable third-party manifest are not shipped. The About dialog reports this instead of implying support. |

## Verification

Run the desktop checks:

```bash
npm test
npm run build
npm run desktop:parity
```

`npm run desktop:parity` builds the production bundle and drives real Chromium
mouse and keyboard input through the desktop shell against
`test/fixtures/desktop-parity.asteron`. It opens a document, filters, marks,
drills, runs a dashboard action, uses Find, saves through the native menu, opens
the saved file from **Open Recent**, opens **Help → About** with the mouse,
closes it with Escape, and checks the saved window state.

To run the same check against the unpacked package, name the document, because
the synthetic fixture is not shipped in the installer:

```bash
ASTERON_PARITY_OPEN=test/fixtures/desktop-parity.asteron \
  release/win-unpacked/Asteron.exe --parity
```

Check the installed package:

```bash
npm run package:win
```

Install `release/Asteron-Setup-2.42.0.exe`, then:

1. Double-click an `.asteron` file. Asteron opens with the document and the file
   appears first under **File → Open Recent**.
2. Resize and move the window, close Asteron and open it again. The window
   returns to the same size and position. Maximize before closing to restore it
   maximized.
3. Press `F1`, or use **Help → About Asteron**. The dialog shows the installed
   version, `Windows desktop build`, the Electron, Chromium and Node versions,
   and the eight capabilities above. Escape or **Close** closes it.
4. Disconnect a second monitor and open a window that was saved on it. Asteron
   opens on the remaining display at the saved size, not off screen.
5. Uninstall Asteron. The `.asteron` association and Explorer's **Open with**
   entry are removed, so the extension no longer points at a deleted program.

## Keyboard and focus

- `Ctrl+O` opens, `Ctrl+S` saves, `Ctrl+Shift+E` exports the filtered rows and
  `F1` opens About. The native menu shows the same shortcuts.
- The About dialog focuses **Close** on open, closes with Escape, and uses
  `role="dialog"` with `aria-modal`.
- Every menu is reachable from the keyboard through the native menu bar.

## Limits

- The evidence build is Windows x64. macOS and Linux packages are not produced.
- The installer is not code-signed, so Windows SmartScreen can warn.
- There is no auto-update, crash upload or telemetry. Updates are manual.
- Python, R and enterprise R need the external analysis service. Scripting does
  not run inside the desktop process.
- The Mods SDK is not shipped. Extension support is limited to the built-in
  chart registry and dashboard components.
- One window and one analysis document are active at a time.

## Related

- `docs/limitations-prd.md` is the central register of known limits.
- `docs/adr/0013-desktop-shell.md` records the decisions.
- `docs/architecture.md` describes the Electron trust boundary.
- `docs/analysis-service.md` describes the scripting service contract.
- `docs/browser-analytics.md` covers the browser client.

# ADR 0013 — Desktop shell identity and local preferences

- **Status:** Accepted
- **Date:** 2026-12-12
- **Context:** Issue #114, desktop application

## Decision

The desktop shell owns operating-system integration and machine-local
preferences. The analysis document stays portable.

1. **Build facts come from the installed package.** The About dialog reads the
   version and runtime from the Electron main process, and the web bundle reads
   the version injected at build time from `package.json`. The old hardcoded
   version is removed. The dialog also reports Electron, Chromium and Node
   versions and whether the build is an installed package or a development
   build.
2. **Capability status is explicit.** About lists the eight capabilities from
   issue #114 and marks each one as built in, integration-backed or not
   installed. The Mods SDK is not presented as available.
3. **Recent analyses are machine-local.** The main process keeps up to eight
   paths in `userData/recent-analyses.json`. Paths are deduplicated
   case-insensitively, newest first. A missing file is removed from the list
   when it is clicked, and an error names the path. The list never enters an
   `.asteron` document.
4. **Window geometry is machine-local.** Size, position and maximized state are
   stored in `userData/window-state.json`. On launch, the position is used only
   when the window overlaps a current display by at least 80 by 40 pixels;
   otherwise the saved size is kept and the window is centred by the window
   manager. The minimum size stays 1080 by 680.
5. **Verification uses a temporary profile.** `ASTERON_USER_DATA` redirects both
   preference files so a parity or smoke run cannot change the tester's real
   list or window position.
6. **No new network path.** Recent-file labels are basenames in the native menu.
   About reads local process facts. No telemetry, update check or upload is
   added.

## Alternatives considered

- **Store recent files in the document.** Rejected: a shared analysis would
  expose the author's local paths and would make the same document behave
  differently on another machine.
- **Store the list in renderer `localStorage`.** Rejected: the native menu is
  built in the main process, and a path list is a desktop concern. One store is
  simpler to validate.
- **Remove missing files on launch by checking every path.** Deferred: eight
  file checks are cheap, but a disconnected network drive can block the launch.
  The list is cleaned when the reader clicks the entry.
- **Restore the position blindly.** Rejected: a laptop that was docked to a
  second monitor would open the window where no display exists.
- **Bundle Python or R.** Rejected for this release: it would add hundreds of
  megabytes and a second execution trust boundary. The external service
  described in `docs/analysis-service.md` stays opt-in.
- **A custom About window.** Rejected: a renderer dialog shares the theme,
  keyboard handling and test path with the rest of the app.

## Consequences

- The recent list contains local paths in the Electron profile. It is not
  encrypted; anyone who can read the profile can read the paths. No file
  content is stored.
- The window position is restored from a file that a user can edit. Invalid
  values are ignored, and sizes below the minimum are raised.
- The parity check now writes to a temporary profile, so it does not leave a
  saved analysis in the tester's recent list.
- Extension support, hosting, code signing and auto-update remain separate
  work.

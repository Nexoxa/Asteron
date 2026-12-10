# ADR 0012 — Interface appearance and guided interfaces

- **Status:** Accepted
- **Date:** 2026-12-10
- **Context:** Issue #117, user-interface customization

## Decision

Asteron separates the analysis document from the reader's interface.

1. **Appearance is local.** Theme, accent color, chart color scheme and reduced
   motion live under the `asteron.appearance` key in this browser profile. They
   are not written into `.asteron` files, so two people can open one analysis
   with different themes and neither changes the other's view.
2. **Three themes, six accents, four chart palettes.** The themes are light, dim
   workspace and high contrast. The dim theme darkens the chrome and canvas but
   keeps cards and side panels light, because chart text and marks use fixed
   ink colors. The high-contrast theme strengthens borders, text and the focus
   ring. Chart palettes are the default set, the Okabe–Ito color-blind-safe set,
   a warm set and a cool set.
3. **No CSS injection.** The dialog writes a fixed set of CSS custom properties
   (`--accent`, `--accent-bright`, `--accent-weak`, `--accent-ink`) and two root
   attributes (`data-theme`, `data-motion`). Stored values are validated against
   the allowed names before use.
4. **Guided interfaces reuse pages.** A guide is the ordered list of pages, with
   each page's first text line as its step note. Starting the guide opens the
   first page; Next, Previous, the arrow keys and Escape move through it. Nothing
   new is stored, so authors build a guide with pages, text areas and action
   buttons.
5. **Embedded pages are opt-in and sandboxed.** An embedded-page component stores
   a URL. The iframe is created only when the reader presses Load, uses
   `sandbox="allow-scripts allow-forms allow-popups"` without same-origin access
   and sends no referrer. Only http(s) URLs without credentials are accepted. The
   card header carries an open-in-new-tab link to the same URL.

## Alternatives considered

- **Store the theme in the document.** Rejected: a dashboard shared by a team
  would force one person's color choice on everyone, and a dark document would
  fight the fixed chart ink colors.
- **A free-form theme editor with arbitrary CSS.** Rejected: it would need a
  sanitizer, a migration path and a contrast check, and it breaks the Electron
  and browser parity the issue asks for.
- **Full dark mode for cards and charts.** Rejected for this release: chart
  components draw with fixed dark labels, so dark cards would hide marks. The
  dim theme keeps data surfaces light and the document states this limit.
- **A stored guide definition with branches and validation.** Deferred: the page
  order plus text areas and action buttons already covers guided analytical
  interfaces. A branching guide belongs with the automation work.

## Consequences

- The theme applies after the first React render, so a reload can show one light
  frame before the dim theme. The value is read once at startup.
- Changing the chart palette remounts the canvas so memoized chart colors are
  rebuilt. Chart-local zoom and hover state reset on a palette change.
- Embedded pages depend on the target site allowing framing. Sites that send
  `X-Frame-Options: DENY` stay blank; the card header's **↗** link opens the URL
  in a new tab instead.
- Mods, custom chart components and a shared central theme catalog remain
  integration or extension work, as recorded in `docs/ui-customization.md`.

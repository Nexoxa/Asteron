# User-interface customization

This page maps issue #117 to Asteron. Each capability is either built in, or it
names the prerequisite it needs. Asteron stays local-first: appearance is stored
on this machine and no remote service receives data.

## Appearance

Open **Appearance** in the title bar, or **View → Appearance…**. Changes apply at
once and are stored under the browser key `asteron.appearance`. They are not
written into `.asteron` documents, so the same analysis can look different for
each person.

| Setting | Options | Notes |
| --- | --- | --- |
| Theme | Light, Dim workspace, High contrast | Dim darkens the title bar, menus, toolbar, canvas, tabs and status bar. Cards and side panels stay light so chart labels and marks keep contrast. High contrast darkens text and strengthens borders and the focus ring. |
| Chart colors | Default, Color-blind safe, Warm, Cool | The default set is the shared palette. Color-blind safe uses the Okabe–Ito set. Changing the set rebuilds the charts. |
| Accent | Teal, Blue, Violet, Rose, Amber, Slate | The accent sets `--accent`, `--accent-bright`, `--accent-weak` and `--accent-ink`, which drive buttons, tabs, focus and selection. |
| Reduce motion | On, Off | Removes interface transitions and animations. The operating system's reduced-motion setting is also respected. |

A damaged or unknown stored value falls back to the default for that field. The
dialog validates every value against a fixed list; it never injects CSS.

## Capability map

| Scope item | Status | Where it lives |
| --- | --- | --- |
| Custom dashboard layouts | Built in | Pages in the tab strip; each card uses a 2–12 of 12 column width and a height from 60 to 600 px, set in the visualization or component properties. Page templates reuse a layout on another table. |
| Custom text areas | Built in | Every page has an authored text area. In editing mode it is a text box; in viewing mode it is read-only and substitutes document parameters such as `{{region}}`. |
| Custom control panels | Built in, with a boundary | The side panel hosts Filters, Data, Details, Statistics, Explore, Process, What-if and Alerts. Action buttons open a chosen panel. A completely new panel type needs the Mods SDK, which is not shipped. |
| Interactive buttons | Built in | **Add component → Action button** runs one action: open a page, step a page, open a side panel, clear the marking, reset filters or set a parameter. |
| Custom themes | Built in | Light, Dim workspace and High contrast, stored per browser profile. |
| Custom color schemes | Built in | Four chart palettes plus six accent colors. Per-visualization colors use the same palette. |
| Navigation controls | Built in | Page tabs, previous/next page buttons, open-page buttons, bookmarks, Find (Ctrl+K) and the guided tour. |
| Custom visual components | Built in, with a boundary | Dashboard components (image, hyperlink, action button, embedded page) are authored on any page. New chart types or packaged components need the Mods SDK and its manifest and sandbox, which is not shipped. |
| Embedded content | Built in, opt-in | An image, a hyperlink or an embedded page. The embedded page is requested only after the reader presses **Load**, runs in a sandbox without same-origin access and sends no referrer. The card header has an **↗** link that opens the same URL in a new tab. |
| Guided analytical interfaces | Built in | **Guide** in the title bar, or **View → Start guided tour**, walks the pages in tab order. Next, Previous, the left and right arrow keys and Escape control it. Each step shows the page title and its first text line. |

### Embedded page limits

- Only `http` and `https` URLs without a user name or password are accepted.
- The target site must allow framing. A site that sends `X-Frame-Options: DENY`
  or a restrictive frame policy stays blank; use the **↗** link in the card
  header, which opens the URL in a new tab.
- The sandbox allows scripts, forms and popups but not same-origin access, so the
  embedded page cannot read the analysis.
- The frame is never created while the card is unopened, so a dashboard does not
  contact a remote site without the reader's action.

## Keyboard and focus

- Appearance options use native radio buttons and buttons. Tab moves through
  them; Space or Enter selects.
- The appearance dialog focuses its first control on open and closes on Escape.
- The guided tour focuses its bar on start. Left and right arrows move, Escape
  exits, and Tab reaches Previous, Next/Finish and Exit.
- Every theme keeps a visible focus ring. High contrast draws a thicker one,
  and reduced motion removes transitions.

Electron and the browser run the same renderer code, so the dialog, stored
values and shortcuts behave the same in both.

## Verify by hand

1. Open **Appearance**, choose **Dim workspace**, then **High contrast** and
   **Light**. The title bar, canvas, tabs and side panel change at once.
2. Choose **Color-blind safe** and **Rose**. The chart colors and the accent
   change. Reload the page and check that the same settings return.
3. Turn on **Reduce motion**, close the dialog and open a menu. No transition
   plays.
4. Open **Guide**. The first page opens with a guide bar. Press the right arrow,
   then Escape. The bar closes and the page stays.
5. Add an **Embedded page** component with `https://example.com`. The card shows
   the host, the **↗** link and **Load embedded page**; the frame appears only
   after the press, and the link opens the URL in a new tab.

## Related

- `docs/adr/0012-ui-customization.md` records the decisions and the rejected
  alternatives.
- `docs/reusable-content.md` covers page templates.
- `docs/architecture.md` describes the Electron and browser trust boundary.

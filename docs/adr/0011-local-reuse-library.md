# ADR 0011 — Reuse is local, definition-only and column-aware

- Status: accepted
- Date: 2026-12-10
- Related: issue #121 (Reusability), `src/lib/pageTemplates.ts`, `src/components/PageTemplatesDialog.tsx`, `docs/reusable-content.md`

## Context

The backlog asks for reusable data connections, data functions, visualizations,
Mods, dashboard templates, shared analytical applications, scripts, statistical
models and centralized content.

Asteron already stores an analysis, its pages, filters, URL source, calculated
columns and dashboard components in a portable `.asteron` document. It also has
local script snippets and a model registry. What was missing was a direct way to
reuse a page layout on another table without copying the whole analysis or
rebuilding every visual.

A central content service would add accounts, permissions, storage and a data
boundary that the local-first product does not have. Embedding rows in a
template would move data into browser storage and make templates stale and
unsafe.

## Decision

1. **Add a local page-template library.** A template stores the page title, text,
   visualization specs and dashboard components. It never stores data rows,
   filters, credentials or the source URL. The library is capped at 30 entries
   in `localStorage`.
2. **Match columns, do not guess.** On apply, a visual whose referenced columns
   are absent in the current table is skipped. The dialog shows missing column
   names and the number of skipped visuals before apply, so a template cannot
   create broken charts.
3. **Clone with new ids.** Every applied visual and component gets a new id, so
   the new page does not collide with the source page or with another apply.
4. **Keep existing reuse in its current place.** Data connections and calculated
   columns travel in the analysis document. Scripts use the local script
   library. Statistical models use the model registry. A shared application is a
   saved `.asteron` file.
5. **Name the boundaries.** Reusable Mods and a centralized, multi-user content
   library need the extension SDK and a trusted server with permissions. They
   stay explicitly integration-backed; the local template library does not
   pretend to sync.
6. **No proprietary assets.** Templates are JSON definitions created by the
   user. The catalog of sample pages remains the existing synthetic samples.

## Alternatives considered

- **Central template server.** Rejected for now: it adds accounts, access
  control, storage and a data-egress path. A future opt-in library must define
  those before shipping.
- **Full analysis copy as the only reuse path.** Rejected as insufficient: it
  copies data and filters, which is heavier than reusing a layout.
- **Store data rows in templates.** Rejected: stale, privacy-sensitive and
  unnecessary for a visual layout.
- **Auto-map columns by position or type.** Rejected: silent mismatches are worse
  than an explicit skip. Column names are visible and predictable.

## Consequences

- A user can save a page once and apply it to another table with the same column
  names, locally and without a server.
- Templates do not carry data, so applying one to a live table never duplicates
  or freezes rows.
- A renamed column causes a visible skip, not a broken chart. The user can rename
  the column or rebuild that visual.
- Content is device-local. Moving a template to another device or person needs a
  future export/share feature or a centralized library.
- The library is small and deterministic, and it follows the same local-first
  and no-credentials rules as the rest of the analysis.

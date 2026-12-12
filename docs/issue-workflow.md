# Issue workflow

Asteron uses its capability inventory as the work queue. The flow is deliberately simple: one subsection becomes one issue, one section becomes one epic, and every feature has a checkbox.

## Structure

| GitHub object | Source | Purpose |
| --- | --- | --- |
| 19 epics | `docs/features.json` sections | Track a capability area and its progress |
| 103 capability issues | Subsections (`2.1`, `4.3`, `17.2`, …) | Deliverable scope with an acceptance bar |
| 4 milestones | Section grouping | Sequence work into core, advanced, platform and frontier phases |
| Labels | Script + maintainers | Area, priority, size and contributor fit |

Issue titles follow `[2.1] File-based data sources`; epics follow `[Epic] 2. Data connectivity and data acquisition`. IDs are stable and should not be reused.

## Labels

- `area:*` — the capability domain (data, prep, viz, stats, ml, geo, …).
- `priority:P0` — required for the core foundation.
- `priority:P1` — high-value next-phase capability.
- `priority:P2` — advanced, integration-backed or frontier work.
- `size:S|M|L` — rough delivery size derived from scope; refine in the issue if needed.
- `type:epic` / `type:feature` — object type.
- `good first issue` — a self-contained entry point.
- `needs design` — an ADR or prototype is required before coding.
- `help wanted` — maintainers explicitly welcome outside help.

Priority does not imply a date. Milestones describe sequencing and outcomes.

## The daily loop

1. **Pick one issue.** Prefer a P0/P1 in the current milestone, or a `good first issue` if you are new.
2. **Read the scope and acceptance criteria.** Comment with your intended approach if the issue is ambiguous.
3. **Work on a branch** named `feat/<issue>-<slug>` or `fix/<issue>-<slug>`.
4. **Keep the slice vertical.** A user should be able to see or use the result, not only inspect new internal code.
5. **Run `npm run build`** and any focused manual checks. Add tests or a reproducible verification script for regression-prone logic.
6. **Update the changelog** under `Unreleased` for user-facing changes.
7. **Open a PR** that links the issue (`Closes #123`) and states what was verified and what was not.
8. **After merge**, the issue closes automatically. If scope was intentionally deferred, note it in the issue before closing.

Do not open a second issue for work already covered by an inventory subsection; extend the scope or split the work with a linked follow-up.

## Maintaining the backlog

The inventory is generated data. Change the source, not the rendered issue bodies.

```bash
# 1. Edit docs/features.json
# 2. Regenerate the readable inventory
npm run issues:render

# 3. Create or update the GitHub objects (authenticated gh, write access)
npm run issues:sync
npm run issues:sync -- --refresh     # update generated bodies on existing issues
npm run issues:sync -- --repo owner/name
```

The script is idempotent by exact issue title. It ensures labels and milestones, creates missing epics first, creates child issues with their epic reference, then updates each epic with links. Dry-run is the default when no `--apply` flag is passed:

```bash
node scripts/sync-issues.mjs
```

### Changing scope

- Add features to an existing subsection rather than creating an overlapping issue.
- Keep a subsection's ID stable; changing it creates a new issue on the next sync.
- Move a feature to another area only when it genuinely belongs there; add a note to the old issue.
- If a capability is deferred, keep the issue open with an explicit reason and milestone change rather than deleting it.
- New areas require a new section with a milestone, area label and intro.

## Review bar

A pull request is ready when:

- CI passes on Node 20.
- The linked issue's scope is covered or explicitly descoped.
- Empty, error, single-row and large-data states are handled where relevant.
- Keyboard access and marking behavior are checked for visualization changes.
- Documentation and `CHANGELOG.md` are updated.
- Any new user-visible or operational limitation is recorded in
  [`docs/limitations-prd.md`](limitations-prd.md).
- No customer data, credentials or vendor assets are included.

See [CONTRIBUTING.md](../CONTRIBUTING.md) for setup and code conventions.

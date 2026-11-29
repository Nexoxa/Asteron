# Contributing to Asteron

Thanks for helping build an open, inspectable analytics workspace. This guide covers the development loop, issue workflow and the quality bar for a pull request.

By participating, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Good places to start

- Issues labeled [`good first issue`](https://github.com/Nexoxa/Asteron/labels/good%20first%20issue) are scoped for a first contribution.
- Issues labeled [`help wanted`](https://github.com/Nexoxa/Asteron/labels/help%20wanted) are areas where maintainers actively want community help.
- Documentation, accessibility fixes and additional sample analyses are always welcome.
- The full capability backlog is in the [feature inventory](docs/feature-inventory.md). Each subsection links to one GitHub issue.

Comment on the issue you intend to work on so work is not duplicated. There is no formal assignment requirement for small changes; for large issues, wait for a maintainer response before investing in a design.

## Development setup

Asteron requires Node.js 20+ and npm.

```bash
git clone https://github.com/Nexoxa/Asteron.git
cd Asteron
npm install
npm run dev            # http://127.0.0.1:5273
```

Useful commands:

```bash
npm test                # Vitest suite (formula, parsing, aggregation, chart models)
npm run build           # TypeScript check + production bundle
npm run desktop:dev     # Electron against the Vite server
npm run desktop:smoke   # headless build/launch smoke check
npm run issues:render   # regenerate docs/feature-inventory.md
```

The project intentionally has a small dependency footprint. Propose a new runtime dependency in the issue before adding one, with bundle size, license and maintenance status.

## Branch and commit conventions

- Branch from `main`: `feat/123-short-name`, `fix/124-short-name`, `docs/short-name`.
- Keep commits focused and imperative: `Add Pareto cumulative axis`, not `stuff`.
- Link the issue in the pull request description with `Closes #123`.
- Do not commit generated build output (`dist/`, `release/`), local logs, credentials or customer data.

## What a good pull request contains

1. **A linked issue** explaining user-facing behavior, not only the implementation.
2. **The smallest coherent change.** Refactors unrelated to the issue belong in their own PR.
3. **Verification evidence.** At minimum `npm run build`; for UI changes, describe the viewports and keyboard paths checked. If a check cannot run, say so.
4. **Tests** for logic that can regress. Pure engine and chart-model helpers are tested with Vitest under `test/`; run `npm test`. New pure logic should ship with focused tests, and chart types must be added to the registry integrity test.
5. **Documentation updates** for user-facing behavior, including `CHANGELOG.md` under `Unreleased`.
6. **No unrelated formatting churn.** Match the existing style: TypeScript, functional React components, shared CSS classes, no inline design system.

For visualization changes, use the shared `ChartProps` contract and register the renderer in `src/charts/registry.tsx`. Charts must handle empty rows, a single row, large row counts, marking and tooltips. For data changes, keep the `.asteron` document schema versioned and migrate older documents on open.

## Feature inventory and generated issues

`docs/features.json` is the source of truth. Do not hand-edit `docs/feature-inventory.md` or generated issue bodies.

```bash
# Change the JSON, then:
npm run issues:render

# With an authenticated gh CLI and write access:
npm run issues:sync                    # create missing labels, milestones, epics and issues
npm run issues:sync -- --refresh       # update generated bodies on existing issues
```

The sync is idempotent by issue title. New capability issues need an explicit subsection ID, priority and feature list. Keep existing IDs stable so links and external references do not break.

## Review and merge

- A maintainer reviews for correctness, accessibility, scope and docs.
- CI must pass on Node 20.
- Squash-merge is preferred; the PR title becomes the merge commit subject.
- Maintainers may close stale PRs after two weeks without response, with a note that the work can be reopened.

## Licensing

By contributing, you agree that your contribution is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE) and that you have the right to submit it. Do not paste code, assets or data from proprietary products, customer systems or sources whose license is incompatible with the AGPL.

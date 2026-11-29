#!/usr/bin/env node
/**
 * Asteron backlog tooling.
 *
 * docs/features.json is the single source of truth. This script renders the
 * human-readable inventory and, with --apply, creates the matching labels,
 * milestones, section epics and subsection issues on GitHub.
 *
 *   node scripts/sync-issues.mjs                 # dry run: print the plan
 *   node scripts/sync-issues.mjs --render        # write docs/feature-inventory.md
 *   node scripts/sync-issues.mjs --apply         # create missing GitHub objects
 *   node scripts/sync-issues.mjs --apply --refresh
 *
 * --refresh updates generated bodies on existing issues without creating
 * duplicates. Requires the GitHub CLI and an authenticated account with write
 * access to the target repository.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INVENTORY_PATH = join(ROOT, 'docs', 'features.json');
const RENDER_PATH = join(ROOT, 'docs', 'feature-inventory.md');
const inventory = JSON.parse(readFileSync(INVENTORY_PATH, 'utf8'));

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const REFRESH = args.includes('--refresh');
const RENDER = args.includes('--render') || APPLY;
const repoIndex = args.indexOf('--repo');
const REPO = repoIndex >= 0 ? args[repoIndex + 1] : process.env.GH_REPO || 'Nexoxa/Asteron';

const MILESTONES = [
  { title: 'Core analytics', description: 'Data access, preparation, visualization, interaction and dashboards.' },
  { title: 'Advanced analytics', description: 'Statistics, machine learning, modelling and analytical expression depth.' },
  { title: 'Platform and operations', description: 'APIs, collaboration, governance, automation, deployment and administration.' },
  { title: 'AI, geospatial and industry', description: 'Assisted analytics, streaming, location intelligence and industrial solutions.' },
];

const AREA_COLORS = {
  platform: '334155',
  data: '0e7490',
  prep: '0f766e',
  viz: '7c3aed',
  interaction: 'db2777',
  stats: '2563eb',
  ml: '9333ea',
  geo: '0891b2',
  industry: 'b45309',
  streaming: 'dc2626',
  dashboard: 'ea580c',
  automation: '4d7c0f',
  ai: '6d28d9',
  collab: '0d9488',
  security: '991b1b',
  api: '1d4ed8',
  deploy: '475569',
  client: '0284c7',
};

const LABELS = [
  { name: 'type:epic', color: '5319e7', description: 'Tracks a capability area made of smaller issues.' },
  { name: 'type:feature', color: '1d76db', description: 'A scoped capability tracked by the inventory.' },
  { name: 'priority:P0', color: 'b60205', description: 'Required for the core analytics foundation.' },
  { name: 'priority:P1', color: 'd93f0b', description: 'High-value capability for the next delivery phase.' },
  { name: 'priority:P2', color: 'fbca04', description: 'Advanced or integration-backed capability.' },
  { name: 'size:S', color: 'c2e0c6', description: 'Small: roughly one focused change.' },
  { name: 'size:M', color: 'fef2c0', description: 'Medium: multiple connected changes.' },
  { name: 'size:L', color: 'f9d0c4', description: 'Large: an epic-sized body of work.' },
  { name: 'good first issue', color: '7057ff', description: 'A well-scoped entry point for new contributors.' },
  { name: 'help wanted', color: '008672', description: 'Maintainers welcome a community contribution.' },
  { name: 'needs design', color: 'd4c5f9', description: 'Requires a design decision or prototype before implementation.' },
  ...Object.entries(AREA_COLORS).map(([area, color]) => ({
    name: `area:${area}`,
    color,
    description: `Capabilities in the ${area} area.`,
  })),
];

const ACCEPTANCE = {
  data: 'Connectors surface authentication and permission failures, infer types predictably, and never expose credentials to the browser or logs.',
  prep: 'Preparation steps are previewable, reproducible and recorded in table lineage; invalid inputs fail with actionable messages.',
  viz: 'The visual renders empty, single-row and 10k-row states without layout breakage, supports keyboard access and participates in marking.',
  interaction: 'Interactions are discoverable, synchronize across visuals, reset cleanly and preserve the underlying selection semantics.',
  stats: 'Calculations are validated against a published reference or independent implementation, including edge cases such as empty and constant samples.',
  ml: 'Training and scoring are reproducible, record parameters and metrics, and never ship credentials or customer training data in the client.',
  geo: 'Maps work offline with bundled geometry; optional external layers degrade gracefully and clearly show attribution.',
  industry: 'Workflows use synthetic fixtures and documented assumptions; no customer operational data is committed.',
  streaming: 'Reconnect and backpressure behavior is documented and tested; stale data is visibly identified.',
  dashboard: 'Layouts and interactions persist in the analysis document, remain keyboard reachable, and export or print without clipping.',
  automation: 'Jobs are idempotent, observable and auditable, and respect the same access rules as interactive analysis.',
  ai: 'Model keys remain server-side, prompts and data are minimized, and every assisted action is reviewable before it changes an analysis.',
  collab: 'Permissions are enforced server-side; shared links are revocable and every object has a clear owner.',
  security: 'Threat model and SECURITY.md are updated; access is denied by default and session material never reaches browser storage or logs.',
  api: 'Public contracts are versioned, documented and covered by contract tests; internal identifiers do not leak.',
  deploy: 'Deployment is reproducible in CI, has documented health checks and configuration, and needs no undocumented manual steps.',
  client: 'The experience is keyboard accessible at supported viewports, and Electron and browser behavior stay in parity.',
  platform: 'An ADR documents the architectural decision, alternatives and migration path; no proprietary assets are introduced.',
};

const NOTES = {
  data: 'Current import code lives in `src/lib/csv.ts`, `src/lib/data.ts` and `src/components/Dialogs.tsx`. Keep direct database access behind a trusted server boundary.',
  prep: '`src/lib/formula.ts`, `src/lib/data.ts` and `src/components/CalculatedColumnDialog.tsx` are the current preparation surface.',
  viz: 'Charts live in `src/charts/`, register in `src/charts/registry.tsx`, and receive the shared `ChartProps` contract.',
  interaction: 'Workspace state lives in `src/App.tsx`. Keep marking and filter semantics independent of any single chart.',
  stats: 'Add pure calculations under `src/lib/` with reference tests before wiring the UI.',
  ml: 'Model execution must be opt-in and server-side; browser code receives scored outputs only.',
  geo: 'Map rendering lives in `src/charts/MapChart.tsx` and `src/lib/geo.ts`. Preserve the offline-first basemap behavior.',
  industry: 'Use synthetic fixtures under `scripts/`; never commit customer operational data.',
  streaming: 'Introduce a transport abstraction and degrade to polling when a live connection is unavailable.',
  dashboard: 'Page and visualization state is stored in `.asteron` documents. Bump the document schema when adding fields.',
  automation: 'Scheduled work needs ownership, retries, audit records and an observable status surface.',
  ai: 'API keys stay server-side. Add a provider-neutral interface and a strict data-minimization boundary.',
  collab: 'Design permissions before storage. Every shared object needs an owner and a server-side access check.',
  security: 'Update the threat model and `SECURITY.md`. Deny by default and audit administrative paths.',
  api: 'Version public contracts and document them under `docs/`. Avoid exposing internal workspace state.',
  deploy: 'Provide reproducible container and CI configuration plus documented health checks.',
  client: 'Validate focus, keyboard and reduced-motion behavior. Keep Electron and browser paths in parity.',
  platform: 'Write an ADR under `docs/adr/` before changing core architecture.',
};

const GOOD_FIRST = new Set(['3.7', '5.4', '14.2']);
const NEEDS_DESIGN = new Set(['4.5', '8.4', '9.7', '13.2', '17.3']);

function sectionOf(subId) {
  const section = inventory.sections.find((candidate) =>
    candidate.subsections.some((sub) => sub.id === subId)
  );
  if (!section) throw new Error(`Unknown subsection ${subId}`);
  return section;
}

function sizeFor(featureCount) {
  if (featureCount <= 7) return 'S';
  if (featureCount <= 12) return 'M';
  return 'L';
}

function priorityOf(section) {
  const priorities = section.subsections.map((sub) => sub.priority);
  if (priorities.includes('P0')) return 'P0';
  if (priorities.includes('P1')) return 'P1';
  return 'P2';
}

function featureCount() {
  return inventory.sections.reduce(
    (total, section) => total + section.subsections.reduce((sum, sub) => sum + sub.features.length, 0),
    0
  );
}

function issueTitle(section, sub) {
  return `[${sub.id}] ${sub.title}`;
}

function epicTitle(section) {
  return `[Epic] ${section.number}. ${section.title}`;
}

function issueLabels(section, sub) {
  const labels = [
    'type:feature',
    `area:${section.area}`,
    `priority:${sub.priority}`,
    `size:${sizeFor(sub.features.length)}`,
  ];
  if (GOOD_FIRST.has(sub.id)) labels.push('good first issue');
  if (NEEDS_DESIGN.has(sub.id)) labels.push('needs design');
  return labels;
}

function issueBody(section, sub, epicNumber) {
  const items = sub.features.map((feature) => `- [ ] ${feature}`).join('\n');
  return `## Summary

Implement **${sub.title}** as part of the **${section.title}** capability area.

${section.intro}

Part of epic #${epicNumber} · Milestone **${section.milestone}** · Priority **${sub.priority}**

## Scope

${items}

## Acceptance criteria

- [ ] Every capability above is available in Asteron, or explicitly documented as an integration-backed capability with its prerequisite.
- [ ] ${ACCEPTANCE[section.area]}
- [ ] Behavior is covered by tests or a reproducible manual verification script.
- [ ] User-facing changes are documented and included in \`CHANGELOG.md\`.

## Implementation notes

- ${NOTES[section.area]}
- Keep the local-first default; remote services are opt-in and must not receive data without explicit user action.
- Update \`docs/feature-inventory.md\` only through \`docs/features.json\`; do not hand-edit generated text.

## Definition of done

- [ ] \`npm run build\` passes (TypeScript project build and production bundle).
- [ ] Automated coverage exists for new logic, or the PR explains why manual verification is the right check.
- [ ] Keyboard and empty-state behavior reviewed for UI changes.
- [ ] Documentation, screenshots and \`CHANGELOG.md\` updated.
- [ ] No credentials, customer data or proprietary assets committed.

---

<sub>Generated from \`docs/features.json\` by \`scripts/sync-issues.mjs\`. Change the inventory and rerun the script rather than editing this issue by hand.</sub>`;
}

function epicBody(section, children) {
  const map = children.length
    ? children
        .map((child) => `- [ ] #${child.number} — ${child.title}`)
        .join('\n')
    : section.subsections.map((sub) => `- [ ] ${issueTitle(section, sub)}`).join('\n');
  return `## Mission

${section.intro}

This epic tracks **${section.subsections.length}** capability issues and **${section.subsections.reduce((sum, sub) => sum + sub.features.length, 0)}** individual features.

**Milestone:** ${section.milestone}

**Area:** \`${section.area}\`

## Capability map

${map}

## Success signals

- Every child issue is delivered, or explicitly deferred with a documented reason.
- The capability is documented in \`docs/feature-inventory.md\` and reflected in \`ROADMAP.md\`.
- Demo data and tests do not contain customer or confidential operational data.

---

<sub>Generated from \`docs/features.json\` by \`scripts/sync-issues.mjs\`.</sub>`;
}

function renderInventory() {
  const totalSubs = inventory.sections.reduce((sum, section) => sum + section.subsections.length, 0);
  const lines = [];
  lines.push('# Asteron feature inventory');
  lines.push('');
  lines.push('> **Generated file.** Edit [`features.json`](features.json) and run `npm run issues:render`.');
  lines.push('');
  lines.push(
    `Asteron tracks **${inventory.sections.length}** capability areas, **${totalSubs}** deliverable issues and **${featureCount()}** individual features. Each subsection maps to a GitHub issue; each section maps to an epic.`
  );
  lines.push('');
  lines.push('| Area | Milestone | Issues | Features |');
  lines.push('| --- | --- | ---: | ---: |');
  for (const section of inventory.sections) {
    const count = section.subsections.reduce((sum, sub) => sum + sub.features.length, 0);
    lines.push(
      `| [${section.number}. ${section.title}](#${section.number}-${section.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')}) | ${section.milestone} | ${section.subsections.length} | ${count} |`
    );
  }
  lines.push('');
  for (const section of inventory.sections) {
    lines.push(`## ${section.number}. ${section.title}`);
    lines.push('');
    lines.push(`**Milestone:** ${section.milestone} · **Area:** \`${section.area}\``);
    lines.push('');
    lines.push(section.intro);
    lines.push('');
    for (const sub of section.subsections) {
      lines.push(`### ${sub.id} ${sub.title}`);
      lines.push('');
      lines.push(
        `**Priority:** ${sub.priority} · **Size:** ${sizeFor(sub.features.length)} · **Features:** ${sub.features.length}`
      );
      lines.push('');
      for (const feature of sub.features) lines.push(`- [ ] ${feature}`);
      lines.push('');
    }
  }
  lines.push('## Maintaining this inventory');
  lines.push('');
  lines.push(
    '1. Add or change features in `docs/features.json` (keep subsection IDs stable).'
  );
  lines.push('2. Run `npm run issues:render` and commit the regenerated Markdown.');
  lines.push('3. Run `npm run issues:sync -- --apply` with an authenticated GitHub CLI to create missing issues.');
  lines.push('4. Use `--refresh` to update generated issue bodies after renaming a subsection.');
  lines.push('');
  writeFileSync(RENDER_PATH, `${lines.join('\n').trimEnd()}\n`);
  console.log(`Rendered ${RENDER_PATH} (${totalSubs} issues, ${featureCount()} features).`);
}

function gh(argv, options = {}) {
  const result = spawnSync('gh', argv, { cwd: ROOT, encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error(`gh ${argv.join(' ')} failed: ${detail}`);
  }
  return result.stdout.trim();
}

function ghJson(argv) {
  return JSON.parse(gh(argv));
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function ensureLabels() {
  for (const label of LABELS) {
    gh([
      'label',
      'create',
      label.name,
      '--repo',
      REPO,
      '--color',
      label.color,
      '--description',
      label.description,
      '--force',
    ]);
  }
  console.log(`Ensured ${LABELS.length} labels.`);
}

function ensureMilestones() {
  const existing = ghJson(['api', `repos/${REPO}/milestones?state=all&per_page=100`]);
  const titles = new Set(existing.map((milestone) => milestone.title));
  for (const milestone of MILESTONES) {
    if (titles.has(milestone.title)) continue;
    gh([
      'api',
      '--method',
      'POST',
      `repos/${REPO}/milestones`,
      '-f',
      `title=${milestone.title}`,
      '-f',
      `description=${milestone.description}`,
      '-f',
      'state=open',
    ]);
    console.log(`Created milestone: ${milestone.title}`);
  }
}

function issueList() {
  return ghJson([
    'issue',
    'list',
    '--repo',
    REPO,
    '--state',
    'all',
    '--limit',
    '1000',
    '--json',
    'number,title,url,labels,milestone,state',
  ]);
}

function writeBody(directory, name, body) {
  const file = join(directory, `${name}.md`);
  writeFileSync(file, `${body}\n`);
  return file;
}

function createIssue(title, body, labels, milestone, bodyFile) {
  const argv = [
    'issue',
    'create',
    '--repo',
    REPO,
    '--title',
    title,
    '--body-file',
    bodyFile,
    '--milestone',
    milestone,
  ];
  for (const label of labels) argv.push('--label', label);
  const url = gh(argv);
  const match = /\/issues\/(\d+)/.exec(url);
  if (!match) throw new Error(`Could not parse issue number from: ${url}`);
  return { number: Number(match[1]), title, url };
}

function editIssue(number, body, labels, milestone, bodyFile) {
  const argv = [
    'issue',
    'edit',
    String(number),
    '--repo',
    REPO,
    '--body-file',
    bodyFile,
    '--milestone',
    milestone,
  ];
  for (const label of labels) argv.push('--add-label', label);
  gh(argv);
}

function apply() {
  console.log(`Target repository: ${REPO}`);
  ensureLabels();
  ensureMilestones();

  const existing = issueList();
  const byTitle = new Map(existing.map((issue) => [issue.title, issue]));
  const tmp = mkdtempSync(join(tmpdir(), 'asteron-issues-'));
  const created = [];
  const epicNumbers = new Map();
  const childrenBySection = new Map();

  try {
    // Pass 1: epics, so child issues can reference their parent.
    for (const section of inventory.sections) {
      const title = epicTitle(section);
      const existingIssue = byTitle.get(title);
      if (existingIssue) {
        epicNumbers.set(section.number, existingIssue.number);
        continue;
      }
      const body = epicBody(section, []);
      const bodyFile = writeBody(tmp, `epic-${section.number}`, body);
      const labels = [
        'type:epic',
        `area:${section.area}`,
        `priority:${priorityOf(section)}`,
        'size:L',
      ];
      const issue = createIssue(title, body, labels, section.milestone, bodyFile);
      epicNumbers.set(section.number, issue.number);
      created.push(issue);
      console.log(`Created epic #${issue.number}: ${title}`);
      sleep(350);
    }

    // Pass 2: capability issues.
    for (const section of inventory.sections) {
      const epicNumber = epicNumbers.get(section.number);
      const children = [];
      for (const sub of section.subsections) {
        const title = issueTitle(section, sub);
        const existingIssue = byTitle.get(title);
        if (existingIssue) {
          children.push({ number: existingIssue.number, title });
          if (REFRESH) {
            const body = issueBody(section, sub, epicNumber);
            const bodyFile = writeBody(tmp, `issue-${sub.id}`, body);
            editIssue(
              existingIssue.number,
              body,
              issueLabels(section, sub),
              section.milestone,
              bodyFile
            );
            console.log(`Refreshed #${existingIssue.number}: ${title}`);
          }
          continue;
        }
        const body = issueBody(section, sub, epicNumber);
        const bodyFile = writeBody(tmp, `issue-${sub.id}`, body);
        const issue = createIssue(
          title,
          body,
          issueLabels(section, sub),
          section.milestone,
          bodyFile
        );
        created.push(issue);
        children.push({ number: issue.number, title });
        console.log(`Created #${issue.number}: ${title}`);
        sleep(900);
      }
      childrenBySection.set(section.number, children);
    }

    // Pass 3: rewrite epics with links to the final child issues.
    for (const section of inventory.sections) {
      const number = epicNumbers.get(section.number);
      const children = childrenBySection.get(section.number) ?? [];
      if (!number) continue;
      const bodyFile = writeBody(tmp, `epic-${section.number}-linked`, epicBody(section, children));
      gh(['issue', 'edit', String(number), '--repo', REPO, '--body-file', bodyFile]);
    }

    console.log(`\nDone. Created ${created.length} issues; ${existing.length} existed before this run.`);
    console.log(`Epics: ${epicNumbers.size}. Capability issues: ${inventory.sections.reduce((n, s) => n + s.subsections.length, 0)}.`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function dryRun() {
  const totalSubs = inventory.sections.reduce((sum, section) => sum + section.subsections.length, 0);
  console.log(`Asteron backlog plan for ${REPO}`);
  console.log(`  Sections (epics):      ${inventory.sections.length}`);
  console.log(`  Capability issues:     ${totalSubs}`);
  console.log(`  Individual features:   ${featureCount()}`);
  console.log(`  Labels to ensure:      ${LABELS.length}`);
  console.log(`  Milestones to ensure:  ${MILESTONES.length}`);
  console.log('\nFirst issues:');
  for (const section of inventory.sections.slice(0, 2)) {
    console.log(`  ${epicTitle(section)}`);
    for (const sub of section.subsections) {
      console.log(`    ${issueTitle(section, sub)} (${sub.priority}, ${sub.features.length} features)`);
    }
  }
  console.log('\nRun with --apply to create them on GitHub.');
}

if (RENDER) renderInventory();
if (APPLY) {
  apply();
  renderInventory();
} else if (!RENDER) {
  dryRun();
}

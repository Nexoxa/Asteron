import type { Column, Dataset, Row } from './types';

/**
 * Relational joins between the loaded dataset and a reference table.
 *
 * Keys are compared after trimming and case folding so values such as "East",
 * " east " and "EAST" match, and numeric keys match their string form
 * ("1" matches 1). Duplicate keys expand into every combination, which lets a
 * transactional table be enriched by a reference table (or the reverse) without
 * silently dropping rows.
 */

export type JoinType = 'inner' | 'left' | 'right' | 'full';

export type JoinSpec = { type: JoinType; leftKey: string; rightKey: string };

export type JoinStats = {
  leftRows: number;
  rightRows: number;
  matchedLeft: number;
  unmatchedLeft: number;
  unmatchedRight: number;
  matchedPairs: number;
  duplicateRightKeys: number;
  distinctRightKeys: number;
};

export type JoinResult = {
  dataset: Dataset;
  columns: Column[];
  rows: Row[];
  stats: JoinStats;
  /** A couple of kept rows that only exist on one side, for the preview. */
  unmatchedSamples: { side: 'left' | 'right'; row: Row }[];
  renamed: { from: string; to: string }[];
  warnings: string[];
};

const KEEPS_RIGHT = new Set<JoinType>(['right', 'full']);
const KEEPS_LEFT = new Set<JoinType>(['left', 'full']);

export function normalizeKey(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim().toLowerCase();
}

function blankRow(columns: Column[]): Row {
  const row: Row = { __id: 0 };
  for (const column of columns) row[column.name] = null;
  return row;
}

export function joinDatasets(left: Dataset, right: Dataset, spec: JoinSpec): JoinResult {
  const warnings: string[] = [];
  const leftKey = left.columns.find((column) => column.name === spec.leftKey);
  const rightKey = right.columns.find((column) => column.name === spec.rightKey);
  if (!leftKey) throw new Error(`The left table has no column named "${spec.leftKey}".`);
  if (!rightKey) throw new Error(`The right table has no column named "${spec.rightKey}".`);

  const index = new Map<string, Row[]>();
  for (const row of right.rows) {
    const key = normalizeKey(row[spec.rightKey]);
    const bucket = index.get(key);
    if (bucket) bucket.push(row);
    else index.set(key, [row]);
  }
  const duplicateRightKeys = Array.from(index.values()).filter((bucket) => bucket.length > 1).length;

  const used = new Set(left.columns.map((column) => column.name));
  const renamed: { from: string; to: string }[] = [];
  const rightColumns: { out: Column; src: Column }[] = right.columns
    .filter((column) => column.name !== spec.rightKey)
    .map((column) => {
      let name = column.name;
      let suffix = 2;
      while (used.has(name)) name = `${column.name} (${suffix++})`;
      used.add(name);
      if (name !== column.name) renamed.push({ from: column.name, to: name });
      return { out: { ...column, name }, src: column };
    });

  const columns: Column[] = [...left.columns, ...rightColumns.map((entry) => entry.out)];
  const rows: Row[] = [];
  const unmatchedSamples: { side: 'left' | 'right'; row: Row }[] = [];
  const sample = (side: 'left' | 'right', row: Row) => {
    if (unmatchedSamples.filter((entry) => entry.side === side).length < 2) unmatchedSamples.push({ side, row });
  };
  const matchedRight = new Set<Row>();
  let matchedLeft = 0;
  let unmatchedLeft = 0;
  let seq = 0;

  const merge = (leftRow: Row | null, rightRow: Row | null): Row => {
    const row: Row = { __id: seq++ };
    for (const column of left.columns) {
      if (leftRow) row[column.name] = leftRow[column.name] ?? null;
      // The reference key column is not carried over, so an unmatched right row
      // keeps its key by writing it into the left key column.
      else row[column.name] = column.name === leftKey.name && rightRow ? rightRow[rightKey.name] ?? null : null;
    }
    for (const entry of rightColumns) {
      row[entry.out.name] = rightRow ? rightRow[entry.src.name] ?? null : null;
    }
    return row;
  };

  for (const leftRow of left.rows) {
    const matches = index.get(normalizeKey(leftRow[spec.leftKey])) ?? [];
    if (matches.length) {
      matchedLeft++;
      for (const rightRow of matches) {
        matchedRight.add(rightRow);
        rows.push(merge(leftRow, rightRow));
      }
    } else {
      unmatchedLeft++;
      if (KEEPS_LEFT.has(spec.type)) {
        const row = merge(leftRow, null);
        rows.push(row);
        sample('left', row);
      }
    }
  }

  let unmatchedRight = 0;
  for (const rightRow of right.rows) {
    if (matchedRight.has(rightRow)) continue;
    unmatchedRight++;
    if (KEEPS_RIGHT.has(spec.type)) {
      const row = merge(null, rightRow);
      rows.push(row);
      sample('right', row);
    }
  }

  if (duplicateRightKeys) {
    warnings.push(`${duplicateRightKeys} key${duplicateRightKeys === 1 ? '' : 's'} repeat in "${right.name}", so matching rows were expanded.`);
  }
  if (spec.type === 'inner' && (unmatchedLeft || unmatchedRight)) {
    warnings.push(`Inner join dropped ${unmatchedLeft} unmatched left and ${unmatchedRight} unmatched right row(s).`);
  }
  if (renamed.length) {
    warnings.push(`Name clashes were suffixed: ${renamed.map((entry) => `"${entry.from}" → "${entry.to}"`).join(', ')}.`);
  }

  const dataset: Dataset = {
    name: `${left.name} + ${right.name}`,
    columns,
    rows,
    joins: [
      ...(left.joins ?? []),
      {
        source: right.name,
        type: spec.type,
        leftKey: spec.leftKey,
        rightKey: spec.rightKey,
        leftRows: left.rows.length,
        rightRows: right.rows.length,
        resultRows: rows.length,
      },
    ],
  };

  return {
    dataset,
    columns,
    rows,
    stats: {
      leftRows: left.rows.length,
      rightRows: right.rows.length,
      matchedLeft,
      unmatchedLeft,
      unmatchedRight,
      matchedPairs: rows.length,
      duplicateRightKeys,
      distinctRightKeys: index.size,
    },
    unmatchedSamples,
    renamed,
    warnings,
  };
}

/** Reads the nested field paths a hierarchy exposes, e.g. Country → State → City. */
export function hierarchyLevels(columns: Column[], path: string[]): string[] {
  const known = new Set(columns.map((column) => column.name));
  return path.filter((name) => known.has(name));
}

export const JOIN_LABELS: Record<JoinType, string> = {
  inner: 'Inner join — keep only matching rows',
  left: 'Left join — keep every left row',
  right: 'Right join — keep every right row',
  full: 'Full outer join — keep both sides',
};

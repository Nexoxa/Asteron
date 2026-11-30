import type { Column, Row } from './types';

/**
 * Marking is a workspace-wide selection of record ids. It is independent of the
 * filters (which decide the rows in scope) and is shared by every visual, the
 * details table and the statistics panel.
 */
export type SelectionScope = 'all' | 'marked' | 'unmarked';

export type SelectionSummary = { count: number; sum: number; mean: number };

export type SelectionMeasure = { name: string; marked: SelectionSummary; unmarked: SelectionSummary };

export function rowsInScope(rows: Row[], marked: Set<number>, scope: SelectionScope): Row[] {
  if (scope === 'all') return rows;
  const wantMarked = scope === 'marked';
  return rows.filter((row) => marked.has(Number(row.__id)) === wantMarked);
}

function summarize(rows: Row[], name: string): SelectionSummary {
  let count = 0;
  let sum = 0;
  for (const row of rows) {
    const raw = row[name];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    count += 1;
    sum += value;
  }
  return { count, sum, mean: count ? sum / count : NaN };
}

/** Per numeric column, the mean of the marked rows against the unmarked rows. */
export function compareSelection(rows: Row[], marked: Set<number>, columns: Column[]): SelectionMeasure[] {
  const markedRows = rows.filter((row) => marked.has(Number(row.__id)));
  const unmarkedRows = rows.filter((row) => !marked.has(Number(row.__id)));
  return columns
    .filter((column) => column.type === 'number')
    .map((column) => ({
      name: column.name,
      marked: summarize(markedRows, column.name),
      unmarked: summarize(unmarkedRows, column.name),
    }));
}

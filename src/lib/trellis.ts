import type { Row } from './types';

export type TrellisGroup = { key: string; rows: Row[] };

/**
 * Split rows into trellis panels in a stable order. Without a panel field a
 * single "All rows" panel is returned, matching the chart's single-panel mode.
 */
export function groupPanels(
  rows: Row[],
  panelField?: string,
  limit = 12
): { panels: TrellisGroup[]; total: number } {
  const groups = new Map<string, Row[]>();
  if (panelField) {
    for (const row of rows) {
      const key = String(row[panelField] ?? '(empty)');
      const bucket = groups.get(key);
      if (bucket) bucket.push(row);
      else groups.set(key, [row]);
    }
  } else {
    groups.set('All rows', rows);
  }

  const all = Array.from(groups.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([key, groupRows]) => ({ key, rows: groupRows }));

  return { panels: all.slice(0, limit), total: all.length };
}

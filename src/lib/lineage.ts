import type { Dataset } from './types';
import { CLEAN_LABELS, cleanDetail } from './clean';
import { TRANSFORM_LABELS, transformDetail } from './transform';

/**
 * Preparation lineage.
 *
 * Asteron stores the dataset and every calculated column (with its formula) in
 * the `.asteron` document. That means the preparation history is already
 * reproducible: the steps below are derived from the document itself rather
 * than a separate log that could drift out of sync.
 */

export type LineageStep = {
  id: string;
  kind: 'source' | 'join' | 'column' | 'filter' | 'cleansing' | 'transform';
  label: string;
  detail: string;
};

export type Lineage = {
  source: string;
  rows: number;
  columns: number;
  calculated: number;
  filterCount: number;
  steps: LineageStep[];
};

export function buildLineage(dataset: Dataset, filterCount = 0): Lineage {
  const sourceColumns = dataset.columns.filter((column) => !column.calculated).length;
  const steps: LineageStep[] = [
    {
      id: 'source',
      kind: 'source',
      label: dataset.name,
      detail: `${dataset.rows.length.toLocaleString()} rows · ${sourceColumns} source column${sourceColumns === 1 ? '' : 's'}`,
    },
  ];

  (dataset.joins ?? []).forEach((join, index) => {
    steps.push({
      id: `join:${index}:${join.source}`,
      kind: 'join',
      label: `Join · ${join.source}`,
      detail: `${join.type} join on ${join.leftKey} → ${join.rightKey} · ${join.leftRows.toLocaleString()} + ${join.rightRows.toLocaleString()} rows → ${join.resultRows.toLocaleString()}`,
    });
  });

  (dataset.cleansing ?? []).forEach((step, index) => {
    steps.push({
      id: `cleansing:${index}:${step.op}`,
      kind: 'cleansing',
      label: CLEAN_LABELS[step.op],
      detail: cleanDetail(step),
    });
  });

  (dataset.transforms ?? []).forEach((step, index) => {
    steps.push({
      id: `transform:${index}:${step.op}`,
      kind: 'transform',
      label: TRANSFORM_LABELS[step.op],
      detail: transformDetail(step),
    });
  });

  for (const column of dataset.columns) {
    if (!column.calculated) continue;
    steps.push({
      id: `column:${column.name}`,
      kind: 'column',
      label: column.name,
      detail: column.formula ? `${column.type} column · ${column.formula}` : `${column.type} column`,
    });
  }

  if (filterCount > 0) {
    steps.push({
      id: 'filters',
      kind: 'filter',
      label: `${filterCount} active filter${filterCount === 1 ? '' : 's'}`,
      detail: 'Applied on top of the prepared table; clearing the filters restores every row',
    });
  }

  return {
    source: dataset.name,
    rows: dataset.rows.length,
    columns: dataset.columns.length,
    calculated: dataset.columns.filter((column) => column.calculated).length,
    filterCount,
    steps,
  };
}

/** One-line summary suitable for a status bar or tooltip. */
export function lineageSummary(lineage: Lineage): string {
  const parts = [`${lineage.rows.toLocaleString()} rows`];
  if (lineage.calculated) parts.push(`${lineage.calculated} calculated column${lineage.calculated === 1 ? '' : 's'}`);
  if (lineage.filterCount) parts.push(`${lineage.filterCount} filter${lineage.filterCount === 1 ? '' : 's'}`);
  return `${lineage.source} · ${parts.join(' · ')}`;
}

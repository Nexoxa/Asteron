import { describe, expect, it } from 'vitest';
import { applyCleanOps, cleanDetail, CLEAN_LABELS } from '../src/lib/clean';
import type { Dataset } from '../src/lib/types';

function table(): Dataset {
  return {
    name: 'Orders',
    columns: [
      { name: 'Region', type: 'string' },
      { name: 'Status', type: 'string' },
      { name: 'Amount', type: 'number' },
      { name: 'Ship Date', type: 'string' },
    ],
    rows: [
      { __id: 0, Region: 'North ', Status: 'Paid', Amount: 10, 'Ship Date': '2024-03-08' },
      { __id: 1, Region: 'North', Status: 'Paid', Amount: 10, 'Ship Date': '2024-03-08' },
      { __id: 2, Region: 'South', Status: 'Returned', Amount: 'n/a', 'Ship Date': 'not a date' },
      { __id: 3, Region: '', Status: 'Paid', Amount: 30, 'Ship Date': '2024-04-01' },
      { __id: 4, Region: 'South', Status: 'Cancelled', Amount: 40, 'Ship Date': '' },
    ],
  };
}

const rows = (dataset: Dataset) => dataset.rows.map((row) => row.Region);
const columns = (dataset: Dataset) => dataset.columns.map((column) => column.name);

describe('data cleansing', () => {
  it('removes duplicate rows by every column or by a key', () => {
    const all = applyCleanOps(table(), [{ op: 'dedupe' }]);
    expect(all.dataset.rows).toHaveLength(4);
    expect(all.removed).toBe(1);
    const keyed = applyCleanOps(table(), [{ op: 'dedupe', columns: ['Region'] }]);
    expect(keyed.dataset.rows).toHaveLength(3);
    expect(rows(keyed.dataset)).toEqual(['North ', 'South', '']);
  });

  it('handles missing values by dropping or filling them', () => {
    const dropped = applyCleanOps(table(), [{ op: 'drop-missing', columns: ['Region'] }]);
    expect(dropped.dataset.rows).toHaveLength(4);
    expect(dropped.removed).toBe(1);
    const filled = applyCleanOps(table(), [{ op: 'fill-missing', column: 'Region', value: 'Unknown' }]);
    expect(rows(filled.dataset)).toEqual(['North ', 'North', 'South', 'Unknown', 'South']);
  });

  it('drops invalid records and corrects types', () => {
    const invalid = applyCleanOps(table(), [{ op: 'filter-invalid', column: 'Amount', type: 'number' }]);
    expect(invalid.dataset.rows).toHaveLength(4);
    expect(invalid.removed).toBe(1);
    const typed = applyCleanOps(table(), [{ op: 'change-type', column: 'Amount', type: 'string' }]);
    expect(typed.dataset.columns.find((column) => column.name === 'Amount')?.type).toBe('string');
    expect(typed.dataset.rows[0].Amount).toBe('10');
  });

  it('standardizes text, replaces values and removes columns and rows', () => {
    const trimmed = applyCleanOps(table(), [{ op: 'trim', column: 'Region' }]);
    expect(trimmed.dataset.rows[0].Region).toBe('North');
    const replaced = applyCleanOps(table(), [{ op: 'replace', column: 'Region', find: 'o', replace: '0' }]);
    expect(replaced.dataset.rows[0].Region).toBe('N0rth ');
    const dropped = applyCleanOps(table(), [{ op: 'drop-columns', columns: ['Status', 'Ship Date'] }]);
    expect(columns(dropped.dataset)).toEqual(['Region', 'Amount']);
    const kept = applyCleanOps(table(), [{ op: 'drop-rows', column: 'Status', values: 'Returned, Cancelled' }]);
    expect(kept.dataset.rows).toHaveLength(3);
    expect(kept.removed).toBe(2);
  });

  it('harmonizes categories and cleans control characters', () => {
    const harmonized = applyCleanOps(table(), [{ op: 'harmonize', column: 'Region', values: 'north = North, south = South' }]);
    expect(rows(harmonized.dataset)).toEqual(['North', 'North', 'South', '', 'South']);
    const cleaned = applyCleanOps(table(), [{ op: 'clean-text', columns: ['Region'] }]);
    expect(cleaned.dataset.rows[0].Region).toBe('North');
  });

  it('extracts date parts and flags outliers', () => {
    const dated = applyCleanOps(table(), [{ op: 'date-part', column: 'Ship Date', part: 'month' }]);
    expect(columns(dated.dataset)).toEqual(['Region', 'Status', 'Amount', 'Ship Date', 'Ship Date (prepared)']);
    expect(dated.dataset.rows[0]['Ship Date (prepared)']).toBe(3);
    expect(dated.dataset.rows[2]['Ship Date (prepared)']).toBeNull();
    const flagged = applyCleanOps(table(), [{ op: 'outliers', column: 'Amount', method: 'iqr', flag: 'Outlier' }]);
    expect(columns(flagged.dataset)[columns(flagged.dataset).length - 1]).toBe('Outlier');
    expect(flagged.dataset.rows[0].Outlier).toBe('Inlier');
  });

  it('records every applied step on the table and describes it', () => {
    const steps = [
      { op: 'trim' as const, column: 'Region' },
      { op: 'fill-missing' as const, column: 'Region', value: 'Unknown' },
    ];
    const result = applyCleanOps(table(), steps);
    expect(result.dataset.cleansing).toHaveLength(2);
    expect(result.dataset.cleansing?.[1]).toMatchObject({ op: 'fill-missing', value: 'Unknown' });
    expect(cleanDetail(steps[1])).toBe('Region ← Unknown');
    expect(Object.keys(CLEAN_LABELS)).toHaveLength(13);
    expect(result.dataset.columns).toHaveLength(4);
  });
});

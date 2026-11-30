import { describe, expect, it } from 'vitest';
import { datasetQuality, dateCadence, duplicateRowCount, missingOverview, profileColumn } from '../src/lib/profile';
import type { Column, Row } from '../src/lib/types';

const columns: Column[] = [
  { name: 'n', type: 'number' },
  { name: 'm', type: 'number' },
  { name: 's', type: 'string' },
  { name: 'd', type: 'date' },
];

const rows: Row[] = [
  { n: 1, m: 2, s: 'a', d: '2024-01-01' },
  { n: 2, m: 4, s: 'a', d: '2024-02-01' },
  { n: 3, m: 6, s: 'b', d: '' },
  { n: null, m: 8, s: 'a', d: '2024-03-01' },
  { n: 100, m: 200, s: '', d: '2024-04-01' },
];

describe('missing data and cadence', () => {
  it('summarizes incomplete rows and the columns that cause them', () => {
    const overview = missingOverview(rows, columns);
    expect(overview.incompleteRows).toBe(3);
    expect(overview.completeRows).toBe(2);
    expect(overview.columns.map((entry) => entry.name)).toEqual(['d', 'n', 's']);
    expect(overview.columns.every((entry) => entry.missing === 1)).toBe(true);
  });

  it('profiles date intervals and flags gaps beyond 1.5× the median', () => {
    const cadence = dateCadence(
      [
        { d: '2024-01-01' },
        { d: '2024-01-02' },
        { d: '2024-01-03' },
        { d: '2024-01-10' },
        { d: '' },
      ],
      'd'
    );
    expect(cadence.distinct).toBe(4);
    expect(cadence.medianDays).toBe(1);
    expect(cadence.maxGapDays).toBe(7);
    expect(cadence.irregular).toBe(1);
  });
});

describe('column profiling', () => {
  const numeric = columns.filter((column) => column.type === 'number');

  it('counts missing cells and distinct values', () => {
    const profile = profileColumn(rows, columns[0], numeric);
    expect(profile.count).toBe(4);
    expect(profile.missing).toBe(1);
    expect(profile.missingPct).toBeCloseTo(20, 9);
    expect(profile.unique).toBe(4);
  });

  it('describes numeric spread, quartiles and IQR outliers', () => {
    const profile = profileColumn(rows, columns[0], numeric);
    expect(profile.min).toBe(1);
    expect(profile.max).toBe(100);
    expect(profile.mean).toBeCloseTo(26.5, 9);
    expect(profile.median).toBeCloseTo(2.5, 9);
    expect(profile.q1).toBeCloseTo(1.75, 9);
    expect(profile.q3).toBeCloseTo(27.25, 9);
    expect(profile.outliers).toBe(1);
    expect(profile.rangeLabel).toBe('1 – 100');
  });

  it('finds the strongest numeric relationship without treating missing as zero', () => {
    const profile = profileColumn(rows, columns[0], numeric);
    expect(profile.strongest).not.toBeNull();
    expect(profile.strongest?.column).toBe('m');
    expect(profile.strongest?.r).toBeCloseTo(1, 9);
  });

  it('ranks the most frequent values for categorical columns', () => {
    const profile = profileColumn(rows, columns[2], numeric);
    expect(profile.unique).toBe(2);
    expect(profile.rangeLabel).toBe('2 distinct');
    expect(profile.topValues[0]).toMatchObject({ value: 'a', count: 3 });
    expect(profile.topValues[0].pct).toBeCloseTo(75, 9);
    expect(profile.topValues[1]).toMatchObject({ value: 'b', count: 1 });
  });

  it('summarizes date ranges and marks calculated columns', () => {
    const profile = profileColumn(rows, columns[3], numeric);
    expect(profile.missing).toBe(1);
    expect(profile.rangeLabel).toBe('2024-01-01 – 2024-04-01');
    const calculated = profileColumn(rows, { name: 'n', type: 'number', calculated: true, formula: 'n * 2' }, numeric);
    expect(calculated.calculated).toBe(true);
    expect(calculated.formula).toBe('n * 2');
  });

  it('handles an empty dataset without producing NaN', () => {
    const profile = profileColumn([], columns[0], numeric);
    expect(profile.count).toBe(0);
    expect(profile.missingPct).toBe(0);
    expect(profile.rangeLabel).toBe('—');
    expect(Number.isNaN(profile.mean)).toBe(false);
  });
});

describe('dataset quality', () => {
  it('counts duplicate records across the selected columns', () => {
    const withDuplicate: Row[] = [...rows, { ...rows[0] }];
    expect(duplicateRowCount(rows, columns)).toBe(0);
    expect(duplicateRowCount(withDuplicate, columns)).toBe(1);
  });

  it('scores completeness and duplication', () => {
    const quality = datasetQuality(rows, columns);
    expect(quality.cells).toBe(20);
    expect(quality.missingCells).toBe(3);
    expect(quality.completeness).toBeCloseTo(85, 9);
    expect(quality.duplicates).toBe(0);
    expect(quality.score).toBe(91);
    expect(quality.issues[0]).toContain('empty cells');

    const withDuplicate = datasetQuality([...rows, { ...rows[0] }], columns);
    expect(withDuplicate.duplicates).toBe(1);
    expect(withDuplicate.score).toBeLessThan(quality.score);
    expect(withDuplicate.issues.some((issue) => issue.includes('duplicate'))).toBe(true);
  });

  it('reports a perfect score for complete, unique data', () => {
    const quality = datasetQuality(
      [{ a: 1, b: 'x' }, { a: 2, b: 'y' }],
      [{ name: 'a', type: 'number' }, { name: 'b', type: 'string' }]
    );
    expect(quality.score).toBe(100);
    expect(quality.issues).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { exploreRecommendations, recommendationKindLabel } from '../src/lib/explore';
import type { Column, Row } from '../src/lib/types';

const retailColumns: Column[] = [
  { name: 'Tier', type: 'string' },
  { name: 'Region', type: 'string' },
  { name: 'Sales', type: 'number' },
  { name: 'Profit', type: 'number' },
  { name: 'Order Date', type: 'date' },
];

const retailRows: Row[] = Array.from({ length: 18 }, (_, index) => {
  const tier = index < 9 ? 'Core' : 'Premium';
  const region = ['East', 'West', 'North'][index % 3];
  const base = (tier === 'Core' ? 100 : 500) + index * 7;
  return {
    Tier: tier,
    Region: region,
    Sales: base,
    Profit: base * 0.24 + (index % 4),
    'Order Date': `2026-0${(index % 9) + 1}-01`,
  };
});

describe('exploreRecommendations', () => {
  it('surfaces the strongest relationship first and the expected chart types', () => {
    const recommendations = exploreRecommendations(retailColumns, retailRows);
    expect(recommendations[0].kind).toBe('relationship');
    expect(recommendations[0].viz).toMatchObject({ type: 'scatter', x: 'Sales', y: 'Profit', trend: true });

    const bar = recommendations.find((item) => item.viz?.type === 'bar');
    expect(bar?.viz).toMatchObject({ x: 'Tier', y: 'Sales', agg: 'sum' });
    expect(bar?.detail).toContain('2 Tier groups');

    const line = recommendations.find((item) => item.viz?.type === 'line');
    expect(line?.viz).toMatchObject({ x: 'Order Date', y: 'Sales', agg: 'sum' });

    expect(recommendations.some((item) => item.kind === 'pattern' && item.title.includes('differs'))).toBe(true);
    expect(recommendations.length).toBeLessThanOrEqual(8);
  });

  it('is deterministic and honors the limit', () => {
    const first = exploreRecommendations(retailColumns, retailRows, 3);
    const second = exploreRecommendations(retailColumns, retailRows, 3);
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
  });

  it('reports missing values and constant columns', () => {
    const columns: Column[] = [
      { name: 'Team', type: 'string' },
      { name: 'Score', type: 'number' },
      { name: 'Fixed', type: 'string' },
    ];
    const rows: Row[] = [
      { Team: 'A', Score: 1, Fixed: 'x' },
      { Team: 'A', Score: 2, Fixed: 'x' },
      { Team: 'B', Score: '', Fixed: 'x' },
      { Team: 'B', Score: 4, Fixed: 'x' },
    ];
    const recommendations = exploreRecommendations(columns, rows);
    const missing = recommendations.find((item) => item.id === 'missing-Score');
    expect(missing?.title).toContain('1 missing value');
    expect(missing?.detail).toContain('25.0%');
    const constant = recommendations.find((item) => item.id === 'constant-Fixed');
    expect(constant?.kind).toBe('quality');
    expect(constant?.detail).toContain('Every row has "x"');
  });

  it('flags outliers and strong skew in the headline measure', () => {
    const columns: Column[] = [{ name: 'Value', type: 'number' }];
    const rows: Row[] = [...Array.from({ length: 10 }, (_, index) => ({ Value: index + 1 })), { Value: 100 }];
    const recommendations = exploreRecommendations(columns, rows);
    expect(recommendations.some((item) => item.kind === 'pattern' && item.title.includes('outliers'))).toBe(true);
    expect(recommendations.some((item) => item.kind === 'pattern' && item.title.includes('skewed'))).toBe(true);
  });

  it('falls back to a table and finds dominant categories without a measure', () => {
    const columns: Column[] = [
      { name: 'Team', type: 'string' },
      { name: 'Outcome', type: 'string' },
    ];
    const rows: Row[] = [
      ...Array.from({ length: 9 }, () => ({ Team: 'Alpha', Outcome: 'Pass' })),
      ...Array.from({ length: 2 }, () => ({ Team: 'Beta', Outcome: 'Fail' })),
      { Team: 'Beta', Outcome: 'Pass' },
    ];
    const recommendations = exploreRecommendations(columns, rows);
    expect(recommendations.some((item) => item.viz?.type === 'table')).toBe(true);
    const dominant = recommendations.find((item) => item.id === 'dominant-Team');
    expect(dominant?.detail).toContain('75.0%');
  });

  it('returns a clear empty-scope recommendation', () => {
    const recommendations = exploreRecommendations([{ name: 'A', type: 'number' }], []);
    expect(recommendations).toEqual([
      expect.objectContaining({ id: 'quality-empty', kind: 'quality', score: 100 }),
    ]);
  });

  it('labels every recommendation kind', () => {
    expect(recommendationKindLabel('relationship')).toBe('Relationship');
    expect(recommendationKindLabel('pattern')).toBe('Pattern');
    expect(recommendationKindLabel('quality')).toBe('Data quality');
    expect(recommendationKindLabel('visualization')).toBe('Visualization');
  });
});

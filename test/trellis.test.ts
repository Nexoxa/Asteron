import { describe, expect, it } from 'vitest';
import { groupPanels } from '../src/lib/trellis';
import type { Row } from '../src/lib/types';

const rows: Row[] = [
  { __id: 1, Region: 'West', Sales: 10 },
  { __id: 2, Region: 'East', Sales: 20 },
  { __id: 3, Region: 'West', Sales: 30 },
];

describe('trellis grouping', () => {
  it('creates a stable single panel when no field is selected', () => {
    const result = groupPanels(rows);
    expect(result.total).toBe(1);
    expect(result.panels).toHaveLength(1);
    expect(result.panels[0].key).toBe('All rows');
    expect(result.panels[0].rows).toHaveLength(3);
  });

  it('splits by category and sorts panel keys', () => {
    const result = groupPanels(rows, 'Region');
    expect(result.total).toBe(2);
    expect(result.panels.map((panel) => panel.key)).toEqual(['East', 'West']);
    expect(result.panels.find((panel) => panel.key === 'West')?.rows).toHaveLength(2);
  });

  it('limits rendered panels without losing the total count', () => {
    const result = groupPanels(rows, 'Region', 1);
    expect(result.panels).toHaveLength(1);
    expect(result.total).toBe(2);
    expect(result.panels[0].key).toBe('East');
  });

  it('handles empty row sets', () => {
    expect(groupPanels([], 'Region').total).toBe(0);
    expect(groupPanels([], undefined).panels).toHaveLength(1);
  });
});

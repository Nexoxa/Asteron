import { describe, expect, it } from 'vitest';
import { beeswarmOffsets } from '../src/lib/beeswarm';

describe('beeswarm offsets', () => {
  it('alternates points that share a collision bin', () => {
    const offsets = beeswarmOffsets([
      { id: 1, bin: 4 },
      { id: 2, bin: 4 },
      { id: 3, bin: 4 },
      { id: 4, bin: 4 },
    ]);
    expect(offsets.get(1)).toBe(0);
    expect(offsets.get(2)).toBe(1);
    expect(offsets.get(3)).toBe(-1);
    expect(offsets.get(4)).toBe(2);
  });

  it('places points in different bins at the center', () => {
    const offsets = beeswarmOffsets([
      { id: 10, bin: 1 },
      { id: 11, bin: 2 },
      { id: 12, bin: 3 },
    ]);
    expect([...offsets.values()]).toEqual([0, 0, 0]);
  });

  it('is deterministic and independent of input order', () => {
    const a = beeswarmOffsets([
      { id: 1, bin: 2 },
      { id: 2, bin: 2 },
    ]);
    const b = beeswarmOffsets([
      { id: 2, bin: 2 },
      { id: 1, bin: 2 },
    ]);
    expect([...a.entries()]).toEqual([...b.entries()]);
    expect(beeswarmOffsets([]).size).toBe(0);
  });
});

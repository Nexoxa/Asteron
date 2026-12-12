import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  MIN_WIDTH,
  MIN_HEIGHT,
  parseWindowState,
  isVisibleOn,
  restoreBounds,
} = require('../electron/windowState.cjs') as {
  DEFAULT_WIDTH: number;
  DEFAULT_HEIGHT: number;
  MIN_WIDTH: number;
  MIN_HEIGHT: number;
  parseWindowState: (raw: unknown) => { width: number; height: number; x?: number; y?: number; maximized: boolean } | null;
  isVisibleOn: (bounds: { x?: number; y?: number; width: number; height: number }, areas: unknown) => boolean;
  restoreBounds: (
    saved: { width: number; height: number; x?: number; y?: number; maximized: boolean } | null,
    areas: unknown,
  ) => { width: number; height: number; x?: number; y?: number };
};

const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

describe('desktop window state', () => {
  it('keeps a valid size, position and maximized flag', () => {
    expect(parseWindowState('{"x":120,"y":80,"width":1440,"height":900,"maximized":true}')).toEqual({
      x: 120,
      y: 80,
      width: 1440,
      height: 900,
      maximized: true,
    });
    expect(parseWindowState(null)).toBeNull();
    expect(parseWindowState('damaged')).toBeNull();
    expect(parseWindowState('\uFEFF{"width":1200,"height":800}')).toMatchObject({ width: 1200, height: 800 });
    expect(parseWindowState({ width: 300, height: 200 })).toEqual({
      width: MIN_WIDTH,
      height: MIN_HEIGHT,
      maximized: false,
    });
  });

  it('drops a position that is no longer on any screen', () => {
    const saved = parseWindowState({ x: 4000, y: 3000, width: 1400, height: 900 })!;
    expect(isVisibleOn(saved, [workArea])).toBe(false);
    expect(restoreBounds(saved, [workArea])).toEqual({ width: 1400, height: 900 });
    expect(restoreBounds(saved, [{ x: 3800, y: 2800, width: 1920, height: 1040 }])).toMatchObject({ x: 4000, y: 3000 });
  });

  it('uses the default size on first launch and keeps an on-screen position', () => {
    expect(restoreBounds(null, [workArea])).toEqual({ width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT });
    const saved = parseWindowState({ x: 100, y: 120, width: 1280, height: 800 })!;
    expect(restoreBounds(saved, [workArea])).toEqual({ x: 100, y: 120, width: 1280, height: 800 });
  });
});

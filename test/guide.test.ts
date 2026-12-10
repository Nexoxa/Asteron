import { describe, expect, it } from 'vitest';
import type { Page } from '../src/lib/types';
import { guideIndex, guideMove, guideProgress, guideSteps } from '../src/lib/guide';

const pages: Page[] = [
  {
    id: 'page-1',
    title: 'Overview',
    text: '\n  Start with the total sales.\nSecond line.',
    vizzes: [
      { id: 'viz-1', type: 'bar', title: 'Sales', x: 'Region', y: 'Sales' },
      { id: 'viz-2', type: 'line', title: 'Profit', x: 'Month', y: 'Profit' },
    ],
  },
  {
    id: 'page-2',
    title: 'Detail',
    text: '',
    vizzes: [],
    components: [{ id: 'comp-1', type: 'button', title: 'Next' }],
  },
  { id: 'page-3', title: 'Empty', text: '', vizzes: [] },
];

describe('guided steps', () => {
  it('uses the first text line, then a content count, then an empty note', () => {
    const steps = guideSteps(pages);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toMatchObject({ pageId: 'page-1', title: 'Overview', detail: 'Start with the total sales.' });
    expect(steps[1].detail).toBe('1 component');
    expect(steps[2].detail).toBe('No content yet');
  });

  it('finds a page index and falls back to the first step', () => {
    const steps = guideSteps(pages);
    expect(guideIndex(steps, 'page-2')).toBe(1);
    expect(guideIndex(steps, 'missing')).toBe(0);
  });

  it('moves between steps without leaving the range', () => {
    expect(guideMove(0, 1, 3)).toBe(1);
    expect(guideMove(2, 1, 3)).toBe(2);
    expect(guideMove(0, -1, 3)).toBe(0);
    expect(guideMove(1, 2, 3)).toBe(2);
    expect(guideMove(0, 1, 0)).toBe(0);
  });

  it('labels progress and handles an empty guide', () => {
    expect(guideProgress(0, 3)).toBe('Step 1 of 3');
    expect(guideProgress(2, 3)).toBe('Step 3 of 3');
    expect(guideProgress(9, 3)).toBe('Step 3 of 3');
    expect(guideProgress(0, 0)).toBe('No steps');
  });
});

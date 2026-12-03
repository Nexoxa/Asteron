import { describe, expect, it, vi } from 'vitest';
import { markProps } from '../src/charts/primitives';

function keyEvent(overrides: Record<string, unknown> = {}) {
  return {
    key: 'Enter',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    preventDefault: vi.fn(),
    ...overrides,
  };
}

describe('markProps', () => {
  it('makes a mark focusable and names it for assistive technology', () => {
    const props = markProps('Office Supplies: median 278.92', () => {});
    expect(props.tabIndex).toBe(0);
    expect(props.role).toBe('button');
    expect(props['aria-label']).toBe('Office Supplies: median 278.92');
  });

  it('marks on Enter and Space with additive modifiers, and ignores other keys', () => {
    const calls: boolean[] = [];
    const props = markProps('Arizona', (additive) => calls.push(additive));
    const enter = keyEvent({ shiftKey: true });
    props.onKeyDown(enter as never);
    expect(enter.preventDefault).toHaveBeenCalled();
    props.onKeyDown(keyEvent({ key: ' ' }) as never);
    props.onKeyDown(keyEvent({ key: 'Tab' }) as never);
    expect(calls).toEqual([true, false]);
  });

  it('keeps table rows in the row role', () => {
    expect(markProps('Row 1', () => {}, 'row').role).toBe('row');
  });
});

import { describe, expect, it } from 'vitest';
import { alertStatus, describeAlert, evaluateAlert, evaluateAlerts } from '../src/lib/alerts';
import type { Row } from '../src/lib/types';

const rows: Row[] = [
  { __id: 1, Sales: 10 },
  { __id: 2, Sales: 30 },
];

describe('alerts', () => {
  it('triggers above and stays quiet below the threshold', () => {
    const above = evaluateAlert({ id: 'a', measure: 'Sales', agg: 'sum', op: 'above', threshold: 39 }, rows);
    expect(above.value).toBe(40);
    expect(above.triggered).toBe(true);

    const below = evaluateAlert({ id: 'b', measure: 'Sales', agg: 'sum', op: 'below', threshold: 40 }, rows);
    expect(below.value).toBe(40);
    expect(below.triggered).toBe(false);
  });

  it('counts rows when the rule has no measure', () => {
    const state = evaluateAlert({ id: 'c', op: 'above', threshold: 1 }, rows);
    expect(state.value).toBe(2);
    expect(state.triggered).toBe(true);
    expect(alertStatus(state.rule, state.triggered)).toBe('Triggered');
  });

  it('honours a disabled rule', () => {
    const state = evaluateAlert({ id: 'd', op: 'above', threshold: 0, enabled: false }, rows);
    expect(state.triggered).toBe(false);
    expect(alertStatus(state.rule, state.triggered)).toBe('Off');
    expect(alertStatus(state.rule, true)).toBe('Off');
  });

  it('evaluates an empty scope as zero', () => {
    expect(evaluateAlert({ id: 'e', op: 'above', threshold: 0 }, []).triggered).toBe(false);
    expect(evaluateAlert({ id: 'e', op: 'below', threshold: 1 }, []).triggered).toBe(true);
  });

  it('describes the scope and threshold', () => {
    expect(describeAlert({ id: 'f', measure: 'Sales', agg: 'avg', op: 'below', threshold: 12 })).toBe(
      'Average of Sales below 12'
    );
    expect(describeAlert({ id: 'g', op: 'above', threshold: 5000 })).toBe('Row count above 5,000');
  });

  it('evaluates every rule against the scope', () => {
    const states = evaluateAlerts(
      [
        { id: 'h', measure: 'Sales', agg: 'max', op: 'above', threshold: 20 },
        { id: 'i', measure: 'Sales', agg: 'min', op: 'above', threshold: 20 },
      ],
      rows
    );
    expect(states.map((state) => state.triggered)).toEqual([true, false]);
  });
});

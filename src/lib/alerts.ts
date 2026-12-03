import { aggValue } from './agg';
import { fmt } from './scale';
import type { Agg, AlertOp, AlertRule, Row } from './types';

export type AlertState = { rule: AlertRule; value: number; triggered: boolean };

export const AGG_LABELS: Record<Agg, string> = {
  sum: 'Sum',
  avg: 'Average',
  count: 'Count',
  min: 'Minimum',
  max: 'Maximum',
  median: 'Median',
  distinct: 'Distinct count',
  stdev: 'Standard deviation',
  var: 'Variance',
};

/** The aggregate a rule watches; a rule without a measure watches the row count. */
export function alertScope(rule: AlertRule): string {
  if (!rule.measure) return 'Row count';
  return `${AGG_LABELS[rule.agg ?? 'sum']} of ${rule.measure}`;
}

/** One-line description, also used as the notification text. */
export function describeAlert(rule: AlertRule): string {
  return `${alertScope(rule)} ${rule.op} ${fmt(rule.threshold)}`;
}

/**
 * Evaluate a rule over the filtered rows. A disabled rule never triggers, and
 * a non-finite aggregate (no numeric rows) stays quiet rather than firing on 0.
 */
export function evaluateAlert(rule: AlertRule, rows: Row[]): AlertState {
  const value = aggValue(rows, rule.measure, rule.measure ? rule.agg ?? 'sum' : 'count');
  const triggered =
    rule.enabled !== false &&
    Number.isFinite(value) &&
    (rule.op === 'above' ? value > rule.threshold : value < rule.threshold);
  return { rule, value, triggered };
}

export function evaluateAlerts(rules: AlertRule[], rows: Row[]): AlertState[] {
  return rules.map((rule) => evaluateAlert(rule, rows));
}

export function alertStatus(rule: AlertRule, triggered: boolean): 'Triggered' | 'OK' | 'Off' {
  if (rule.enabled === false) return 'Off';
  return triggered ? 'Triggered' : 'OK';
}

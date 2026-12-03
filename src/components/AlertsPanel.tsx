import { useState } from 'react';
import { AGG_LABELS, alertStatus, describeAlert, type AlertState } from '../lib/alerts';
import { fmt } from '../lib/scale';
import { numericColumns } from '../lib/stats';
import type { Agg, AlertOp, AlertRule, Column, SideTab } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  alerts: AlertRule[];
  states: AlertState[];
  columns: Column[];
  editing: boolean;
  onAlerts: (alerts: AlertRule[]) => void;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

const AGGS: Agg[] = ['sum', 'avg', 'min', 'max', 'median', 'distinct', 'stdev'];
const OPS: AlertOp[] = ['above', 'below'];

export default function AlertsPanel({ alerts, states, columns, editing, onAlerts, onTab, onClose }: Props) {
  const numeric = numericColumns(columns);
  const [measure, setMeasure] = useState('');
  const [agg, setAgg] = useState<Agg>('sum');
  const [op, setOp] = useState<AlertOp>('above');
  const [threshold, setThreshold] = useState('');
  const triggered = states.filter((state) => state.triggered).length;

  const update = (id: string, patch: Partial<AlertRule>) =>
    onAlerts(alerts.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));

  const add = () => {
    const value = Number(threshold);
    if (!threshold.trim() || !Number.isFinite(value)) return;
    onAlerts([
      ...alerts,
      {
        id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        measure: measure || undefined,
        agg: measure ? agg : 'count',
        op,
        threshold: value,
      },
    ]);
    setThreshold('');
  };

  const canAdd = !!threshold.trim() && Number.isFinite(Number(threshold));

  return (
    <aside className="filter-panel data-panel alerts-panel">
      <SideTabs active="alerts" alertCount={triggered} onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Alerts</span>
        <span className="fp-count">{triggered} triggered · {alerts.length} rule{alerts.length === 1 ? '' : 's'}</span>
      </div>
      <div className="fp-body">
        <p className="fp-note">
          A rule watches one aggregate over the filtered rows and triggers when it passes its threshold.
          Rules are analysis content: they travel with undo, bookmarks and saved documents. Webhook, email
          and chat delivery are integration-backed — connect a service before relying on them.
        </p>

        {states.length === 0 ? (
          <div className="data-empty">No alert rules yet. Add a threshold below.</div>
        ) : (
          <ul className="alert-list">
            {states.map(({ rule, value, triggered: firing }) => (
              <li key={rule.id} className={`alert-row${firing ? ' triggered' : ''}`}>
                <div className="alert-main">
                  <span className="alert-state">{alertStatus(rule, firing)}</span>
                  <span className="alert-desc">{describeAlert(rule)}</span>
                  <span className="alert-value">{fmt(value)}</span>
                </div>
                {editing && (
                  <div className="alert-edit">
                    <label>
                      <input
                        type="checkbox"
                        checked={rule.enabled !== false}
                        onChange={(e) => update(rule.id, { enabled: e.target.checked })}
                      />{' '}
                      Enabled
                    </label>
                    <label className="spc-field">
                      <span>Threshold</span>
                      <input
                        type="number"
                        step="any"
                        value={rule.threshold}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          if (Number.isFinite(next)) update(rule.id, { threshold: next });
                        }}
                        aria-label={`Threshold for ${describeAlert(rule)}`}
                      />
                    </label>
                    <button
                      className="icon-btn"
                      onClick={() => onAlerts(alerts.filter((candidate) => candidate.id !== rule.id))}
                      title="Delete alert rule"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {editing && (
          <div className="alert-add">
            <div className="spc-row">
              <label className="spc-field">
                <span>Measure</span>
                <select value={measure} onChange={(e) => setMeasure(e.target.value)} aria-label="Alert measure">
                  <option value="">Row count</option>
                  {numeric.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>
              {measure && (
                <label className="spc-field">
                  <span>Aggregate</span>
                  <select value={agg} onChange={(e) => setAgg(e.target.value as Agg)} aria-label="Alert aggregate">
                    {AGGS.map((value) => (
                      <option key={value} value={value}>{AGG_LABELS[value]}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="spc-row">
              <label className="spc-field">
                <span>Condition</span>
                <select value={op} onChange={(e) => setOp(e.target.value as AlertOp)} aria-label="Alert condition">
                  {OPS.map((value) => (
                    <option key={value} value={value}>{value === 'above' ? 'Above' : 'Below'}</option>
                  ))}
                </select>
              </label>
              <label className="spc-field">
                <span>Threshold</span>
                <input
                  type="number"
                  step="any"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  aria-label="Alert threshold"
                  placeholder="0"
                />
              </label>
            </div>
            <button className="tbtn primary" onClick={add} disabled={!canAdd}>Add alert</button>
          </div>
        )}
      </div>
    </aside>
  );
}

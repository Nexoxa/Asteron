import { useEffect, useMemo, useState } from 'react';
import {
  MODEL_REGISTRY_EVENT,
  addRule,
  approveModel,
  latestRun,
  loadModelRegistry,
  modelRuleStatus,
  newModelVersion,
  removeRule,
  retireModel,
  saveModelRegistry,
  updateModelMetadata,
  upsertRegistryModel,
  type ModelRuleOperator,
  type RegistryModel,
} from '../lib/modelRegistry';

const OPERATORS: { value: ModelRuleOperator; label: string }[] = [
  { value: '>', label: '>' },
  { value: '>=', label: '≥' },
  { value: '<', label: '<' },
  { value: '<=', label: '≤' },
];

function num(value: number | string | undefined): string {
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—';
  return value ?? '—';
}

function statusClass(status: RegistryModel['status']): string {
  return `registry-status registry-status-${status}`;
}

export default function ModelRegistry() {
  const [models, setModels] = useState<RegistryModel[]>(() => loadModelRegistry());
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState('');
  const [approver, setApprover] = useState('');
  const [owner, setOwner] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [ruleMetric, setRuleMetric] = useState('');
  const [ruleOperator, setRuleOperator] = useState<ModelRuleOperator>('>');
  const [ruleThreshold, setRuleThreshold] = useState('');
  const [saved, setSaved] = useState('');

  const refresh = () => {
    const next = loadModelRegistry();
    setModels(next);
    setSelectedId((current) => (next.some((model) => model.id === current) ? current : next[0]?.id ?? ''));
  };

  useEffect(() => {
    refresh();
    const onRegistry = () => refresh();
    window.addEventListener(MODEL_REGISTRY_EVENT, onRegistry);
    window.addEventListener('storage', onRegistry);
    return () => {
      window.removeEventListener(MODEL_REGISTRY_EVENT, onRegistry);
      window.removeEventListener('storage', onRegistry);
    };
  }, []);

  const selected = models.find((model) => model.id === selectedId) ?? models[0] ?? null;
  const latest = selected ? latestRun(selected) : null;
  const ruleStatus = useMemo(() => (selected ? modelRuleStatus(selected) : []), [selected]);
  const metricNames = useMemo(() => (selected ? Object.keys(selected.metrics) : []), [selected]);

  useEffect(() => {
    if (!selected) return;
    setOwner(selected.owner);
    setDescription(selected.description);
    setTags(selected.tags.join(', '));
    setApprover(selected.approvedBy ?? '');
    setRuleMetric((current) => (Object.keys(selected.metrics).includes(current) ? current : Object.keys(selected.metrics)[0] ?? ''));
    setRuleThreshold('');
    setError('');
    setSaved('');
  }, [selected?.id]);

  const persist = (next: RegistryModel[]) => {
    if (!saveModelRegistry(next)) {
      setError('The model registry could not be saved in this browser.');
      return false;
    }
    setModels(next);
    return true;
  };
  const replace = (model: RegistryModel) => {
    if (persist(upsertRegistryModel(models, model))) setSelectedId(model.id);
  };
  const saveMetadata = () => {
    if (!selected) return;
    replace(updateModelMetadata(selected, { owner, description, tags: tags.split(',') }));
    setSaved('Metadata saved');
  };
  const approve = () => {
    if (!selected) return;
    try {
      replace(approveModel(selected, approver));
      setSaved('Approved');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The model could not be approved.');
    }
  };
  const addMonitoringRule = () => {
    if (!selected) return;
    try {
      replace(addRule(selected, {
        metric: ruleMetric,
        operator: ruleOperator,
        threshold: Number(ruleThreshold),
        enabled: true,
      }));
      setRuleThreshold('');
      setSaved('Monitoring rule added');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The rule could not be added.');
    }
  };
  const removeMonitoringRule = (ruleId: string) => {
    if (!selected) return;
    replace(removeRule(selected, ruleId));
  };
  const makeVersion = () => {
    if (!selected) return;
    replace(newModelVersion(selected));
    setSaved(`Version ${selected.version + 1} created as draft`);
  };
  const retire = () => {
    if (!selected) return;
    replace(retireModel(selected));
    setSaved('Model retired');
  };

  return (
    <section className="stat-registry" aria-label="Model registry and monitoring">
      <div className="stat-heading">Model registry &amp; monitoring</div>
      <div className="stat-fit-note">
        Registry entries hold metadata, a portable recipe or service model reference, metrics and run history. Rows and
        credentials are never stored. Live scoring stays on the external analysis service boundary.
      </div>

      {models.length === 0 ? (
        <div className="stat-empty-note">
          Register a model from Model development or a service response with a model id. Drafts can be versioned,
          approved, monitored and retired.
        </div>
      ) : (
        <>
          <div className="stat-prob-grid">
            <label className="stat-prob-field registry-select">
              <span>Model</span>
              <select value={selected?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)} aria-label="Registry model">
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name} · v{model.version} · {model.status}
                  </option>
                ))}
              </select>
            </label>
            <div className="registry-summary">
              <span className={selected ? statusClass(selected.status) : ''}>{selected?.status ?? '—'}</span>
              <span>v{selected?.version ?? 1}</span>
              <span>{selected?.source === 'service' ? 'service model' : 'local recipe'}</span>
            </div>
          </div>

          {selected && (
            <>
              <div className="stat-grid stat-regression-fit">
                <div className="stat-cell"><span className="stat-label">Task</span><span className="stat-value">{selected.task}</span></div>
                <div className="stat-cell"><span className="stat-label">Target</span><span className="stat-value predictive-model-name">{selected.target || '—'}</span></div>
                <div className="stat-cell"><span className="stat-label">Algorithm</span><span className="stat-value predictive-model-name">{selected.algorithm || '—'}</span></div>
                <div className="stat-cell"><span className="stat-label">Runs</span><span className="stat-value">{selected.runs.length}</span></div>
                <div className="stat-cell"><span className="stat-label">Rules</span><span className="stat-value">{selected.rules.length}</span></div>
                <div className="stat-cell"><span className="stat-label">Latest run</span><span className="stat-value predictive-model-name">{latest?.at.slice(0, 10) ?? '—'}</span></div>
              </div>

              {selected.modelId && <div className="stat-fit-note">Service model id: <strong>{selected.modelId}</strong></div>}

              <div className="stat-heading">Metadata</div>
              <div className="stat-prob-grid">
                <label className="stat-prob-field">
                  <span>Owner</span>
                  <input value={owner} onChange={(event) => setOwner(event.target.value)} aria-label="Registry owner" />
                </label>
                <label className="stat-prob-field registry-description">
                  <span>Description</span>
                  <input value={description} onChange={(event) => setDescription(event.target.value)} aria-label="Registry description" />
                </label>
                <label className="stat-prob-field">
                  <span>Tags (comma separated)</span>
                  <input value={tags} onChange={(event) => setTags(event.target.value)} aria-label="Registry tags" />
                </label>
              </div>
              <div className="registry-actions">
                <button type="button" className="link-btn" onClick={saveMetadata}>Save metadata</button>
                <label className="stat-prob-field registry-approver">
                  <span>Approver</span>
                  <input value={approver} onChange={(event) => setApprover(event.target.value)} aria-label="Registry approver" />
                </label>
                <button type="button" className="link-btn" onClick={approve} disabled={selected.status === 'approved'}>Approve</button>
                <button type="button" className="link-btn" onClick={makeVersion}>New version</button>
                <button type="button" className="link-btn" onClick={retire} disabled={selected.status === 'retired'}>Retire</button>
              </div>
              {saved && <div className="stat-fit-note registry-saved">{saved}</div>}

              <div className="stat-heading">Latest metrics</div>
              {latest && Object.keys(latest.metrics).length > 0 ? (
                <div className="stat-grid stat-regression-fit">
                  {Object.entries(latest.metrics).slice(0, 8).map(([key, value]) => (
                    <div className="stat-cell" key={key}><span className="stat-label">{key}</span><span className="stat-value">{num(value)}</span></div>
                  ))}
                </div>
              ) : (
                <div className="stat-empty-note">No metrics were recorded for this model.</div>
              )}

              <div className="stat-heading">Monitoring rules</div>
              <div className="registry-rule-row">
                <label className="stat-prob-field">
                  <span>Metric</span>
                  <select value={ruleMetric} onChange={(event) => setRuleMetric(event.target.value)} aria-label="Monitoring metric">
                    {metricNames.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label className="stat-prob-field">
                  <span>Operator</span>
                  <select value={ruleOperator} onChange={(event) => setRuleOperator(event.target.value as ModelRuleOperator)} aria-label="Monitoring operator">
                    {OPERATORS.map((operator) => <option key={operator.value} value={operator.value}>{operator.label}</option>)}
                  </select>
                </label>
                <label className="stat-prob-field">
                  <span>Threshold</span>
                  <input type="number" step="any" value={ruleThreshold} onChange={(event) => setRuleThreshold(event.target.value)} aria-label="Monitoring threshold" />
                </label>
                <button type="button" className="link-btn" onClick={addMonitoringRule} disabled={!ruleMetric || !ruleThreshold.trim()}>Add rule</button>
              </div>

              {ruleStatus.length === 0 ? (
                <div className="stat-empty-note">No monitoring rules. Add one against a latest-run metric.</div>
              ) : (
                <table className="stat-test-table registry-rules">
                  <thead><tr><th>Metric</th><th>Rule</th><th>Latest</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {ruleStatus.map(({ rule, value, triggered }) => (
                      <tr key={rule.id}>
                        <th>{rule.metric}</th>
                        <td>{rule.operator} {rule.threshold}</td>
                        <td>{value === null ? '—' : num(value)}</td>
                        <td className={triggered === true ? 'registry-flagged' : triggered === false ? 'registry-ok' : ''}>
                          {triggered === null ? 'not evaluated' : triggered ? 'flagged' : 'within rule'}
                        </td>
                        <td><button type="button" className="link-btn" onClick={() => removeMonitoringRule(rule.id)}>Remove</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div className="stat-heading">Run history</div>
              {selected.runs.length === 0 ? (
                <div className="stat-empty-note">No runs recorded for this version yet.</div>
              ) : (
                <table className="stat-test-table registry-runs">
                  <thead><tr><th>When</th><th>Rows</th><th>Metrics</th><th>Note</th></tr></thead>
                  <tbody>
                    {selected.runs.slice(0, 8).map((run) => (
                      <tr key={run.id}>
                        <th>{run.at.slice(0, 16).replace('T', ' ')}</th>
                        <td>{run.rows ?? '—'}</td>
                        <td>{Object.entries(run.metrics).slice(0, 3).map(([key, value]) => `${key} ${num(value)}`).join(' · ') || '—'}</td>
                        <td>{run.note ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {selected.source === 'service' && (
                <div className="stat-fit-note">
                  This entry references a service model. Use External analysis service for live scoring; Asteron stores
                  only the model id and returned metrics.
                </div>
              )}
            </>
          )}
        </>
      )}

      {error && <div className="stat-empty-note stat-test-error">{error}</div>}
    </section>
  );
}

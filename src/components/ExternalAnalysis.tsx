import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import {
  buildAnalysisRequest,
  runAnalysisService,
  type AnalysisResponse,
  type AnalysisRuntime,
  type AnalysisScope,
} from '../lib/analysisService';
import {
  loadScriptLibrary,
  makeSnippet,
  removeSnippet,
  saveScriptLibrary,
  upsertSnippet,
  type ScriptSnippet,
} from '../lib/scriptLibrary';
import {
  MODEL_REGISTRY_EVENT,
  loadModelRegistry,
  makeServiceModel,
  saveModelRegistry,
  upsertRegistryModel,
} from '../lib/modelRegistry';

type Props = { rows: Row[]; columns: Column[] };

const PYTHON_TEMPLATE = `# payload is the JSON request body.
import pandas as pd

frame = pd.DataFrame(payload["data"]["rows"])
summary = frame.describe(include="all").reset_index()
return {
    "columns": [{"name": str(c), "type": "string"} for c in summary.columns],
    "rows": summary.to_dict(orient="records"),
    "logs": [f"Scored {len(frame)} rows on Python"],
    "metrics": {"rows": len(frame)},
}`;

const PYTHON_ML_TEMPLATE = `# Server-side model execution. The browser sends rows only after Run.
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

frame = pd.DataFrame(payload["data"]["rows"])
outcome = frame.columns[-1]
features = [column for column in frame.columns if column != outcome]
model = RandomForestClassifier(n_estimators=200, random_state=42)
model.fit(frame[features], frame[outcome])
predicted = model.predict(frame[features])
return {
    "columns": [{"name": "row", "type": "number"}, {"name": "prediction", "type": "string"}],
    "rows": [{"row": i, "prediction": str(v)} for i, v in enumerate(predicted)],
    "logs": [f"Trained and scored {len(frame)} rows"],
    "metrics": {"rows": len(frame)},
    "modelId": "rf-42",
}`;

const R_TEMPLATE = `# payload is the JSON request body.
rows <- payload$data$rows
frame <- as.data.frame(rows)
out <- data.frame(column = names(frame), class = vapply(frame, class, character(1)))
list(
  columns = list(list(name = "column", type = "string"), list(name = "class", type = "string")),
  rows = out,
  logs = list(paste("Scored", nrow(frame), "rows on R")),
  metrics = list(rows = nrow(frame))
)`;

const R_ENTERPRISE_TEMPLATE = `# Enterprise R runtime: same response contract, governed by the service.
rows <- payload$data$rows
list(
  columns = list(list(name = "rows", type = "number")),
  rows = list(list(rows = length(rows))),
  logs = list("Enterprise R runtime accepted the request"),
  metrics = list(rows = length(rows))
)`;

const TEMPLATES: Record<AnalysisRuntime, string> = {
  python: PYTHON_TEMPLATE,
  r: R_TEMPLATE,
  'enterprise-r': R_ENTERPRISE_TEMPLATE,
};

const RUNTIME_LABELS: Record<AnalysisRuntime, string> = {
  python: 'Python',
  r: 'R',
  'enterprise-r': 'Enterprise R',
};

function cell(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—';
  const text = String(value);
  return text.length > 80 ? `${text.slice(0, 78)}…` : text;
}

export default function ExternalAnalysis({ rows, columns }: Props) {
  const [endpoint, setEndpoint] = useState('');
  const [token, setToken] = useState('');
  const [runtime, setRuntime] = useState<AnalysisRuntime>('python');
  const [scope, setScope] = useState<AnalysisScope>('schema');
  const [sampleSize, setSampleSize] = useState(50);
  const [script, setScript] = useState(PYTHON_TEMPLATE);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState('');
  const [library, setLibrary] = useState<ScriptSnippet[]>(() => loadScriptLibrary());
  const [libraryName, setLibraryName] = useState('');
  const [selectedSnippet, setSelectedSnippet] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [serviceRegistered, setServiceRegistered] = useState(false);

  const sentRows = scope === 'all' ? rows.length : scope === 'sample' ? Math.min(sampleSize, rows.length) : 0;
  const responseColumns = useMemo(() => {
    if (!result) return [];
    if (result.columns.length) return result.columns.map((column) => column.name);
    const first = result.rows[0];
    return first ? Object.keys(first) : [];
  }, [result]);

  const registerServiceModel = () => {
    if (!result?.modelId) return;
    try {
      const name = serviceName.trim() || `${RUNTIME_LABELS[runtime]} service model`;
      const entry = makeServiceModel(name, runtime, result.modelId, result.metrics, result.rows.length || null);
      const next = upsertRegistryModel(loadModelRegistry(), entry);
      if (!saveModelRegistry(next)) throw new Error('The model registry could not be saved in this browser.');
      window.dispatchEvent(new CustomEvent(MODEL_REGISTRY_EVENT));
      setServiceName(name);
      setServiceRegistered(true);
    } catch (error) {
      setServiceRegistered(false);
      setError(error instanceof Error ? error.message : 'The service model could not be registered.');
    }
  };
  const run = async () => {
    setServiceRegistered(false);
    setRunning(true);
    setError('');
    setResult(null);
    try {
      const request = buildAnalysisRequest(rows, columns, { runtime, script, scope, sampleSize });
      setResult(await runAnalysisService(endpoint, token, request));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The analytical service request failed.');
    } finally {
      setRunning(false);
    }
  };
  const useTemplate = (template: 'summary' | 'ml') => {
    setScript(template === 'ml' && runtime === 'python' ? PYTHON_ML_TEMPLATE : TEMPLATES[runtime]);
  };
  const loadSnippet = (id: string) => {
    const snippet = library.find((entry) => entry.id === id);
    setSelectedSnippet(id);
    if (!snippet) return;
    setRuntime(snippet.runtime);
    setScript(snippet.script);
    setLibraryName(snippet.name);
  };
  const saveCurrent = () => {
    try {
      const snippet = makeSnippet(libraryName || `${RUNTIME_LABELS[runtime]} snippet`, runtime, script);
      const next = upsertSnippet(library, snippet);
      setLibrary(next);
      setSelectedSnippet(snippet.id);
      setLibraryName(snippet.name);
      if (!saveScriptLibrary(next)) setError('The snippet could not be saved in this browser.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The snippet could not be saved.');
    }
  };
  const deleteCurrent = () => {
    if (!selectedSnippet) return;
    const next = removeSnippet(library, selectedSnippet);
    setLibrary(next);
    setSelectedSnippet('');
    if (!saveScriptLibrary(next)) setError('The snippet could not be removed from this browser.');
  };

  return (
    <section className="stat-external" aria-label="External analysis service">
      <div className="stat-heading">External analysis service</div>
      <div className="stat-fit-note">
        Python, R and enterprise R run on an operator-supplied service. Asteron has no bundled runtime, and no row is
        sent until you press Run. Use https for a remote endpoint; http is accepted only on loopback.
      </div>

      <div className="stat-prob-grid">
        <label className="stat-prob-field analysis-service-endpoint">
          <span>Service endpoint</span>
          <input
            type="url"
            value={endpoint}
            placeholder="http://127.0.0.1:4317/run"
            onChange={(event) => setEndpoint(event.target.value)}
            aria-label="Analysis service endpoint"
          />
        </label>
        <label className="stat-prob-field">
          <span>Bearer token</span>
          <input
            type="password"
            value={token}
            placeholder="Optional; kept in this panel"
            onChange={(event) => setToken(event.target.value)}
            aria-label="Analysis service token"
          />
        </label>
        <label className="stat-prob-field">
          <span>Runtime</span>
          <select
            value={runtime}
            onChange={(event) => {
              const next = event.target.value as AnalysisRuntime;
              setRuntime(next);
              setScript(TEMPLATES[next]);
              setSelectedSnippet('');
            }}
            aria-label="Analysis runtime"
          >
            <option value="python">Python</option>
            <option value="r">R</option>
            <option value="enterprise-r">Enterprise R</option>
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Send</span>
          <select value={scope} onChange={(event) => setScope(event.target.value as AnalysisScope)} aria-label="Analysis data scope">
            <option value="schema">Column metadata only</option>
            <option value="sample">Sample rows</option>
            <option value="all">All filtered rows</option>
          </select>
        </label>
        {scope === 'sample' && (
          <label className="stat-prob-field">
            <span>Sample size</span>
            <select value={sampleSize} onChange={(event) => setSampleSize(Number(event.target.value))} aria-label="Analysis sample size">
              <option value={25}>25 rows</option>
              <option value={50}>50 rows</option>
              <option value={100}>100 rows</option>
              <option value={250}>250 rows</option>
            </select>
          </label>
        )}
      </div>

      {scope === 'all' && (
        <div className="stat-empty-note analysis-service-warning">
          This sends all {rows.length.toLocaleString()} filtered rows to the endpoint when you press Run. The service
          must be approved for this data.
        </div>
      )}

      <div className="analysis-service-script-head">
        <span className="stat-test-checks-label">Script · runs on the service</span>
        <span className="analysis-service-actions">
          <button type="button" className="link-btn" onClick={() => useTemplate('summary')}>Template</button>
          {runtime === 'python' && <button type="button" className="link-btn" onClick={() => useTemplate('ml')}>ML template</button>}
          <button type="button" className="link-btn" onClick={saveCurrent}>Save snippet</button>
        </span>
      </div>
      <textarea
        className="analysis-service-editor"
        value={script}
        onChange={(event) => setScript(event.target.value)}
        spellCheck={false}
        aria-label="Analysis script"
      />
      <div className="analysis-service-runrow">
        <label className="stat-prob-field">
          <span>Snippet name</span>
          <input
            value={libraryName}
            placeholder="Reusable name"
            onChange={(event) => setLibraryName(event.target.value)}
            aria-label="Snippet name"
          />
        </label>
        <label className="stat-prob-field">
          <span>Saved snippets</span>
          <select value={selectedSnippet} onChange={(event) => loadSnippet(event.target.value)} aria-label="Saved snippets">
            <option value="">Choose a snippet</option>
            {library.map((snippet) => <option key={snippet.id} value={snippet.id}>{snippet.name}</option>)}
          </select>
        </label>
        <button type="button" className="link-btn" onClick={deleteCurrent} disabled={!selectedSnippet}>Delete</button>
        <button type="button" className="link-btn analysis-service-run" onClick={() => { void run(); }} disabled={running || !endpoint.trim() || !script.trim()}>
          {running ? 'Running…' : 'Run on service'}
        </button>
      </div>
      <div className="stat-fit-note">
        Sending {sentRows.toLocaleString()} {sentRows === 1 ? 'row' : 'rows'} · {rows.length.toLocaleString()} in scope · {columns.length} columns ·{' '}
        {RUNTIME_LABELS[runtime]} · token and endpoint stay in this panel
      </div>

      {error && <div className="stat-empty-note stat-test-error">{error}</div>}

      {result && (
        <>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Returned rows</span><span className="stat-value">{result.rows.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Columns</span><span className="stat-value">{result.columns.length}</span></div>
            <div className="stat-cell"><span className="stat-label">Runtime</span><span className="stat-value">{RUNTIME_LABELS[runtime]}</span></div>
            {result.modelId && <div className="stat-cell"><span className="stat-label">Model</span><span className="stat-value predictive-model-name">{result.modelId}</span></div>}
          </div>
          {Object.keys(result.metrics).length > 0 && (
            <div className="stat-grid stat-regression-fit">
              {Object.entries(result.metrics).slice(0, 6).map(([key, value]) => (
                <div className="stat-cell" key={key}><span className="stat-label">{key}</span><span className="stat-value">{cell(value)}</span></div>
              ))}
            </div>
          )}
          {result.rows.length > 0 ? (
            <div className="cluster-table-wrap analysis-service-result">
              <table className="stat-test-table">
                <thead><tr>{responseColumns.map((name) => <th key={name}>{name}</th>)}</tr></thead>
                <tbody>
                  {result.rows.slice(0, 20).map((row, index) => (
                    <tr key={index}>{responseColumns.map((name) => <td key={name}>{cell(row[name])}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="stat-empty-note">The service returned columns but no rows.</div>
          )}
          {result.rows.length > 20 && <div className="stat-fit-note">Showing the first 20 of {result.rows.length.toLocaleString()} returned rows.</div>}
          {result.logs.length > 0 && <pre className="analysis-service-logs">{result.logs.join('\n')}</pre>}
          {result.modelId && (
            <div className="analysis-service-register">
              <label className="stat-prob-field">
                <span>Register service model</span>
                <input
                  value={serviceName}
                  placeholder={`${RUNTIME_LABELS[runtime]} service model`}
                  onChange={(event) => { setServiceName(event.target.value); setServiceRegistered(false); }}
                  aria-label="Service model registry name"
                />
              </label>
              <button type="button" className="link-btn" onClick={registerServiceModel}>
                {serviceRegistered ? 'Registered in model registry' : 'Register model reference'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

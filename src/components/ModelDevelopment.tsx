import { useEffect, useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { numericColumns } from '../lib/stats';
import {
  fitModelDev,
  type ClassMetric,
  type ModelAlgorithm,
  type ModelDevResult,
  type ModelTask,
} from '../lib/modeldev';
import {
  MODEL_REGISTRY_EVENT,
  loadModelRegistry,
  makeLocalModel,
  saveModelRegistry,
  upsertRegistryModel,
} from '../lib/modelRegistry';

type Props = { rows: Row[]; columns: Column[] };

const MAX_FEATURES = 6;
const PREFERRED_REGRESSION = ['OEE %', 'Yield %', 'Sales', 'Profit', 'Revenue', 'Quantity'];
const ALGORITHMS: Record<ModelTask, { id: ModelAlgorithm; label: string }[]> = {
  regression: [
    { id: 'linear', label: 'Linear regression' },
    { id: 'tree', label: 'Decision tree' },
    { id: 'forest', label: 'Random forest' },
  ],
  classification: [
    { id: 'logistic', label: 'Multinomial logistic' },
    { id: 'tree', label: 'Decision tree' },
    { id: 'forest', label: 'Random forest' },
  ],
};

function num(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function pct(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${num(value * 100, 1)}%`;
}

function distinctValues(rows: Row[], column: string): string[] {
  return Array.from(
    new Set(
      rows
        .map((row) => row[column])
        .filter((value) => value !== null && value !== undefined && value !== '')
        .map(String)
    )
  ).sort();
}

function pearson(pairs: [number, number][]): number {
  if (pairs.length < 3) return 0;
  const mx = pairs.reduce((sum, pair) => sum + pair[0], 0) / pairs.length;
  const my = pairs.reduce((sum, pair) => sum + pair[1], 0) / pairs.length;
  let numerator = 0;
  let dx = 0;
  let dy = 0;
  for (const [x, y] of pairs) {
    numerator += (x - mx) * (y - my);
    dx += (x - mx) ** 2;
    dy += (y - my) ** 2;
  }
  return dx > 0 && dy > 0 ? numerator / Math.sqrt(dx * dy) : 0;
}

function correlation(rows: Row[], feature: string, target: string, classes: string[]): number {
  const pairs: [number, number][] = [];
  for (const row of rows) {
    const x = Number(row[feature]);
    if (!Number.isFinite(x)) continue;
    if (!classes.length) {
      const y = Number(row[target]);
      if (Number.isFinite(y)) pairs.push([x, y]);
    } else {
      const code = classes.indexOf(String(row[target]));
      if (code >= 0) pairs.push([x, code]);
    }
  }
  return pearson(pairs);
}

function Confusion({ result }: { result: ModelDevResult }) {
  return (
    <div className="cluster-table-wrap modeldev-matrix">
      <table className="stat-test-table">
        <thead>
          <tr>
            <th>Actual ↓ / predicted →</th>
            {result.classes.map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.confusionMatrix.map((row, actual) => (
            <tr key={result.classes[actual]}>
              <th>{result.classes[actual]}</th>
              {row.map((count, predicted) => (
                <td
                  key={result.classes[predicted]}
                  className={actual === predicted ? 'modeldev-diagonal' : undefined}
                  title={`${result.classes[actual]} predicted as ${result.classes[predicted]}: ${count}`}
                >
                  {count}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClassTable({ entries }: { entries: ClassMetric[] }) {
  if (!entries.length) return null;
  return (
    <table className="stat-test-table modeldev-classes">
      <thead>
        <tr><th>Class</th><th>Support</th><th>Precision</th><th>Recall</th><th>F1</th></tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.label}>
            <th>{entry.label}</th>
            <td>{entry.support}</td>
            <td>{pct(entry.precision)}</td>
            <td>{pct(entry.recall)}</td>
            <td>{num(entry.f1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Importance({ result }: { result: ModelDevResult }) {
  const entries = result.importance.filter((entry) => entry.value > 0).slice(0, 8);
  if (!entries.length) return <div className="stat-empty-note">This model did not rank a feature above zero.</div>;
  const max = Math.max(...entries.map((entry) => entry.value)) || 1;
  return (
    <div className="modeldev-importance">
      {entries.map((entry) => (
        <div className="modeldev-importance-row" key={entry.feature}>
          <span>{entry.feature}</span>
          <i style={{ width: `${(entry.value / max) * 100}%` }} />
          <em>{num(entry.value * 100, 1)}%</em>
        </div>
      ))}
    </div>
  );
}

export default function ModelDevelopment({ rows, columns }: Props) {
  const numeric = useMemo(
    () => numericColumns(columns).filter((name) => !/^(id|.* id)$/i.test(name)),
    [columns]
  );
  const dateColumns = useMemo(
    () => columns.filter((column) => column.type === 'date').map((column) => column.name),
    [columns]
  );
  const categorical = useMemo(() => {
    const found: string[] = [];
    for (const column of columns) {
      if (column.type === 'date') continue;
      if (numeric.includes(column.name) && !/failure|defect|flag/i.test(column.name)) continue;
      const values = distinctValues(rows, column.name);
      if (values.length >= 2 && values.length <= 8) found.push(column.name);
    }
    return found;
  }, [columns, numeric, rows]);
  const targetOptions = useMemo(
    () => (task: ModelTask) =>
      task === 'regression'
        ? numeric
        : Array.from(
            new Set([
              ...categorical,
              ...numeric.filter((name) => /failure|defect|flag/i.test(name) && distinctValues(rows, name).length <= 8),
            ])
          ),
    [categorical, numeric, rows]
  );
  const [task, setTask] = useState<ModelTask>('regression');
  const [target, setTarget] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [algorithm, setAlgorithm] = useState<ModelAlgorithm>('linear');
  const [folds, setFolds] = useState(5);
  const [testFraction, setTestFraction] = useState(0.25);
  const [useCalendar, setUseCalendar] = useState(false);
  const [dateColumn, setDateColumn] = useState('');
  const [copied, setCopied] = useState(false);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [scenarioDate, setScenarioDate] = useState('');
  const [scored, setScored] = useState<{ label: string; probabilities: number[] | null } | null>(null);
  const [scoreError, setScoreError] = useState('');
  const [modelName, setModelName] = useState('');
  const [registered, setRegistered] = useState(false);

  const options = targetOptions(task);
  const activeTarget = options.includes(target)
    ? target
    : task === 'regression'
      ? PREFERRED_REGRESSION.find((name) => options.includes(name)) ?? options[0] ?? ''
      : options.find((name) => categorical.includes(name)) ?? options[0] ?? '';
  const classes = useMemo(
    () => (task === 'classification' && activeTarget ? distinctValues(rows, activeTarget) : []),
    [rows, task, activeTarget]
  );
  const candidates = useMemo(
    () => numeric.filter((name) => name !== activeTarget),
    [numeric, activeTarget]
  );
  const ranking = useMemo(() => {
    if (!activeTarget) return [];
    return candidates
      .map((feature) => ({
        feature,
        correlation:
          task === 'regression'
            ? correlation(rows, feature, activeTarget, [])
            : correlation(rows, feature, activeTarget, classes),
      }))
      .sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));
  }, [rows, candidates, task, activeTarget, classes]);
  const defaultFeatures = useMemo(() => ranking.slice(0, 4).map((entry) => entry.feature), [ranking]);
  const features = (picked ?? defaultFeatures).filter((name) => candidates.includes(name)).slice(0, MAX_FEATURES);
  const featureKey = features.join('|');
  const applicable = ALGORITHMS[task];
  const activeAlgorithm = applicable.some((entry) => entry.id === algorithm) ? algorithm : applicable[0].id;
  const activeDate = dateColumns.includes(dateColumn) ? dateColumn : dateColumns[0] ?? '';
  const calendarOn = useCalendar && Boolean(activeDate);

  const result = useMemo(() => {
    if (!activeTarget || !features.length) {
      return { run: null as ModelDevResult | null, error: 'Choose an outcome and at least one feature.' };
    }
    try {
      return {
        run: fitModelDev(rows, {
          task,
          target: activeTarget,
          features,
          algorithm: activeAlgorithm,
          folds,
          testFraction,
          seed: 42,
          useCalendar: calendarOn,
          dateColumn: activeDate || undefined,
        }),
        error: null as string | null,
      };
    } catch (error) {
      return {
        run: null,
        error: error instanceof Error ? error.message : 'The model could not be developed.',
      };
    }
  }, [rows, activeTarget, featureKey, task, activeAlgorithm, folds, testFraction, calendarOn, activeDate]);

  const run = result.run;
  useEffect(() => { setRegistered(false); }, [activeTarget, featureKey, activeAlgorithm, folds, testFraction, calendarOn]);
  const featureMeans = useMemo(() => {
    const means: Record<string, number> = {};
    for (const feature of features) {
      const values = rows.map((row) => Number(row[feature])).filter(Number.isFinite);
      means[feature] = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    }
    return means;
  }, [rows, featureKey]);
  const latestDate = useMemo(() => {
    if (!calendarOn) return '';
    const values = rows.map((row) => String(row[activeDate] ?? '').slice(0, 10)).filter((value) => value.length === 10).sort();
    return values[values.length - 1] ?? '';
  }, [rows, activeDate, calendarOn]);
  const scoreScenario = () => {
    if (!run) return;
    try {
      const payload = Object.fromEntries(
        features.map((name) => [name, inputs[name]?.trim() ? Number(inputs[name]) : featureMeans[name] ?? 0])
      );
      const next = run.score(payload, scenarioDate || latestDate);
      setScored({ label: next.label, probabilities: next.probabilities });
      setScoreError('');
    } catch (error) {
      setScored(null);
      setScoreError(error instanceof Error ? error.message : 'The scenario could not be scored.');
    }
  };
  const toggle = (name: string) => {
    const next = features.includes(name)
      ? features.filter((entry) => entry !== name)
      : features.length < MAX_FEATURES
        ? [...features, name]
        : features;
    setPicked(next);
  };
  const changeTask = (next: ModelTask) => {
    setTask(next);
    setTarget('');
    setPicked(null);
    setAlgorithm(next === 'regression' ? 'linear' : 'logistic');
    setUseCalendar(false);
    setCopied(false);
  };
  const copyRecipe = async () => {
    if (!run) return;
    const text = JSON.stringify(run.recipe, null, 2);
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const registerModel = () => {
    if (!run) return;
    try {
      const name = modelName.trim() || `${activeTarget || 'Model'} · ${run.algorithm}`;
      const entry = makeLocalModel(name, run.recipe, run.metrics);
      const next = upsertRegistryModel(loadModelRegistry(), entry);
      if (!saveModelRegistry(next)) throw new Error('The model registry could not be saved in this browser.');
      window.dispatchEvent(new CustomEvent(MODEL_REGISTRY_EVENT));
      setModelName(name);
      setRegistered(true);
      setScoreError('');
    } catch (error) {
      setRegistered(false);
      setScoreError(error instanceof Error ? error.message : 'The model could not be registered.');
    }
  };
  const loadRecipe = async (file: File | undefined) => {
    if (!file) return;
    try {
      const recipe = JSON.parse(await file.text()) as Partial<ModelDevResult['recipe']>;
      if (recipe.format !== 'asteron-model' || !recipe.target || !Array.isArray(recipe.features)) {
        throw new Error('This is not an Asteron model recipe.');
      }
      setTask(recipe.task === 'classification' ? 'classification' : 'regression');
      setTarget(String(recipe.target));
      setPicked(recipe.features.map(String));
      setAlgorithm((recipe.algorithm as ModelAlgorithm) ?? 'linear');
      setFolds(Number(recipe.folds) || 5);
      setTestFraction(Number(recipe.testFraction) || 0.25);
      setUseCalendar(Boolean(recipe.calendarFeatures?.length));
      setDateColumn(recipe.dateColumn ?? '');
      setCopied(false);
      setScored(null);
      setScoreError('');
    } catch (error) {
      setScoreError(error instanceof Error ? error.message : 'The recipe could not be loaded.');
    }
  };

  if (!numeric.length) {
    return (
      <section className="stat-modeldev" aria-label="Model development and evaluation">
        <div className="stat-heading">Model development</div>
        <div className="stat-empty-note">Model development needs at least one numeric feature.</div>
      </section>
    );
  }

  return (
    <section className="stat-modeldev" aria-label="Model development and evaluation">
      <div className="stat-heading">Model development &amp; evaluation</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Task</span>
          <select value={task} onChange={(event) => changeTask(event.target.value as ModelTask)} aria-label="Model development task">
            <option value="regression">Regression</option>
            <option value="classification">Classification</option>
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Outcome (y)</span>
          <select
            value={activeTarget}
            onChange={(event) => { setTarget(event.target.value); setPicked(null); setCopied(false); }}
            aria-label="Model development outcome"
          >
            {options.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Algorithm</span>
          <select value={activeAlgorithm} onChange={(event) => setAlgorithm(event.target.value as ModelAlgorithm)} aria-label="Model development algorithm">
            {applicable.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Cross-validation</span>
          <select value={folds} onChange={(event) => setFolds(Number(event.target.value))} aria-label="Model development folds">
            <option value={3}>3 folds</option>
            <option value={5}>5 folds</option>
            <option value={10}>10 folds</option>
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Holdout</span>
          <select value={testFraction} onChange={(event) => setTestFraction(Number(event.target.value))} aria-label="Model development holdout">
            <option value={0.2}>20%</option>
            <option value={0.25}>25%</option>
            <option value={0.3}>30%</option>
          </select>
        </label>
        {dateColumns.length > 0 && (
          <>
            <label className="stat-prob-field modeldev-calendar-toggle">
              <span>Calendar features</span>
              <input
                type="checkbox"
                checked={useCalendar}
                onChange={(event) => setUseCalendar(event.target.checked)}
                aria-label="Add calendar features"
              />
            </label>
            {useCalendar && (
              <label className="stat-prob-field">
                <span>Date column</span>
                <select value={activeDate} onChange={(event) => setDateColumn(event.target.value)} aria-label="Model development date column">
                  {dateColumns.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            )}
          </>
        )}
      </div>

      <div className="cluster-features predictive-features" role="group" aria-label="Model development features">
        <span className="stat-test-checks-label">Features · ranked by association · up to {MAX_FEATURES}</span>
        {ranking.map((entry) => (
          <label className="stat-test-check-item" key={entry.feature}>
            <input
              type="checkbox"
              checked={features.includes(entry.feature)}
              onChange={() => toggle(entry.feature)}
              aria-label={`Use ${entry.feature} as a model feature`}
            />
            {entry.feature}
            <em>{entry.correlation.toFixed(2)}</em>
          </label>
        ))}
      </div>

      <div className="stat-fit-note">
        {task === 'regression' ? <>Numeric regression</> : <>Categorical classification · {classes.length} classes</>}
        {' · '}{activeTarget || 'no outcome'} · {features.length} features
        {calendarOn ? <> · calendar parts from <strong>{activeDate}</strong></> : null}
        {' · '}seed 42
      </div>

      {result.error && <div className="stat-empty-note stat-test-error">{result.error}</div>}

      {run && (
        <>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Rows used</span><span className="stat-value">{run.rowsUsed.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Train</span><span className="stat-value">{run.trainN.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Test</span><span className="stat-value">{run.testN.toLocaleString()}</span></div>
            <div className="stat-cell">
              <span className="stat-label">CV {run.cvMetric}</span>
              <span className="stat-value">
                {run.cvMetric === 'accuracy' ? pct(run.cvMean) : num(run.cvMean)}
                {run.cvSd === null ? '' : ` ± ${run.cvMetric === 'accuracy' ? num(run.cvSd * 100, 1) + ' pts' : num(run.cvSd)}`}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">Holdout {run.cvMetric}</span>
              <span className="stat-value">
                {run.cvMetric === 'accuracy' ? pct(run.metrics.accuracy) : num(run.metrics.rmse)}
              </span>
            </div>
            <div className="stat-cell"><span className="stat-label">Features</span><span className="stat-value">{run.modelFeatures.length}</span></div>
          </div>

          <div className="stat-heading">Evaluation</div>
          {task === 'regression' ? (
            <div className="stat-grid stat-regression-fit">
              <div className="stat-cell"><span className="stat-label">RMSE</span><span className="stat-value">{num(run.metrics.rmse)}</span></div>
              <div className="stat-cell"><span className="stat-label">MAE</span><span className="stat-value">{num(run.metrics.mae)}</span></div>
              <div className="stat-cell"><span className="stat-label">R²</span><span className="stat-value">{num(run.metrics.r2)}</span></div>
              <div className="stat-cell"><span className="stat-label">Holdout rows</span><span className="stat-value">{run.metrics.n}</span></div>
            </div>
          ) : (
            <>
              <div className="stat-grid stat-regression-fit">
                <div className="stat-cell"><span className="stat-label">Accuracy</span><span className="stat-value">{pct(run.metrics.accuracy)}</span></div>
                <div className="stat-cell"><span className="stat-label">Macro F1</span><span className="stat-value">{num(run.metrics.macroF1)}</span></div>
                <div className="stat-cell"><span className="stat-label">Log loss</span><span className="stat-value">{num(run.metrics.logLoss)}</span></div>
                <div className="stat-cell"><span className="stat-label">Classes</span><span className="stat-value">{run.classes.length}</span></div>
              </div>
              <div className="stat-heading">Confusion matrix · holdout</div>
              <Confusion result={run} />
              <ClassTable entries={run.perClass} />
            </>
          )}

          <div className="stat-heading">Cross-validation folds</div>
          <table className="stat-test-table modeldev-folds">
            <thead><tr><th>Fold</th><th>Train</th><th>Test</th><th>{run.cvMetric === 'accuracy' ? 'Accuracy' : 'RMSE'}</th></tr></thead>
            <tbody>
              {run.folds.map((fold) => (
                <tr key={fold.fold}>
                  <th>{fold.fold}</th>
                  <td>{fold.trainN}</td>
                  <td>{fold.testN}</td>
                  <td>{run.cvMetric === 'accuracy' ? pct(fold.metrics.accuracy) : num(fold.metrics.rmse)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="stat-heading">Feature importance</div>
          <Importance result={run} />

          <details className="modeldev-scenario">
            <summary>Score a future row</summary>
            <div className="stat-fit-note">
              Blank fields use the current feature mean. Calendar parts are generated from the scenario date; no rows leave Asteron.
            </div>
            <div className="modeldev-scenario-grid">
              {features.map((name) => (
                <label className="stat-prob-field" key={name}>
                  <span>{name}</span>
                  <input
                    type="number"
                    step="any"
                    value={inputs[name] ?? ''}
                    placeholder={num(featureMeans[name], 4)}
                    onChange={(event) => setInputs((current) => ({ ...current, [name]: event.target.value }))}
                    aria-label={`Scenario ${name}`}
                  />
                </label>
              ))}
              {calendarOn && (
                <label className="stat-prob-field">
                  <span>Scenario date</span>
                  <input
                    type="date"
                    value={scenarioDate || latestDate}
                    onChange={(event) => setScenarioDate(event.target.value)}
                    aria-label="Scenario date"
                  />
                </label>
              )}
            </div>
            <button type="button" className="link-btn" onClick={scoreScenario}>Score scenario</button>
            {scoreError && <div className="stat-empty-note stat-test-error">{scoreError}</div>}
            {scored && (
              <div className="modeldev-score">
                <strong>{scored.label}</strong>
                {scored.probabilities && (
                  <span>
                    {scored.probabilities
                      .map((probability, index) => `${run.classes[index] ?? index} ${pct(probability)}`)
                      .join(' · ')}
                  </span>
                )}
              </div>
            )}
          </details>

          <details className="modeldev-recipe">
            <summary>Model recipe · reusable scoring configuration</summary>
            <div className="stat-fit-note">
              The recipe records the task, outcome, features, calendar parts, classes, algorithm and seed. Send it to an
              approved scoring service; Asteron never uploads rows automatically.
            </div>
            <pre>{JSON.stringify(run.recipe, null, 2)}</pre>
            <button type="button" className="link-btn" onClick={copyRecipe}>
              {copied ? 'Recipe copied' : 'Copy recipe JSON'}
            </button>
            <label className="link-btn modeldev-load-recipe">
              Load recipe
              <input
                type="file"
                accept="application/json,.json"
                onChange={(event) => { void loadRecipe(event.target.files?.[0]); event.target.value = ''; }}
              />
            </label>
            <div className="modeldev-register">
              <label className="stat-prob-field">
                <span>Model name</span>
                <input
                  value={modelName}
                  placeholder={`${activeTarget || 'Model'} · ${run.algorithm}`}
                  onChange={(event) => { setModelName(event.target.value); setRegistered(false); }}
                  aria-label="Registry model name"
                />
              </label>
              <button type="button" className="link-btn" onClick={registerModel}>
                {registered ? 'Registered in model registry' : 'Register in model registry'}
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

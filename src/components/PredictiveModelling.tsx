import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { median, numericColumns, numericValues } from '../lib/stats';
import {
  fitSupervised,
  rankFeatures,
  type SupervisedAlgorithm,
  type SupervisedTask,
} from '../lib/supervised';
import {
  availablePresets,
  calibrationBins,
  errorsByGroup,
  predictionErrors,
  predictionWindow,
  presetTarget,
  summarizePredictionErrors,
  worstPredictionErrors,
  type PredictionError,
} from '../lib/predictive';

type Props = { rows: Row[]; columns: Column[] };
type SplitMode = 'chronological' | 'random';

const MAX_FEATURES = 6;
const PREFERRED_TARGETS = ['Sales', 'Profit', 'Quantity', 'OEE %', 'Yield %', 'Portfolio Value', 'Revenue'];
const ALGORITHMS: { id: SupervisedAlgorithm; label: string }[] = [
  { id: 'linear', label: 'Linear regression' },
  { id: 'logistic', label: 'Logistic regression' },
  { id: 'tree', label: 'Decision tree' },
  { id: 'forest', label: 'Random forest' },
  { id: 'boosting', label: 'Gradient boosting' },
  { id: 'svm', label: 'Support vector machine' },
  { id: 'mlp', label: 'Neural network' },
];

function num(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function pct(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${num(value * 100, 1)}%`;
}

function preferredTarget(numeric: string[]): string {
  return PREFERRED_TARGETS.find((name) => numeric.includes(name)) ?? numeric[0] ?? '';
}

function actualLabel(value: number, task: SupervisedTask): string {
  return task === 'classification' ? (value === 1 ? 'High' : 'Low') : num(value, 3);
}

function PredictionScatter({ errors }: { errors: PredictionError[] }) {
  const points = errors.slice(0, 200);
  const values = points.flatMap((point) => [point.actual, point.score]).filter(Number.isFinite);
  const low = values.length ? Math.min(0, ...values) : 0;
  const high = values.length ? Math.max(1, ...values) : 1;
  const pad = (high - low) * 0.08 || 1;
  const min = low - pad;
  const max = high + pad;
  const x = (value: number) => 26 + ((value - min) / (max - min)) * 274;
  const y = (value: number) => 132 - ((value - min) / (max - min)) * 104;
  return (
    <figure className="predictive-figure">
      <figcaption>Actual vs predicted · {points.length}{points.length < errors.length ? ` of ${errors.length}` : ''} scored rows</figcaption>
      <svg viewBox="0 0 320 160" role="img" aria-label="Actual versus predicted scatter plot">
        <line className="predictive-axis" x1={x(min)} y1={y(min)} x2={x(max)} y2={y(max)} />
        <line className="predictive-axis" x1="26" y1="132" x2="300" y2="132" />
        <line className="predictive-axis" x1="26" y1="28" x2="26" y2="132" />
        {points.map((point) => (
          <circle key={point.rowId} cx={x(point.actual)} cy={y(point.score)} r="2.2" />
        ))}
        <text x="300" y="148" textAnchor="end">Actual</text>
        <text x="2" y="28">Predicted</text>
      </svg>
    </figure>
  );
}

function ResidualPlot({ errors }: { errors: PredictionError[] }) {
  const points = errors.slice(0, 200);
  const predicted = points.map((point) => point.score).filter(Number.isFinite);
  const low = predicted.length ? Math.min(...predicted) : 0;
  const high = predicted.length ? Math.max(...predicted) : 1;
  const pad = (high - low) * 0.08 || 1;
  const min = low - pad;
  const max = high + pad;
  const maxError = Math.max(1e-9, ...points.map((point) => Math.abs(point.error)));
  const x = (value: number) => 26 + ((value - min) / (max - min)) * 274;
  const y = (value: number) => 82 - (value / maxError) * 52;
  return (
    <figure className="predictive-figure">
      <figcaption>Residuals vs predicted · zero line</figcaption>
      <svg viewBox="0 0 320 160" role="img" aria-label="Residual scatter plot">
        <line className="predictive-axis" x1="26" y1={y(0)} x2="300" y2={y(0)} />
        <line className="predictive-axis" x1="26" y1="28" x2="26" y2="136" />
        {points.map((point) => (
          <circle key={point.rowId} cx={x(point.score)} cy={y(point.error)} r="2.2" />
        ))}
        <text x="300" y="148" textAnchor="end">Predicted</text>
        <text x="2" y="28">Residual</text>
      </svg>
    </figure>
  );
}

function FutureTimeline({ errors }: { errors: PredictionError[] }) {
  const points = errors.filter((point) => point.date);
  if (points.length < 2) return null;
  const values = points.flatMap((point) => [point.actual, point.score]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = (high - low) * 0.08 || 1;
  const min = low - pad;
  const max = high + pad;
  const x = (index: number) => 26 + (index / (points.length - 1)) * 274;
  const y = (value: number) => 124 - ((value - min) / (max - min)) * 92;
  const actual = points.map((point, index) => `${x(index)},${y(point.actual)}`).join(' ');
  const predicted = points.map((point, index) => `${x(index)},${y(point.score)}`).join(' ');
  return (
    <figure className="predictive-figure">
      <figcaption>
        Future holdout · {points[0].date} → {points[points.length - 1].date}
      </figcaption>
      <svg viewBox="0 0 320 156" role="img" aria-label="Actual and predicted outcomes over the future holdout">
        <line className="predictive-axis" x1="26" y1="124" x2="300" y2="124" />
        <polyline className="predictive-actual-line" points={actual} />
        <polyline className="predictive-predicted-line" points={predicted} />
        <text x="300" y="148" textAnchor="end">Future rows</text>
        <text x="26" y="18" className="predictive-legend-actual">Actual</text>
        <text x="88" y="18" className="predictive-legend-predicted">Predicted</text>
      </svg>
    </figure>
  );
}

export default function PredictiveModelling({ rows, columns }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const targets = useMemo(() => numeric.filter((name) => !/^(id|.* id)$/i.test(name)), [numeric]);
  const dateColumns = useMemo(() => columns.filter((column) => column.type === 'date').map((column) => column.name), [columns]);
  const presets = useMemo(() => availablePresets(targets), [targets]);
  const [profile, setProfile] = useState(() => presets.find((preset) => preset.id === 'demand')?.id ?? presets[0]?.id ?? 'custom');
  const [task, setTask] = useState<SupervisedTask>('regression');
  const [target, setTarget] = useState('');
  const [threshold, setThreshold] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [algorithm, setAlgorithm] = useState<SupervisedAlgorithm>('forest');
  const [splitMode, setSplitMode] = useState<SplitMode>('chronological');
  const [dateColumn, setDateColumn] = useState('');
  const [testFraction, setTestFraction] = useState(0.25);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [groupBy, setGroupBy] = useState('');

  const activePreset = presets.find((preset) => preset.id === profile) ?? presets[presets.length - 1];
  const activeTarget = targets.includes(target)
    ? target
    : presetTarget(activePreset, targets) ?? (targets.includes(preferredTarget(targets)) ? preferredTarget(targets) : targets[0] ?? '');
  const targetValues = useMemo(() => (activeTarget ? numericValues(rows, activeTarget) : []), [rows, activeTarget]);
  const defaultThreshold = useMemo(() => {
    if (!targetValues.length) return 0;
    const binary = targetValues.every((value) => value === 0 || value === 1);
    return binary ? 0.5 : median(targetValues);
  }, [targetValues]);
  const parsedThreshold = threshold.trim() !== '' && Number.isFinite(Number(threshold)) ? Number(threshold) : null;
  const activeThreshold = parsedThreshold ?? defaultThreshold;
  const candidates = useMemo(() => numeric.filter((name) => name !== activeTarget), [numeric, activeTarget]);
  const ranking = useMemo(
    () => (activeTarget ? rankFeatures(rows, activeTarget, candidates, task, activeThreshold) : []),
    [rows, activeTarget, candidates, task, activeThreshold]
  );
  const defaultFeatures = useMemo(() => ranking.slice(0, 5).map((entry) => entry.feature), [ranking]);
  const features = (picked ?? defaultFeatures).filter((name) => candidates.includes(name)).slice(0, MAX_FEATURES);
  const featureKey = features.join('|');
  const applicableAlgorithms = ALGORITHMS.filter((entry) =>
    task === 'regression' ? entry.id !== 'logistic' : entry.id !== 'linear'
  );
  const activeAlgorithm = applicableAlgorithms.some((entry) => entry.id === algorithm) ? algorithm : 'forest';
  const activeDate = dateColumns.includes(dateColumn) ? dateColumn : dateColumns[0] ?? '';
  const effectiveSplit: SplitMode = splitMode === 'chronological' && activeDate ? 'chronological' : 'random';
  const groupColumns = useMemo(() => {
    return columns
      .filter((column) => column.type === 'string')
      .map((column) => column.name)
      .filter((name) => {
        const seen = new Set<string>();
        for (const row of rows) {
          const value = row[name];
          if (value === null || value === undefined || value === '') continue;
          seen.add(String(value));
          if (seen.size > 24) return false;
        }
        return seen.size > 1;
      });
  }, [columns, rows]);
  const activeGroup = groupColumns.includes(groupBy)
    ? groupBy
    : ['Region', 'Machine', 'Segment', 'Shift', 'Branch', 'Category', 'Store Type'].find((name) => groupColumns.includes(name)) ?? groupColumns[0] ?? '';

  const fitted = useMemo(() => {
    if (!activeTarget || features.length < 1) {
      return { run: null, error: 'Choose a future outcome and at least one feature.' };
    }
    try {
      return {
        run: fitSupervised(rows, {
          task,
          target: activeTarget,
          features,
          threshold: task === 'classification' ? activeThreshold : null,
          algorithm: activeAlgorithm,
          algorithms: [activeAlgorithm],
          splitMode: effectiveSplit,
          dateColumn: activeDate || undefined,
          testFraction,
          seed: 42,
          trees: 32,
          rounds: 30,
          epochs: 160,
          hidden: 8,
        }),
        error: null as string | null,
      };
    } catch (error) {
      return { run: null, error: error instanceof Error ? error.message : 'The predictive model could not be fitted.' };
    }
  }, [rows, activeTarget, featureKey, task, activeThreshold, activeAlgorithm, effectiveSplit, activeDate, testFraction]);

  const run = fitted.run;
  const model = run?.selected ?? null;
  const means = run?.means ?? [];
  const errors = model ? predictionErrors(model.predictions, task) : [];
  const summary = summarizePredictionErrors(model?.predictions ?? [], task);
  const worst = worstPredictionErrors(model?.predictions ?? [], task, 8);
  const groupErrors = activeGroup ? errorsByGroup(rows, model?.predictions ?? [], activeGroup, task, 8) : [];
  const calibration = task === 'classification' ? calibrationBins(model?.predictions ?? [], 5) : [];
  const window = predictionWindow(model?.predictions ?? []);
  const positives = task === 'classification'
    ? targetValues.filter((value) => value > activeThreshold).length
    : 0;

  const predictionInputs = model
    ? Object.fromEntries(
        features.map((name, index) => {
          const raw = inputs[name];
          const value = raw !== undefined && raw !== '' ? Number(raw) : means[index] ?? 0;
          return [name, Number.isFinite(value) ? value : means[index] ?? 0];
        })
      )
    : {};
  const prediction = model ? model.predict(predictionInputs) : Number.NaN;
  const datedPredictions = model?.predictions
    .filter((entry) => entry.date)
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date))) ?? [];
  const latestPrediction =
    datedPredictions.length > 0
      ? datedPredictions[datedPredictions.length - 1]
      : model && model.predictions.length > 0
        ? model.predictions[model.predictions.length - 1]
        : undefined;
  const latestRow = latestPrediction ? rows.find((row) => Number(row.__id) === latestPrediction.rowId) : undefined;

  const toggle = (name: string) => {
    const current = features.includes(name)
      ? features.filter((entry) => entry !== name)
      : features.length < MAX_FEATURES
        ? [...features, name]
        : features;
    setPicked(current);
  };
  const setInput = (name: string, value: string) => setInputs((current) => ({ ...current, [name]: value }));
  const applyPreset = (id: string) => {
    const next = presets.find((preset) => preset.id === id) ?? activePreset;
    setProfile(id);
    setTask(next.task);
    setTarget(presetTarget(next, targets) ?? targets[0] ?? '');
    setThreshold('');
    setPicked(null);
    setAlgorithm('forest');
  };
  const changeTask = (next: SupervisedTask) => {
    setTask(next);
    setThreshold('');
    setPicked(null);
    setAlgorithm('forest');
  };
  const useLatestRow = () => {
    if (!latestRow) return;
    setInputs(
      Object.fromEntries(
        features.map((name) => {
          const value = Number(latestRow[name]);
          return [name, Number.isFinite(value) ? String(value) : ''];
        })
      )
    );
  };

  if (targets.length < 1 || numeric.length < 2) {
    return (
      <section className="stat-predictive" aria-label="Predictive modelling">
        <div className="stat-heading">Predictive modelling</div>
        <div className="stat-empty-note">Predictive modelling needs a numeric outcome and at least one numeric feature.</div>
      </section>
    );
  }

  return (
    <section className="stat-predictive" aria-label="Predictive modelling">
      <div className="stat-heading">Predictive modelling</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Use case</span>
          <select value={activePreset.id} onChange={(event) => applyPreset(event.target.value)} aria-label="Predictive use case">
            {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Task</span>
          <select value={task} onChange={(event) => changeTask(event.target.value as SupervisedTask)} aria-label="Predictive task">
            <option value="regression">Regression</option>
            <option value="classification">Classification</option>
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Outcome (y)</span>
          <select value={activeTarget} onChange={(event) => { setTarget(event.target.value); setThreshold(''); setPicked(null); }} aria-label="Predictive outcome">
            {targets.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {task === 'classification' && (
          <label className="stat-prob-field">
            <span>High when &gt;</span>
            <input
              type="number"
              step="any"
              value={threshold}
              placeholder={num(defaultThreshold, 4)}
              onChange={(event) => setThreshold(event.target.value)}
              aria-label="Predictive threshold"
            />
          </label>
        )}
        <label className="stat-prob-field">
          <span>Model</span>
          <select value={activeAlgorithm} onChange={(event) => setAlgorithm(event.target.value as SupervisedAlgorithm)} aria-label="Predictive model">
            {applicableAlgorithms.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Validation</span>
          <select
            value={effectiveSplit}
            onChange={(event) => setSplitMode(event.target.value as SplitMode)}
            aria-label="Predictive validation"
          >
            <option value="chronological">Chronological</option>
            <option value="random">Random holdout</option>
          </select>
        </label>
        {effectiveSplit === 'chronological' && (
          <label className="stat-prob-field">
            <span>Date column</span>
            <select value={activeDate} onChange={(event) => setDateColumn(event.target.value)} aria-label="Predictive date column">
              {dateColumns.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        )}
        <label className="stat-prob-field">
          <span>Test size</span>
          <select value={testFraction} onChange={(event) => setTestFraction(Number(event.target.value))} aria-label="Predictive test fraction">
            <option value={0.2}>20%</option>
            <option value={0.25}>25%</option>
            <option value={0.3}>30%</option>
          </select>
        </label>
      </div>

      <div className="stat-fit-note">
        <strong>{activePreset.label}</strong> · {activePreset.description}
      </div>
      <div className="cluster-features predictive-features" role="group" aria-label="Predictive features">
        <span className="stat-test-checks-label">Features · ranked by |r| · up to {MAX_FEATURES}</span>
        {ranking.map((entry) => (
          <label className="stat-test-check-item" key={entry.feature}>
            <input
              type="checkbox"
              checked={features.includes(entry.feature)}
              onChange={() => toggle(entry.feature)}
              aria-label={`Use ${entry.feature} as a predictive feature`}
            />
            {entry.feature}
            <em>{entry.correlation.toFixed(2)}</em>
          </label>
        ))}
      </div>
      <div className="stat-fit-note">
        Target <strong>{activeTarget}</strong>
        {task === 'classification'
          ? <> · high when &gt; <strong>{num(activeThreshold, 4)}</strong> · {positives.toLocaleString()} positive, {(targetValues.length - positives).toLocaleString()} negative</>
          : <> · numeric regression</>}
        {' · '}seed 42 · {features.length} features
      </div>

      {fitted.error && <div className="stat-empty-note stat-test-error">{fitted.error}</div>}

      {run && model && (
        <>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Rows used</span><span className="stat-value">{run.rowsUsed.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Train</span><span className="stat-value">{run.trainN.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Test</span><span className="stat-value">{run.testN.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Features</span><span className="stat-value">{run.features.length}</span></div>
            <div className="stat-cell"><span className="stat-label">Model</span><span className="stat-value predictive-model-name">{model.label}</span></div>
            <div className="stat-cell"><span className="stat-label">{task === 'regression' ? 'RMSE' : 'F1'}</span><span className="stat-value">{num(task === 'regression' ? model.metrics.rmse : model.metrics.f1, 3)}</span></div>
          </div>
          <div className="supervised-params">
            {Object.entries(model.parameters).map(([key, value]) => `${key} ${value}`).join(' · ')}
          </div>
          {run.splitMode === 'chronological' && window.start && window.end && (
            <div className="stat-fit-note predictive-window">
              Trained on earlier rows · scored future rows {window.start} → {window.end}
            </div>
          )}
          {run.splitMode === 'random' && (
            <div className="stat-fit-note predictive-window">
              Random holdout. Choose a date column and Chronological validation to train on the past and score the future.
            </div>
          )}

          <div className="stat-heading">Actual vs predicted</div>
          {task === 'regression' ? (
            <>
              <PredictionScatter errors={errors} />
              {run.splitMode === 'chronological' && <FutureTimeline errors={errors} />}
            </>
          ) : (
            <>
              <div className="stat-grid stat-regression-fit">
                <div className="stat-cell"><span className="stat-label">Accuracy</span><span className="stat-value">{pct(model.metrics.accuracy)}</span></div>
                <div className="stat-cell"><span className="stat-label">F1</span><span className="stat-value">{num(model.metrics.f1, 3)}</span></div>
                <div className="stat-cell"><span className="stat-label">AUC</span><span className="stat-value">{num(model.metrics.auc, 3)}</span></div>
                <div className="stat-cell"><span className="stat-label">Brier</span><span className="stat-value">{num(summary.brier, 3)}</span></div>
              </div>
              <table className="stat-test-table predictive-calibration">
                <thead><tr><th>Probability bin</th><th>n</th><th>Predicted</th><th>Observed</th></tr></thead>
                <tbody>
                  {calibration.map((bin) => (
                    <tr key={`${bin.low}-${bin.high}`}>
                      <th>{bin.low.toFixed(1)}–{bin.high.toFixed(1)}</th>
                      <td>{bin.n}</td>
                      <td>{pct(bin.predicted)}</td>
                      <td>{pct(bin.observed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="stat-heading">Compare actual and predicted</div>
          <div className="cluster-table-wrap">
            <table className="stat-test-table predictive-predictions">
              <thead>
                <tr><th>Row</th><th>Date</th><th>Actual</th><th>{task === 'classification' ? 'P(high)' : 'Predicted'}</th><th>Error</th></tr>
              </thead>
              <tbody>
                {errors.slice(0, 8).map((entry) => (
                  <tr key={entry.rowId}>
                    <th>#{entry.rowId}</th>
                    <td>{entry.date ?? '—'}</td>
                    <td>{actualLabel(entry.actual, task)}</td>
                    <td>{task === 'classification' ? num(entry.score, 3) : num(entry.predicted, 3)}</td>
                    <td>{task === 'classification' ? num(entry.absError, 3) : num(entry.error, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="stat-heading">Model errors</div>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Bias</span><span className="stat-value">{num(summary.bias, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">MAE</span><span className="stat-value">{num(summary.mae, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">RMSE</span><span className="stat-value">{num(summary.rmse, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">{task === 'regression' ? 'MAPE' : 'Log loss'}</span><span className="stat-value">{task === 'regression' ? (summary.mape === null ? '—' : `${num(summary.mape, 1)}%`) : num(summary.logLoss, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">{task === 'classification' ? 'Prob. error ≤0.10' : 'Within 10%'}</span><span className="stat-value">{summary.within10}/{summary.n}</span></div>
            <div className="stat-cell"><span className="stat-label">{task === 'classification' ? 'Prob. error ≤0.20' : 'Within 20%'}</span><span className="stat-value">{summary.within20}/{summary.n}</span></div>
          </div>
          {task === 'regression' && <ResidualPlot errors={errors} />}

          <div className="stat-heading">Largest misses</div>
          <table className="stat-test-table predictive-errors">
            <thead><tr><th>Row</th><th>Actual</th><th>{task === 'classification' ? 'P(high)' : 'Predicted'}</th><th>Abs. error</th></tr></thead>
            <tbody>
              {worst.map((entry) => (
                <tr key={entry.rowId}>
                  <th>#{entry.rowId}</th>
                  <td>{actualLabel(entry.actual, task)}</td>
                  <td>{num(entry.score, 3)}</td>
                  <td>{num(entry.absError, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {activeGroup && (
            <>
              <div className="stat-heading">Error by segment</div>
              <label className="stat-prob-field predictive-group-select">
                <span>Group rows by</span>
                <select value={activeGroup} onChange={(event) => setGroupBy(event.target.value)} aria-label="Predictive error group">
                  {groupColumns.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <table className="stat-test-table predictive-groups">
                <thead><tr><th>{activeGroup}</th><th>n</th><th>MAE</th><th>Bias</th></tr></thead>
                <tbody>
                  {groupErrors.map((group) => (
                    <tr key={group.group}>
                      <th title={group.group}>{group.group}</th>
                      <td>{group.n}</td>
                      <td>{num(group.mae, 3)}</td>
                      <td>{num(group.bias, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="stat-heading">Score a future row</div>
          <div className="stat-prob-grid supervised-prediction-form">
            {features.map((name, index) => (
              <label className="stat-prob-field" key={name}>
                <span>{name}</span>
                <input
                  type="number"
                  step="any"
                  value={inputs[name] ?? String(Number((means[index] ?? 0).toFixed(4)))}
                  onChange={(event) => setInput(name, event.target.value)}
                  aria-label={`Predictive value for ${name}`}
                />
              </label>
            ))}
          </div>
          <div className="predictive-scenario">
            <button className="link-btn" onClick={useLatestRow} disabled={!latestRow}>Use latest holdout row</button>
            <span>
              {task === 'regression'
                ? <>Predicted <strong>{num(prediction, 4)}</strong></>
                : <>P(high) = <strong>{num(prediction, 4)}</strong> · class <strong>{prediction >= 0.5 ? 'High' : 'Low'}</strong></>}
            </span>
          </div>
        </>
      )}

      <div className="fp-note">
        Complete rows only. Chronological validation sorts by the chosen date and holds out the latest rows; random validation uses seed 42.
        The selected model trains on the training rows, scores the held-out rows and records its parameters, feature importances and errors.
        Error summaries compare the scored output with the actual value (classification uses probability error, Brier and log loss). Choose drivers
        known before the outcome; the date column orders validation and does not enter the model. Use the time-series workspace for trend and
        seasonality forecasts. Everything is computed locally; no rows leave the workspace.
      </div>
    </section>
  );
}

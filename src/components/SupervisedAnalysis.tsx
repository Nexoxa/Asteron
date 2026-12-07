import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { median, numericColumns, numericValues } from '../lib/stats';
import {
  fitSupervised,
  rankFeatures,
  type SupervisedAlgorithm,
  type SupervisedModel,
  type SupervisedTask,
} from '../lib/supervised';

type Props = { rows: Row[]; columns: Column[] };

const MAX_FEATURES = 8;
const PREFERRED_TARGETS = ['Profit', 'OEE %', 'Yield %', 'Sales', 'Portfolio Value', 'Trade Volume'];

const ALGORITHMS: Record<SupervisedTask, { id: SupervisedAlgorithm; label: string }[]> = {
  regression: [
    { id: 'linear', label: 'Linear regression' },
    { id: 'tree', label: 'Decision tree' },
    { id: 'forest', label: 'Random forest' },
    { id: 'boosting', label: 'Gradient boosting' },
    { id: 'svm', label: 'Support vector machine' },
    { id: 'mlp', label: 'Neural network' },
  ],
  classification: [
    { id: 'logistic', label: 'Logistic regression' },
    { id: 'tree', label: 'Decision tree' },
    { id: 'forest', label: 'Random forest' },
    { id: 'boosting', label: 'Gradient boosting' },
    { id: 'svm', label: 'Support vector machine' },
    { id: 'mlp', label: 'Neural network' },
  ],
};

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

function confusionTone(value: number, diagonal: boolean): string | undefined {
  if (!value) return undefined;
  return diagonal ? 'rgba(24, 127, 138, 0.14)' : 'rgba(176, 58, 46, 0.11)';
}

function ModelDetail({
  model,
  task,
  features,
  means,
  inputs,
  setInput,
  prediction,
}: {
  model: SupervisedModel;
  task: SupervisedTask;
  features: string[];
  means: number[];
  inputs: Record<string, string>;
  setInput: (name: string, value: string) => void;
  prediction: number;
}) {
  return (
    <div className="supervised-detail">
      <div className="stat-heading">{model.label}</div>
      <div className="supervised-params">
        {Object.entries(model.parameters).map(([key, value]) => `${key} ${value}`).join(' · ')}
      </div>
      {task === 'regression' ? (
        <div className="stat-grid stat-regression-fit">
          <div className="stat-cell"><span className="stat-label">RMSE</span><span className="stat-value">{num(model.metrics.rmse)}</span></div>
          <div className="stat-cell"><span className="stat-label">MAE</span><span className="stat-value">{num(model.metrics.mae)}</span></div>
          <div className="stat-cell"><span className="stat-label">R²</span><span className="stat-value">{num(model.metrics.r2, 4)}</span></div>
          <div className="stat-cell"><span className="stat-label">MAPE</span><span className="stat-value">{model.metrics.mape === null ? '—' : `${num(model.metrics.mape, 1)}%`}</span></div>
        </div>
      ) : (
        <>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Accuracy</span><span className="stat-value">{pct(model.metrics.accuracy)}</span></div>
            <div className="stat-cell"><span className="stat-label">Precision</span><span className="stat-value">{pct(model.metrics.precision)}</span></div>
            <div className="stat-cell"><span className="stat-label">Recall</span><span className="stat-value">{pct(model.metrics.recall)}</span></div>
            <div className="stat-cell"><span className="stat-label">F1</span><span className="stat-value">{num(model.metrics.f1, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">AUC</span><span className="stat-value">{num(model.metrics.auc, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">Test rows</span><span className="stat-value">{model.metrics.n}</span></div>
          </div>
          <table className="stat-test-table supervised-confusion">
            <thead><tr><th>Confusion</th><th>Pred 1</th><th>Pred 0</th></tr></thead>
            <tbody>
              <tr>
                <th>Actual 1</th>
                <td style={{ background: confusionTone(model.confusion.tp, true) }}>{model.confusion.tp}</td>
                <td style={{ background: confusionTone(model.confusion.fn, false) }}>{model.confusion.fn}</td>
              </tr>
              <tr>
                <th>Actual 0</th>
                <td style={{ background: confusionTone(model.confusion.fp, false) }}>{model.confusion.fp}</td>
                <td style={{ background: confusionTone(model.confusion.tn, true) }}>{model.confusion.tn}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <div className="stat-heading">Feature importance</div>
      <table className="stat-test-table supervised-importance">
        <thead><tr><th>Feature</th><th>Share</th></tr></thead>
        <tbody>
          {model.importance.map((entry) => (
            <tr key={entry.feature}>
              <th title={entry.feature}>{entry.feature}</th>
              <td>{pct(entry.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="stat-heading">Held-out predictions</div>
      <table className="stat-test-table supervised-predictions">
        <thead>
          <tr>
            <th>Row</th><th>Actual</th><th>Predicted</th>{task === 'classification' && <th>Probability</th>}
          </tr>
        </thead>
        <tbody>
          {model.predictions.slice(0, 8).map((entry) => (
            <tr key={entry.rowId}>
              <th>#{entry.rowId}</th>
              <td>{num(entry.actual, 3)}</td>
              <td>{num(entry.predicted, 3)}</td>
              {task === 'classification' && <td>{num(entry.probability, 3)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="stat-heading">Predict a row</div>
      <div className="stat-prob-grid supervised-prediction-form">
        {features.map((name, index) => (
          <label className="stat-prob-field" key={name}>
            <span>{name}</span>
            <input
              type="number"
              step="any"
              value={inputs[name] ?? String(Number((means[index] ?? 0).toFixed(4)))}
              onChange={(event) => setInput(name, event.target.value)}
              aria-label={`Prediction value for ${name}`}
            />
          </label>
        ))}
      </div>
      <div className="stat-fit-note">
        {task === 'regression' ? (
          <>Predicted <strong>{num(prediction, 4)}</strong></>
        ) : (
          <>P(high) = <strong>{num(prediction, 4)}</strong> · class <strong>{prediction >= 0.5 ? '1' : '0'}</strong></>
        )}
      </div>
    </div>
  );
}

export default function SupervisedAnalysis({ rows, columns }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const targets = useMemo(
    () => numeric.filter((name) => !/^(id|.* id)$/i.test(name)),
    [numeric]
  );
  const [task, setTask] = useState<SupervisedTask>('regression');
  const [target, setTarget] = useState('');
  const [threshold, setThreshold] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [algorithm, setAlgorithm] = useState<SupervisedAlgorithm>('linear');
  const [testFraction, setTestFraction] = useState(0.3);
  const [inputs, setInputs] = useState<Record<string, string>>({});

  const activeTarget = targets.includes(target) ? target : preferredTarget(targets);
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
  const features = (picked ?? defaultFeatures)
    .filter((name) => candidates.includes(name))
    .slice(0, MAX_FEATURES);
  const featureKey = features.join('|');
  const algorithms = ALGORITHMS[task];
  const activeAlgorithm = algorithms.some((entry) => entry.id === algorithm) ? algorithm : algorithms[0].id;

  const fitted = useMemo(() => {
    if (!activeTarget || features.length < 1) {
      return { run: null, error: 'Choose an outcome and at least one feature.' };
    }
    try {
      return {
        run: fitSupervised(rows, {
          task,
          target: activeTarget,
          features,
          threshold: task === 'classification' ? activeThreshold : null,
          algorithm: activeAlgorithm,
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
      return { run: null, error: error instanceof Error ? error.message : 'The models could not be fitted.' };
    }
  }, [rows, activeTarget, featureKey, task, activeThreshold, activeAlgorithm, testFraction]);

  const run = fitted.run;
  const model = run?.selected ?? null;
  const means = run?.means ?? [];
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
  const positives = task === 'classification'
    ? targetValues.filter((value) => value > activeThreshold).length
    : 0;
  const toggle = (name: string) => {
    const current = features.includes(name)
      ? features.filter((entry) => entry !== name)
      : features.length < MAX_FEATURES
        ? [...features, name]
        : features;
    setPicked(current);
  };
  const setInput = (name: string, value: string) => setInputs((current) => ({ ...current, [name]: value }));

  if (numeric.length < 2) {
    return (
      <section className="stat-supervised" aria-label="Supervised machine learning">
        <div className="stat-heading">Supervised</div>
        <div className="stat-empty-note">Supervised learning needs a numeric outcome and at least one numeric feature.</div>
      </section>
    );
  }

  return (
    <section className="stat-supervised" aria-label="Supervised machine learning">
      <div className="stat-heading">Supervised</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Task</span>
          <select
            value={task}
            onChange={(event) => setTask(event.target.value as SupervisedTask)}
            aria-label="Supervised learning task"
          >
            <option value="regression">Regression</option>
            <option value="classification">Classification</option>
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Outcome (y)</span>
          <select value={activeTarget} onChange={(event) => setTarget(event.target.value)} aria-label="Supervised outcome">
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
              aria-label="Classification threshold"
            />
          </label>
        )}
        <label className="stat-prob-field">
          <span>Model</span>
          <select
            value={activeAlgorithm}
            onChange={(event) => setAlgorithm(event.target.value as SupervisedAlgorithm)}
            aria-label="Supervised model"
          >
            {algorithms.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Holdout</span>
          <select value={testFraction} onChange={(event) => setTestFraction(Number(event.target.value))} aria-label="Test fraction">
            <option value={0.2}>20% test</option>
            <option value={0.3}>30% test</option>
            <option value={0.4}>40% test</option>
          </select>
        </label>
      </div>

      <div className="cluster-features supervised-features" role="group" aria-label="Supervised features">
        <span className="stat-test-checks-label">Features · ranked by |r| · up to {MAX_FEATURES}</span>
        {ranking.map((entry) => (
          <label className="stat-test-check-item" key={entry.feature}>
            <input
              type="checkbox"
              checked={features.includes(entry.feature)}
              onChange={() => toggle(entry.feature)}
              aria-label={`Use ${entry.feature} as a supervised feature`}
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
            <div className="stat-cell"><span className="stat-label">Best</span><span className="stat-value supervised-best-name">{run.models.find((entry) => entry.algorithm === run.bestAlgorithm)?.label ?? '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">{task === 'regression' ? 'Best RMSE' : 'Best F1'}</span><span className="stat-value">{num(run.bestMetric, 3)}</span></div>
          </div>

          <div className="stat-heading">Model comparison</div>
          <div className="cluster-table-wrap">
            <table className="stat-test-table supervised-compare">
              <thead>
                <tr>
                  <th>Model</th>
                  {task === 'regression' ? (
                    <><th>RMSE</th><th>MAE</th><th>R²</th></>
                  ) : (
                    <><th>Acc</th><th>F1</th><th>AUC</th></>
                  )}
                </tr>
              </thead>
              <tbody>
                {run.models.map((entry) => (
                  <tr key={entry.algorithm} className={entry.algorithm === activeAlgorithm ? 'supervised-selected' : ''}>
                    <th>
                      <button className="link-btn" onClick={() => setAlgorithm(entry.algorithm)}>
                        {entry.label}{entry.algorithm === run.bestAlgorithm ? ' ★' : ''}
                      </button>
                    </th>
                    {task === 'regression' ? (
                      <>
                        <td>{num(entry.metrics.rmse, 3)}</td>
                        <td>{num(entry.metrics.mae, 3)}</td>
                        <td>{num(entry.metrics.r2, 3)}</td>
                      </>
                    ) : (
                      <>
                        <td>{pct(entry.metrics.accuracy)}</td>
                        <td>{num(entry.metrics.f1, 3)}</td>
                        <td>{num(entry.metrics.auc, 3)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="stat-fit-note">
            One seeded split; every model trains on the same {run.trainN.toLocaleString()} rows and scores the same{' '}
            {run.testN.toLocaleString()} held-out rows. {task === 'regression' ? 'Lower RMSE is better.' : 'F1 breaks ties after accuracy.'}
          </div>

          <ModelDetail
            model={model}
            task={task}
            features={features}
            means={means}
            inputs={inputs}
            setInput={setInput}
            prediction={prediction}
          />
        </>
      )}

      <div className="fp-note">
        Complete cases only. Features are standardized for fitting, the split is shuffled with seed 42, and every model is
        scored on the same held-out rows. Linear regression solves the normal equations; logistic regression uses gradient
        descent; trees split on variance or Gini impurity; random forests bootstrap rows and features; gradient boosting fits
        shallow residual trees; the SVM is a linear hinge or epsilon-insensitive model; the neural network is one tanh hidden
        layer trained by gradient descent. Classification thresholds a numeric outcome into high and low classes.
        Predictions, metrics, importances and parameters are all computed locally; no rows leave the workspace.
      </div>
    </section>
  );
}

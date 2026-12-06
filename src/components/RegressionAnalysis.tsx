import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { numericColumns, numericValues } from '../lib/stats';
import {
  fitRegression,
  residualSummary,
  type RegressionKind,
  type RegressionModel,
} from '../lib/regression';

type Props = {
  rows: Row[];
  columns: Column[];
};

const KINDS: { id: RegressionKind; label: string; note: string }[] = [
  { id: 'linear', label: 'Linear', note: 'Least-squares line; add more predictors for multiple regression.' },
  { id: 'polynomial', label: 'Polynomial', note: 'One predictor with powers up to the chosen degree.' },
  { id: 'exponential', label: 'Exponential', note: 'Nonlinear least squares for y = a·e^(b·x); the outcome must be positive.' },
  { id: 'logistic', label: 'Logistic', note: 'Binary 0/1 outcome; coefficients are log-odds from an iteratively reweighted fit.' },
];

function num(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function binaryColumns(rows: Row[], columns: Column[]): string[] {
  return numericColumns(columns).filter((name) => {
    let zero = false;
    let one = false;
    for (const row of rows) {
      const raw = row[name];
      if (raw === null || raw === undefined || raw === '') continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) return false;
      if (value === 0) zero = true;
      else if (value === 1) one = true;
      else return false;
    }
    return zero && one;
  });
}

type Point = { x: number; y: number };

function MiniScatter({
  points,
  line,
  zeroY,
  xLabel,
  yLabel,
  ariaLabel,
}: {
  points: Point[];
  line?: Point[];
  zeroY?: boolean;
  xLabel: string;
  yLabel: string;
  ariaLabel: string;
}) {
  const drawable = points.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const extra = (line ?? []).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const all = [...drawable, ...extra];
  if (!all.length) return <div className="stat-empty-note">No complete rows to plot.</div>;
  const width = 300;
  const height = 142;
  const pad = 20;
  const xs = all.map((point) => point.x);
  const ys = all.map((point) => point.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys, zeroY ? 0 : Infinity);
  const y1 = Math.max(...ys, zeroY ? 0 : -Infinity);
  const px = (value: number) => pad + ((value - x0) / (x1 - x0 || 1)) * (width - pad * 2);
  const py = (value: number) => height - pad - ((value - y0) / (y1 - y0 || 1)) * (height - pad * 2);
  const path = (linePoints: Point[]) =>
    linePoints.map((point, index) => `${index ? 'L' : 'M'}${px(point.x).toFixed(1)},${py(point.y).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="#d5dbe1" />
      <line x1={pad} x2={pad} y1={pad} y2={height - pad} stroke="#d5dbe1" />
      {zeroY && y0 <= 0 && y1 >= 0 && (
        <line x1={pad} x2={width - pad} y1={py(0)} y2={py(0)} stroke="#b9c4cc" strokeDasharray="3 3" />
      )}
      {drawable.map((point, index) => (
        <circle key={index} cx={px(point.x)} cy={py(point.y)} r={2} fill="#2ba3ae" fillOpacity={0.7} />
      ))}
      {line && line.length > 1 && <path d={path(line)} fill="none" stroke="#b03a2e" strokeWidth={1.4} />}
      <text x={width - pad} y={height - 5} fontSize={8.5} fill="#7a838f" textAnchor="end">{xLabel}</text>
      <text x={3} y={pad - 7} fontSize={8.5} fill="#7a838f">{yLabel}</text>
    </svg>
  );
}

function FitChart({ model, rows }: { model: RegressionModel; rows: Row[] }) {
  if (model.predictors.length === 1) {
    const predictor = model.predictors[0];
    const points: Point[] = [];
    for (const row of rows) {
      const x = Number(row[predictor]);
      const y = Number(row[model.outcome]);
      if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
    }
    if (!points.length) return <div className="stat-empty-note">No complete rows to plot.</div>;
    const x0 = Math.min(...points.map((point) => point.x));
    const x1 = Math.max(...points.map((point) => point.x));
    const line: Point[] = Array.from({ length: 40 }, (_, index) => {
      const x = x0 + ((x1 - x0) * index) / 39;
      return { x, y: model.predict({ [predictor]: x }) };
    });
    return (
      <MiniScatter
        points={points}
        line={line}
        xLabel={predictor}
        yLabel={model.outcome}
        ariaLabel={`${model.outcome} against ${predictor} with the fitted regression curve`}
      />
    );
  }
  const points = model.fitted.map((fitted, index) => ({ x: fitted, y: fitted + model.residuals[index] }));
  const low = Math.min(...points.map((point) => point.x), ...points.map((point) => point.y));
  const high = Math.max(...points.map((point) => point.x), ...points.map((point) => point.y));
  return (
    <MiniScatter
      points={points}
      line={[{ x: low, y: low }, { x: high, y: high }]}
      xLabel="Fitted"
      yLabel="Actual"
      ariaLabel="Actual outcome against the fitted values"
    />
  );
}

export default function RegressionAnalysis({ rows, columns }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const binary = useMemo(() => binaryColumns(rows, columns), [rows, columns]);
  const [kind, setKind] = useState<RegressionKind>('linear');
  const [outcome, setOutcome] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [degree, setDegree] = useState(2);
  const [prediction, setPrediction] = useState<Record<string, string>>({});

  const outcomes = kind === 'logistic' ? binary : numeric;
  const activeOutcome = outcomes.includes(outcome) ? outcome : outcomes[0] ?? '';
  const candidates = numeric.filter((name) => name !== activeOutcome);
  const selected = picked.filter((name) => candidates.includes(name));
  const single = kind === 'polynomial' || kind === 'exponential';
  const predictors = single
    ? [selected[0] ?? candidates[0] ?? ''].filter(Boolean)
    : selected.length
      ? selected
      : candidates.slice(0, 1);
  const predictorKey = predictors.join('|');
  const currentKind = KINDS.find((entry) => entry.id === kind);

  const fitted = useMemo<{ model?: RegressionModel; error?: string }>(() => {
    if (!activeOutcome || !predictorKey) {
      return { error: kind === 'logistic' ? 'This dataset has no binary 0/1 outcome column.' : 'Choose an outcome and a predictor.' };
    }
    try {
      return { model: fitRegression(rows, activeOutcome, predictors, { kind, degree }) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The model could not be fitted.' };
    }
  }, [rows, activeOutcome, predictorKey, kind, degree]);

  const model = fitted.model;
  const toggle = (name: string) => {
    if (single) {
      setPicked([name]);
      return;
    }
    setPicked((current) => {
      const explicit = current.filter((entry) => candidates.includes(entry));
      // The first predictor is selected implicitly until the user changes the
      // list, so start from what the panel currently shows.
      const next = explicit.length ? explicit : predictors;
      return next.includes(name) ? next.filter((entry) => entry !== name) : [...next, name];
    });
  };

  const means = useMemo(() => {
    const out: Record<string, number> = {};
    for (const name of numeric) {
      const values = numericValues(rows, name);
      out[name] = values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
    }
    return out;
  }, [rows, numeric]);

  const inputValues = model
    ? Object.fromEntries(
        model.predictors.map((name) => {
          const raw = prediction[name];
          const parsed = raw !== undefined && raw !== '' ? Number(raw) : Number.NaN;
          return [name, Number.isFinite(parsed) ? parsed : means[name] ?? 0];
        })
      )
    : {};
  const predicted = model ? model.predict(inputValues) : Number.NaN;
  const interval = model?.interval ? model.interval(inputValues) : null;
  const residualStats = model ? residualSummary(model.residuals) : null;

  if (numeric.length < 2) {
    return (
      <section className="stat-regression" aria-label="Regression analysis">
        <div className="stat-heading">Regression</div>
        <div className="stat-empty-note">Regression needs at least two numeric columns: an outcome and a predictor.</div>
      </section>
    );
  }

  return (
    <section className="stat-regression" aria-label="Regression analysis">
      <div className="stat-heading">Regression</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Model</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as RegressionKind)} aria-label="Regression model">
            {KINDS.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Outcome (y)</span>
          <select value={activeOutcome} onChange={(event) => setOutcome(event.target.value)} aria-label="Regression outcome">
            {outcomes.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        {kind === 'polynomial' ? (
          <label className="stat-prob-field">
            <span>Degree</span>
            <select value={degree} onChange={(event) => setDegree(Number(event.target.value))} aria-label="Polynomial degree">
              {[2, 3, 4, 5, 6].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
        ) : single ? (
          <label className="stat-prob-field">
            <span>Predictor (x)</span>
            <select value={predictors[0] ?? ''} onChange={(event) => toggle(event.target.value)} aria-label="Regression predictor">
              {candidates.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {!single && (
        <div className="stat-test-checks" role="group" aria-label="Regression predictors">
          <span className="stat-test-checks-label">Predictors</span>
          {candidates.map((name) => (
            <label className="stat-test-check-item" key={name}>
              <input
                type="checkbox"
                checked={predictors.includes(name)}
                onChange={() => toggle(name)}
                aria-label={`Use ${name} as a predictor`}
              />
              {name}
            </label>
          ))}
        </div>
      )}

      {fitted.error && <div className="stat-empty-note stat-test-error">{fitted.error}</div>}

      {model && (
        <>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Rows</span><span className="stat-value">{model.fit.n.toLocaleString()}</span></div>
            <div className="stat-cell">
              <span className="stat-label">{kind === 'logistic' ? 'McFadden R²' : 'R²'}</span>
              <span className="stat-value">{num(kind === 'logistic' ? model.fit.pseudoR2 : model.fit.r2, 4)}</span>
            </div>
            <div className="stat-cell"><span className="stat-label">Adjusted R²</span><span className="stat-value">{num(model.fit.adjustedR2, 4)}</span></div>
            <div className="stat-cell">
              <span className="stat-label">{kind === 'logistic' ? 'RMSE' : 'Residual SE'}</span>
              <span className="stat-value">{num(kind === 'logistic' ? model.fit.rmse : model.fit.residualSE)}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">{kind === 'logistic' ? 'LR χ²' : 'F'}</span>
              <span className="stat-value">{num(model.fit.f, 3)}</span>
            </div>
            <div className="stat-cell"><span className="stat-label">Model p</span><span className="stat-value">{model.fit.fP === null ? '—' : model.fit.fP < 0.0001 ? '<0.0001' : model.fit.fP.toFixed(4)}</span></div>
          </div>

          <table className="stat-test-table stat-regression-coefficients">
            <thead>
              <tr><th>Term</th><th>Estimate</th><th>SE</th><th>{kind === 'logistic' ? 'z' : 't'}</th><th>p</th></tr>
            </thead>
            <tbody>
              {model.coefficients.map((coefficient) => (
                <tr key={coefficient.term}>
                  <th title={coefficient.term}>{coefficient.term}</th>
                  <td>{num(coefficient.estimate)}</td>
                  <td>{num(coefficient.se)}</td>
                  <td>{num(coefficient.statistic)}</td>
                  <td className={coefficient.p < 0.05 ? 'stat-test-sig' : ''}>{coefficient.p < 0.0001 ? '<0.0001' : coefficient.p.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="stat-test-inline">
            <span className="muted">
              df {model.fit.df} · AIC {num(model.fit.aic)} · leverage ≤ {num(model.diagnostics.maxLeverage, 3)} · Cook's D ≤ {num(model.diagnostics.maxCook, 3)}
            </span>
          </div>
          <div className="stat-fit-note">
            {model.diagnostics.highLeverage} high-leverage · {model.diagnostics.influential} influential (D &gt; 1) · {model.diagnostics.residualOutliers} residual outliers (|z| &gt; 2)
            {model.fit.durbinWatson !== null && <> · Durbin-Watson {num(model.fit.durbinWatson, 3)}</>}
          </div>

          {residualStats && (
            <div className="stat-fit-note">
              Residuals: min {num(residualStats.min)} · Q1 {num(residualStats.q1)} · median {num(residualStats.median)} · Q3 {num(residualStats.q3)} · max {num(residualStats.max)}
            </div>
          )}

          <div className="stat-charts stat-regression-charts">
            <figure className="stat-chart">
              <figcaption>{model.predictors.length === 1 ? 'Fit' : 'Actual vs fitted'}</figcaption>
              <FitChart model={model} rows={rows} />
            </figure>
            <figure className="stat-chart">
              <figcaption>Residuals vs fitted</figcaption>
              <MiniScatter
                points={model.fitted.map((value, index) => ({ x: value, y: model.residuals[index] }))}
                zeroY
                xLabel="Fitted"
                yLabel="Residual"
                ariaLabel="Residuals against the fitted values"
              />
            </figure>
          </div>

          <div className="stat-heading">Prediction</div>
          <div className="stat-prob-grid">
            {model.predictors.map((name) => (
              <label className="stat-prob-field" key={name}>
                <span>{name}</span>
                <input
                  type="number"
                  step="any"
                  value={prediction[name] ?? String(Number(means[name]?.toFixed(6) ?? 0))}
                  onChange={(event) => setPrediction((current) => ({ ...current, [name]: event.target.value }))}
                  aria-label={`Prediction value for ${name}`}
                />
              </label>
            ))}
          </div>
          <div className="stat-fit-note">
            {kind === 'logistic' ? (
              <>P({model.outcome} = 1) = <strong>{num(predicted, 4)}</strong> · class {predicted >= 0.5 ? '1' : '0'}</>
            ) : (
              <>Predicted {model.outcome} = <strong>{num(predicted)}</strong>
                {interval && <> · 95% mean {num(interval.meanLow)}–{num(interval.meanHigh)} · 95% prediction {num(interval.low)}–{num(interval.high)}</>}
              </>
            )}
          </div>
        </>
      )}

      <div className="stat-fit-note">{currentKind?.note}</div>
      <div className="fp-note">
        Ordinary least squares solves the normal equations for simple, multiple and polynomial models. Exponential
        regression fits y = a·e^(b·x) with Gauss-Newton from a log-linear start; logistic regression uses iteratively
        reweighted least squares and reports McFadden's pseudo R². Standard errors use the residual variance (coefficient
        covariance for logistic), coefficient p-values are two-sided, and prediction intervals combine the mean-response
        uncertainty with the residual variance. Diagnostics use leverage 2p/n, Cook's distance above 1 and standardized
        residuals beyond ±2; Durbin-Watson is reported for least-squares fits.
      </div>
    </section>
  );
}

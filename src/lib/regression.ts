import type { Row } from './types';
import { mean } from './stats';
import { normalCdf } from './distribution';
import { chiSquareUpperTail, fUpperTail, tCritical, tTwoSidedP } from './tests';

/**
 * Regression models for the Statistics panel.
 *
 * The estimators are pure and work on complete cases: a row contributes only
 * when the outcome and every predictor hold a finite number. Ordinary least
 * squares covers simple, multiple and polynomial models; exponential
 * regression is fitted by Gauss-Newton; logistic regression uses iteratively
 * reweighted least squares. Coefficients, standard errors, t/z statistics,
 * intervals, goodness of fit, leverage, Cook's distance and prediction
 * intervals are returned with the fitted values so the panel and the tests use
 * the same numbers.
 */

export type RegressionKind = 'linear' | 'polynomial' | 'exponential' | 'logistic';

export type Coefficient = {
  term: string;
  estimate: number;
  se: number;
  statistic: number;
  p: number;
  low: number;
  high: number;
};

export type RegressionFit = {
  n: number;
  parameters: number;
  df: number;
  r2: number | null;
  adjustedR2: number | null;
  residualSE: number | null;
  rmse: number;
  mae: number;
  f: number | null;
  fP: number | null;
  aic: number | null;
  durbinWatson: number | null;
  pseudoR2?: number;
};

export type RegressionDiagnostics = {
  maxLeverage: number;
  highLeverage: number;
  maxCook: number;
  influential: number;
  residualOutliers: number;
};

export type PredictionInterval = {
  fit: number;
  low: number;
  high: number;
  meanLow: number;
  meanHigh: number;
  level: number;
};

export type RegressionModel = {
  kind: RegressionKind;
  outcome: string;
  predictors: string[];
  terms: string[];
  coefficients: Coefficient[];
  fitted: number[];
  residuals: number[];
  fit: RegressionFit;
  diagnostics: RegressionDiagnostics;
  /** Model predictions use the original predictor names, not the generated terms. */
  predict: (values: Record<string, number>) => number;
  /** OLS and exponential models report a t prediction interval; logistic models do not. */
  interval?: (values: Record<string, number>, level?: number) => PredictionInterval | null;
};

export type RegressionOptions = {
  /** Polynomial degree, 2 to 6. */
  degree?: number;
};

export type RegressionRequest = RegressionOptions & { kind?: RegressionKind };

// ---------- linear algebra ----------

function transpose(matrix: number[][]): number[][] {
  return matrix[0].map((_, column) => matrix.map((row) => row[column]));
}

function multiply(a: number[][], b: number[][]): number[][] {
  return a.map((row) => b[0].map((_, column) => row.reduce((total, value, index) => total + value * b[index][column], 0)));
}

function multiplyVector(a: number[][], vector: number[]): number[] {
  return a.map((row) => row.reduce((total, value, index) => total + value * vector[index], 0));
}

/** Gaussian elimination with partial pivoting; null when the system is singular. */
function solve(matrix: number[][], vector: number[]): number[] | null {
  const size = matrix.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);
  const scale = Math.max(1, ...matrix.flat().map((value) => Math.abs(value)));
  const tolerance = 1e-12 * scale;
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    }
    if (Math.abs(a[pivot][column]) < tolerance) return null;
    [a[column], a[pivot]] = [a[pivot], a[column]];
    for (let row = column + 1; row < size; row++) {
      const factor = a[row][column] / a[column][column];
      for (let index = column; index <= size; index++) a[row][index] -= factor * a[column][index];
    }
  }
  const out = new Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row--) {
    let total = a[row][size];
    for (let column = row + 1; column < size; column++) total -= a[row][column] * out[column];
    out[row] = total / a[row][row];
  }
  return out.every((value) => Number.isFinite(value)) ? out : null;
}

/** Gauss-Jordan inverse; null when the matrix is singular. */
function inverse(matrix: number[][]): number[][] | null {
  const size = matrix.length;
  const a = matrix.map((row, rowIndex) => [...row, ...Array.from({ length: size }, (_, column) => (rowIndex === column ? 1 : 0))]);
  const scale = Math.max(1, ...matrix.flat().map((value) => Math.abs(value)));
  const tolerance = 1e-12 * scale;
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    }
    if (Math.abs(a[pivot][column]) < tolerance) return null;
    [a[column], a[pivot]] = [a[pivot], a[column]];
    const divisor = a[column][column];
    for (let index = 0; index < size * 2; index++) a[column][index] /= divisor;
    for (let row = 0; row < size; row++) {
      if (row === column) continue;
      const factor = a[row][column];
      if (factor === 0) continue;
      for (let index = 0; index < size * 2; index++) a[row][index] -= factor * a[column][index];
    }
  }
  return a.map((row) => row.slice(size));
}

// ---------- shared helpers ----------

type CompleteCase = { x: number[][]; y: number[] };

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Complete cases with an intercept column first. */
function completeCases(rows: Row[], outcome: string, predictors: string[], binaryOutcome = false): CompleteCase {
  const x: number[][] = [];
  const y: number[] = [];
  for (const row of rows) {
    const response = numeric(row[outcome]);
    if (response === null || (binaryOutcome && response !== 0 && response !== 1)) continue;
    const values = predictors.map((name) => numeric(row[name]));
    if (values.some((value) => value === null)) continue;
    x.push([1, ...(values as number[])]);
    y.push(response);
  }
  return { x, y };
}

function dot(a: number[], b: number[]): number {
  return a.reduce((total, value, index) => total + value * b[index], 0);
}

function squaredSum(values: number[], center: number): number {
  return values.reduce((total, value) => total + (value - center) ** 2, 0);
}

function summarizeFit(y: number[], fitted: number[], parameters: number, chiSquare = false): RegressionFit {
  const n = y.length;
  const df = n - parameters;
  const residuals = y.map((value, index) => value - fitted[index]);
  const sse = residuals.reduce((total, value) => total + value * value, 0);
  const average = mean(y);
  const sst = squaredSum(y, average);
  const mse = df > 0 ? sse / df : 0;
  const r2 = sst === 0 ? (sse < 1e-12 ? 1 : 0) : Math.max(0, Math.min(1, 1 - sse / sst));
  const adjustedR2 = df > 0 ? 1 - (1 - r2) * ((n - 1) / df) : null;
  const explainedDf = parameters - 1;
  const f = !chiSquare && explainedDf > 0 && sst > 0
    ? mse > 0 ? (sst - sse) / explainedDf / mse : Infinity
    : null;
  const fP = f !== null ? fUpperTail(f, explainedDf, df) : null;
  const durbinWatson = n > 1 && sse > 0
    ? residuals.reduce((total, value, index) => (index ? total + (value - residuals[index - 1]) ** 2 : total), 0) / sse
    : null;
  return {
    n,
    parameters,
    df,
    r2,
    adjustedR2,
    residualSE: df > 0 ? Math.sqrt(mse) : null,
    rmse: Math.sqrt(sse / n),
    mae: residuals.reduce((total, value) => total + Math.abs(value), 0) / n,
    f,
    fP,
    aic: sse > 0 ? n * Math.log(sse / n) + 2 * parameters : -Infinity,
    durbinWatson,
  };
}

function emptyDiagnostics(): RegressionDiagnostics {
  return { maxLeverage: 0, highLeverage: 0, maxCook: 0, influential: 0, residualOutliers: 0 };
}

function linearDiagnostics(
  x: number[][],
  residuals: number[],
  covariance: number[][],
  mse: number,
  parameters: number
): RegressionDiagnostics {
  const n = x.length;
  const threshold = (2 * parameters) / n;
  let maxLeverage = 0;
  let highLeverage = 0;
  let maxCook = 0;
  let influential = 0;
  let residualOutliers = 0;
  const standardError = Math.sqrt(Math.max(0, mse));
  for (let index = 0; index < n; index++) {
    const leverage = Math.max(0, Math.min(1, dot(x[index], multiplyVector(covariance, x[index]))));
    maxLeverage = Math.max(maxLeverage, leverage);
    if (leverage > threshold) highLeverage++;
    const cook = mse > 0 && 1 - leverage > 1e-12
      ? (residuals[index] ** 2 / (parameters * mse)) * (leverage / (1 - leverage) ** 2)
      : 0;
    maxCook = Math.max(maxCook, cook);
    if (cook > 1) influential++;
    const standardized = standardError > 0 && 1 - leverage > 1e-12
      ? residuals[index] / (standardError * Math.sqrt(1 - leverage))
      : 0;
    if (Math.abs(standardized) > 2) residualOutliers++;
  }
  return { maxLeverage, highLeverage, maxCook, influential, residualOutliers };
}

function coefficientsFrom(
  estimates: number[],
  covariance: number[][],
  terms: string[],
  df: number,
  mse: number,
  logistic = false
): Coefficient[] {
  const critical = logistic ? 1.959963984540054 : tCritical(df);
  return estimates.map((estimate, index) => {
    const variance = Math.max(0, covariance[index]?.[index] ?? 0);
    const se = Math.sqrt(variance);
    const statistic = se > 0 ? estimate / se : estimate === 0 ? 0 : Infinity;
    const p = logistic
      ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(statistic)))))
      : se > 0 ? tTwoSidedP(statistic, df) : estimate === 0 ? 1 : 0;
    return {
      term: terms[index],
      estimate,
      se,
      statistic,
      p,
      low: estimate - critical * se,
      high: estimate + critical * se,
    };
  });
}

// ---------- ordinary least squares ----------

function designBuilder(
  predictors: string[],
  terms: string[],
  kind: RegressionKind,
  degree: number
): (values: Record<string, number>) => number[] | null {
  if (kind === 'polynomial') {
    const name = predictors[0];
    return (values) => {
      const x = values[name];
      if (!Number.isFinite(x)) return null;
      const row = [1];
      for (let power = 1; power <= degree; power++) row.push(x ** power);
      return row;
    };
  }
  return (values) => {
    const row = [1];
    for (const name of predictors) {
      const value = values[name];
      if (!Number.isFinite(value)) return null;
      row.push(value);
    }
    return row;
  };
}

function fitOls(
  rows: Row[],
  outcome: string,
  predictors: string[],
  terms: string[],
  kind: Exclude<RegressionKind, 'logistic' | 'exponential'>,
  build: (values: Record<string, number>) => number[] | null,
  degree: number
): RegressionModel {
  const complete = completeCases(rows, outcome, predictors);
  const y = complete.y;
  const x = complete.x.map((row) => {
    const values: Record<string, number> = {};
    predictors.forEach((name, index) => {
      values[name] = row[index + 1];
    });
    return build(values) ?? [];
  });
  const parameters = terms.length;
  if (x.length <= parameters) {
    throw new Error(`This model needs at least ${parameters + 1} complete rows; ${x.length} available.`);
  }
  const design = transpose(x);
  const xtx = multiply(design, x);
  const covarianceBase = inverse(xtx);
  if (!covarianceBase) throw new Error('The predictors are collinear or constant; remove one and try again.');
  const xty = multiplyVector(design, y);
  const estimates = multiplyVector(covarianceBase, xty);
  if (x[0]?.length !== parameters || estimates.some((value) => !Number.isFinite(value))) {
    throw new Error('The model could not be estimated from these rows.');
  }
  const fitted = x.map((row) => dot(row, estimates));
  const residuals = y.map((value, index) => value - fitted[index]);
  const fit = summarizeFit(y, fitted, parameters);
  const mse = fit.residualSE !== null ? fit.residualSE ** 2 : 0;
  const covariance = covarianceBase.map((row) => row.map((value) => value * mse));
  const coefficients = coefficientsFrom(estimates, covariance, terms, fit.df, mse);
  const diagnostics = linearDiagnostics(x, residuals, covarianceBase, mse, parameters);

  return {
    kind,
    outcome,
    predictors,
    terms,
    coefficients,
    fitted,
    residuals,
    fit,
    diagnostics,
    predict: (values) => {
      const row = build(values);
      return row ? dot(row, estimates) : Number.NaN;
    },
    interval: (values, level = 0.95) => {
      const row = build(values);
      if (!row || fit.df <= 0 || !Number.isFinite(level) || level <= 0 || level >= 1) return null;
      const predicted = dot(row, estimates);
      const leverage = dot(row, multiplyVector(covarianceBase, row));
      const standardError = Math.sqrt(Math.max(0, mse));
      const meanSe = standardError * Math.sqrt(Math.max(0, leverage));
      const predictionSe = standardError * Math.sqrt(Math.max(0, 1 + leverage));
      const critical = tCritical(fit.df, 1 - (1 - level) / 2);
      return {
        fit: predicted,
        meanLow: predicted - critical * meanSe,
        meanHigh: predicted + critical * meanSe,
        low: predicted - critical * predictionSe,
        high: predicted + critical * predictionSe,
        level,
      };
    },
  };
}

function termNames(predictors: string[], degree = 0): string[] {
  if (degree > 0) {
    return ['(Intercept)', ...Array.from({ length: degree }, (_, index) => (index === 0 ? predictors[0] : `${predictors[0]}^${index + 1}`))];
  }
  return ['(Intercept)', ...predictors];
}

/**
 * Simple, multiple or polynomial least squares. Polynomial models take a single
 * predictor and powers up to `degree` (2-6).
 */
export function fitLinear(
  rows: Row[],
  outcome: string,
  predictors: string[],
  options: RegressionOptions & { kind?: 'linear' | 'polynomial' } = {}
): RegressionModel {
  const kind = options.kind ?? 'linear';
  const cleanPredictors = predictors.filter((name) => name && name !== outcome);
  if (!outcome) throw new Error('Choose an outcome column.');
  if (!cleanPredictors.length) throw new Error('Choose at least one predictor.');
  if (kind === 'polynomial') {
    if (cleanPredictors.length !== 1) throw new Error('Polynomial regression takes exactly one predictor.');
    const degree = Math.max(2, Math.min(6, Math.round(options.degree ?? 2)));
    const terms = termNames(cleanPredictors, degree);
    return fitOls(rows, outcome, cleanPredictors, terms, 'polynomial', designBuilder(cleanPredictors, terms, 'polynomial', degree), degree);
  }
  const terms = termNames(cleanPredictors);
  return fitOls(rows, outcome, cleanPredictors, terms, 'linear', designBuilder(cleanPredictors, terms, 'linear', 0), 0);
}

// ---------- exponential (nonlinear) regression ----------

type ExponentialFit = { a: number; b: number; fitted: number[]; sse: number };

function gaussNewton(rows: Row[], outcome: string, predictor: string): { x: number[]; y: number[]; model: ExponentialFit } {
  const x: number[] = [];
  const y: number[] = [];
  for (const row of rows) {
    const px = numeric(row[predictor]);
    const py = numeric(row[outcome]);
    if (px === null || py === null) continue;
    x.push(px);
    y.push(py);
  }
  if (x.length < 3) throw new Error('Exponential regression needs at least three complete rows.');
  if (new Set(x).size < 2) throw new Error('The predictor needs at least two distinct values.');
  if (y.some((value) => value <= 0)) throw new Error('Exponential regression needs a positive outcome for every row.');

  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let index = 0; index < x.length; index++) {
    const logY = Math.log(y[index]);
    sx += x[index];
    sy += logY;
    sxx += x[index] ** 2;
    sxy += x[index] * logY;
  }
  const denominator = x.length * sxx - sx * sx;
  if (Math.abs(denominator) < 1e-12) throw new Error('The predictor needs at least two distinct values.');
  let b = (x.length * sxy - sx * sy) / denominator;
  let a = Math.exp((sy - b * sx) / x.length);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0) {
    a = Math.max(1e-6, mean(y));
    b = 0;
  }

  const residualSum = (first: number, second: number) =>
    y.reduce((total, value, index) => total + (value - first * Math.exp(second * x[index])) ** 2, 0);

  let sse = residualSum(a, b);
  for (let iteration = 0; iteration < 120; iteration++) {
    let jtj00 = 0, jtj01 = 0, jtj11 = 0, jtr0 = 0, jtr1 = 0;
    for (let index = 0; index < x.length; index++) {
      const exponential = Math.exp(b * x[index]);
      const fitted = a * exponential;
      const residual = y[index] - fitted;
      const first = exponential;
      const second = a * x[index] * exponential;
      jtj00 += first * first;
      jtj01 += first * second;
      jtj11 += second * second;
      jtr0 += first * residual;
      jtr1 += second * residual;
    }
    const determinant = jtj00 * jtj11 - jtj01 * jtj01;
    if (Math.abs(determinant) < 1e-14) break;
    let da = (jtj11 * jtr0 - jtj01 * jtr1) / determinant;
    let db = (jtj00 * jtr1 - jtj01 * jtr0) / determinant;
    let step = 1;
    let nextA = a + da;
    let nextB = b + db;
    let nextSse = residualSum(nextA, nextB);
    while ((!Number.isFinite(nextSse) || nextSse > sse) && step > 1e-6) {
      step /= 2;
      nextA = a + da * step;
      nextB = b + db * step;
      nextSse = residualSum(nextA, nextB);
    }
    if (!Number.isFinite(nextSse) || nextSse > sse) break;
    const improvement = sse - nextSse;
    a = nextA;
    b = nextB;
    sse = nextSse;
    if (improvement < 1e-14 * Math.max(1, sse) || Math.abs(da) + Math.abs(db) < 1e-10) break;
  }
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0) {
    throw new Error('The exponential model did not converge.');
  }
  return { x, y, model: { a, b, fitted: x.map((value) => a * Math.exp(b * value)), sse } };
}

/** Exponential curve fit y = a·e^(b·x) by Gauss-Newton from a log-linear start. */
export function fitExponential(rows: Row[], outcome: string, predictor: string): RegressionModel {
  if (!outcome) throw new Error('Choose an outcome column.');
  if (!predictor) throw new Error('Choose a predictor.');
  const { x, y, model } = gaussNewton(rows, outcome, predictor);
  const parameters = 2;
  const residuals = y.map((value, index) => value - model.fitted[index]);
  const fit = summarizeFit(y, model.fitted, parameters);
  const mse = fit.residualSE !== null ? fit.residualSE ** 2 : 0;

  let jtj00 = 0, jtj01 = 0, jtj11 = 0;
  for (const value of x) {
    const exponential = Math.exp(model.b * value);
    const first = exponential;
    const second = model.a * value * exponential;
    jtj00 += first * first;
    jtj01 += first * second;
    jtj11 += second * second;
  }
  const determinant = jtj00 * jtj11 - jtj01 * jtj01;
  const covarianceBase = Math.abs(determinant) < 1e-14
    ? [[0, 0], [0, 0]]
    : [
        [jtj11 / determinant, -jtj01 / determinant],
        [-jtj01 / determinant, jtj00 / determinant],
      ];
  const covariance = covarianceBase.map((row) => row.map((value) => value * mse));
  const coefficients = coefficientsFrom([model.a, model.b], covariance, ['a', 'b'], fit.df, mse);
  const design = x.map((value) => [Math.exp(model.b * value), model.a * value * Math.exp(model.b * value)]);
  const diagnostics = linearDiagnostics(design, residuals, covarianceBase, mse, parameters);

  const build = (values: Record<string, number>): number[] | null => {
    const value = values[predictor];
    if (!Number.isFinite(value)) return null;
    return [Math.exp(model.b * value), model.a * value * Math.exp(model.b * value)];
  };

  return {
    kind: 'exponential',
    outcome,
    predictors: [predictor],
    terms: ['a', 'b'],
    coefficients,
    fitted: model.fitted,
    residuals,
    fit,
    diagnostics,
    predict: (values) => {
      const value = values[predictor];
      return Number.isFinite(value) ? model.a * Math.exp(model.b * value) : Number.NaN;
    },
    interval: (values, level = 0.95) => {
      const row = build(values);
      if (!row || fit.df <= 0 || !Number.isFinite(level) || level <= 0 || level >= 1) return null;
      const predicted = model.a * Math.exp(model.b * values[predictor]);
      const leverage = dot(row, multiplyVector(covarianceBase, row));
      const standardError = Math.sqrt(Math.max(0, mse));
      const meanSe = standardError * Math.sqrt(Math.max(0, leverage));
      const predictionSe = standardError * Math.sqrt(Math.max(0, 1 + leverage));
      const critical = tCritical(fit.df, 1 - (1 - level) / 2);
      return {
        fit: predicted,
        meanLow: predicted - critical * meanSe,
        meanHigh: predicted + critical * meanSe,
        low: predicted - critical * predictionSe,
        high: predicted + critical * predictionSe,
        level,
      };
    },
  };
}

// ---------- logistic regression ----------

/** Iteratively reweighted least squares for a binary outcome. */
export function fitLogistic(rows: Row[], outcome: string, predictors: string[]): RegressionModel {
  if (!outcome) throw new Error('Choose a binary outcome column.');
  const cleanPredictors = predictors.filter((name) => name && name !== outcome);
  if (!cleanPredictors.length) throw new Error('Choose at least one predictor.');
  for (const row of rows) {
    const raw = row[outcome];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (value !== 0 && value !== 1) {
      throw new Error('Logistic regression needs a 0/1 outcome; found a value outside that range.');
    }
  }
  const { x, y } = completeCases(rows, outcome, cleanPredictors, true);
  const parameters = cleanPredictors.length + 1;
  if (x.length <= parameters) {
    throw new Error(`Logistic regression needs at least ${parameters + 1} complete rows with a 0/1 outcome; ${x.length} available.`);
  }
  const positives = y.filter((value) => value === 1).length;
  if (positives === 0 || positives === y.length) {
    throw new Error('Logistic regression needs both 0 and 1 outcomes.');
  }
  const design = transpose(x);
  let beta = new Array<number>(parameters).fill(0);
  let converged = false;

  for (let iteration = 0; iteration < 60; iteration++) {
    const weights: number[] = [];
    const working: number[] = [];
    for (let row = 0; row < x.length; row++) {
      const eta = dot(x[row], beta);
      const probability = Math.min(1 - 1e-9, Math.max(1e-9, 1 / (1 + Math.exp(-eta))));
      const weight = Math.max(1e-9, probability * (1 - probability));
      weights.push(weight);
      working.push(eta + (y[row] - probability) / weight);
    }
    let xtwx: number[][] = Array.from({ length: parameters }, () => new Array<number>(parameters).fill(0));
    let xtwz = new Array<number>(parameters).fill(0);
    for (let row = 0; row < x.length; row++) {
      for (let first = 0; first < parameters; first++) {
        xtwz[first] += x[row][first] * weights[row] * working[row];
        for (let second = 0; second < parameters; second++) {
          xtwx[first][second] += x[row][first] * weights[row] * x[row][second];
        }
      }
    }
    // A tiny ridge keeps separated or nearly separated samples finite.
    for (let index = 0; index < parameters; index++) xtwx[index][index] += 1e-9;
    const step = solve(xtwx, xtwz);
    if (!step) throw new Error('The predictors are collinear; remove one and try again.');
    let delta = 0;
    for (let index = 0; index < parameters; index++) {
      const change = step[index] - beta[index];
      beta[index] += change;
      delta = Math.max(delta, Math.abs(change));
    }
    if (delta < 1e-8) {
      converged = true;
      break;
    }
  }
  if (!converged) throw new Error('The logistic model did not converge; check the outcome and predictors.');

  const probabilities = x.map((row) => {
    const eta = dot(row, beta);
    return 1 / (1 + Math.exp(-eta));
  });
  const eps = 1e-12;
  const logLikelihood = y.reduce(
    (total, value, index) => total + value * Math.log(Math.max(eps, probabilities[index])) + (1 - value) * Math.log(Math.max(eps, 1 - probabilities[index])),
    0
  );
  const baseRate = mean(y);
  const nullLikelihood = y.reduce(
    (total, value) => total + value * Math.log(baseRate) + (1 - value) * Math.log(1 - baseRate),
    0
  );
  const pseudoR2 = nullLikelihood === 0 ? 1 : 1 - logLikelihood / nullLikelihood;
  const lr = Math.max(0, 2 * (logLikelihood - nullLikelihood));
  const lrDf = parameters - 1;
  const lrP = chiSquareUpperTail(lr, lrDf);
  const residuals = y.map((value, index) => value - probabilities[index]);
  const sse = residuals.reduce((total, value) => total + value * value, 0);

  let xtwx: number[][] = Array.from({ length: parameters }, () => new Array<number>(parameters).fill(0));
  for (let row = 0; row < x.length; row++) {
    const weight = Math.max(1e-9, probabilities[row] * (1 - probabilities[row]));
    for (let first = 0; first < parameters; first++) {
      for (let second = 0; second < parameters; second++) {
        xtwx[first][second] += x[row][first] * weight * x[row][second];
      }
    }
  }
  for (let index = 0; index < parameters; index++) xtwx[index][index] += 1e-9;
  const covariance = inverse(xtwx);
  if (!covariance) throw new Error('The coefficient covariance could not be estimated.');
  const coefficients = coefficientsFrom(beta, covariance, termNames(cleanPredictors), x.length, 0, true);

  const threshold = (2 * parameters) / x.length;
  let maxLeverage = 0;
  let highLeverage = 0;
  let maxCook = 0;
  let influential = 0;
  let residualOutliers = 0;
  for (let row = 0; row < x.length; row++) {
    const weight = Math.max(1e-9, probabilities[row] * (1 - probabilities[row]));
    const leverage = Math.max(0, Math.min(1, weight * dot(x[row], multiplyVector(covariance, x[row]))));
    maxLeverage = Math.max(maxLeverage, leverage);
    if (leverage > threshold) highLeverage++;
    const cook = 1 - leverage > 1e-12 ? (residuals[row] ** 2 / (parameters * weight)) * (leverage / (1 - leverage) ** 2) : 0;
    maxCook = Math.max(maxCook, cook);
    if (cook > 1) influential++;
    const standardized = residuals[row] / Math.sqrt(Math.max(1e-12, weight * (1 - leverage)));
    if (Math.abs(standardized) > 2) residualOutliers++;
  }

  return {
    kind: 'logistic',
    outcome,
    predictors: cleanPredictors,
    terms: termNames(cleanPredictors),
    coefficients,
    fitted: probabilities,
    residuals,
    fit: {
      n: x.length,
      parameters,
      df: x.length - parameters,
      r2: null,
      adjustedR2: null,
      residualSE: null,
      rmse: Math.sqrt(sse / x.length),
      mae: residuals.reduce((total, value) => total + Math.abs(value), 0) / x.length,
      f: lr,
      fP: lrP,
      aic: 2 * parameters - 2 * logLikelihood,
      durbinWatson: null,
      pseudoR2,
    },
    diagnostics: { maxLeverage, highLeverage, maxCook, influential, residualOutliers },
    predict: (values) => {
      const row = [1];
      for (const name of cleanPredictors) {
        const value = values[name];
        if (!Number.isFinite(value)) return Number.NaN;
        row.push(value);
      }
      return 1 / (1 + Math.exp(-dot(row, beta)));
    },
  };
}

/** Fits a regression model for the panel; `kind` selects the estimator. */
export function fitRegression(
  rows: Row[],
  outcome: string,
  predictors: string[],
  options: RegressionRequest = {}
): RegressionModel {
  const kind = options.kind ?? 'linear';
  if (kind === 'logistic') return fitLogistic(rows, outcome, predictors);
  if (kind === 'exponential') return fitExponential(rows, outcome, predictors[0] ?? '');
  return fitLinear(rows, outcome, predictors, { kind: kind === 'polynomial' ? 'polynomial' : 'linear', degree: options.degree });
}

/**
 * Residual order statistics for the panel's residual summary. Uses the same
 * linear-interpolated quartiles as the descriptive statistics.
 */
export function residualSummary(residuals: number[]): { min: number; max: number; median: number; q1: number; q3: number } {
  const sorted = residuals.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return { min: 0, max: 0, median: 0, q1: 0, q3: 0 };
  const at = (fraction: number) => {
    const index = (sorted.length - 1) * fraction;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
  };
  return { min: sorted[0], max: sorted[sorted.length - 1], median: at(0.5), q1: at(0.25), q3: at(0.75) };
}

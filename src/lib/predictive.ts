import type { Row } from './types';
import type { SupervisedTask, TestPrediction } from './supervised';

/**
 * Predictive modelling helpers: guided use cases, actual-versus-predicted
 * error summaries, segment error analysis and probability calibration.
 * They operate on the scored rows returned by the supervised engine.
 */

export type PredictivePreset = {
  id: string;
  label: string;
  task: SupervisedTask;
  targets: string[];
  description: string;
};

export const PREDICTIVE_PRESETS: PredictivePreset[] = [
  {
    id: 'demand',
    label: 'Demand',
    task: 'regression',
    targets: ['Quantity', 'Actual Units', 'Units'],
    description: 'Estimate order quantity, units consumed or demand volume from the other numeric drivers.',
  },
  {
    id: 'failure',
    label: 'Equipment failure',
    task: 'classification',
    targets: ['Failure', 'Downtime Min', 'Defect Rate %'],
    description: 'Predict the operational Failure field directly; downtime and defect rate remain available as alternate targets.',
  },
  {
    id: 'quality',
    label: 'Product quality',
    task: 'regression',
    targets: ['Yield %', 'Viability %', 'Inhibition %'],
    description: 'Estimate yield, viability or inhibition from the measured process and assay inputs.',
  },
  {
    id: 'ops',
    label: 'Operational performance',
    task: 'regression',
    targets: ['OEE %', 'Efficiency %', 'Availability %'],
    description: 'Estimate OEE, efficiency or availability from throughput, downtime and cycle-time drivers.',
  },
  {
    id: 'customer',
    label: 'Customer behaviour',
    task: 'classification',
    targets: ['Profit', 'Portfolio Value', 'Total Value', 'Revenue'],
    description: 'Flag high-value or high-profit customers and orders at the chosen threshold.',
  },
  {
    id: 'defects',
    label: 'Production defects',
    task: 'classification',
    targets: ['Defect Rate %', 'Defective Units'],
    description: 'Flag work orders likely to exceed the defect threshold from process conditions.',
  },
  {
    id: 'future',
    label: 'Future measurements',
    task: 'regression',
    targets: ['Sales', 'Profit', 'Portfolio Value', 'Actual Units', 'Revenue', 'Yield %'],
    description: 'Estimate the next measurement of a business or process outcome from current numeric drivers.',
  },
  {
    id: 'custom',
    label: 'Custom model',
    task: 'regression',
    targets: [],
    description: 'Choose any numeric outcome and any numeric features.',
  },
];

/** Presets that have a target in the current data, plus the custom entry. */
export function availablePresets(numeric: string[]): PredictivePreset[] {
  return PREDICTIVE_PRESETS.filter(
    (preset) => preset.id === 'custom' || preset.targets.some((target) => numeric.includes(target))
  );
}

export function presetTarget(preset: PredictivePreset, numeric: string[]): string | null {
  return preset.targets.find((target) => numeric.includes(target)) ?? null;
}

export type PredictionError = {
  rowId: number;
  date: string | null;
  actual: number;
  predicted: number;
  /** Regression value or classification probability. */
  score: number;
  predictedLabel: number | null;
  error: number;
  absError: number;
  percentError: number | null;
};

export type ErrorSummary = {
  n: number;
  bias: number;
  mae: number;
  rmse: number;
  mape: number | null;
  within10: number;
  within20: number;
  brier: number | null;
  logLoss: number | null;
};

function scoreOf(prediction: TestPrediction, task: SupervisedTask): number {
  return task === 'classification' ? prediction.probability ?? prediction.predicted : prediction.predicted;
}

export function predictionErrors(predictions: TestPrediction[], task: SupervisedTask): PredictionError[] {
  return predictions.map((prediction) => {
    const score = scoreOf(prediction, task);
    const error = prediction.actual - score;
    return {
      rowId: prediction.rowId,
      date: prediction.date ?? null,
      actual: prediction.actual,
      predicted: prediction.predicted,
      score,
      predictedLabel: prediction.predictedLabel,
      error,
      absError: Math.abs(error),
      percentError:
        task === 'regression' && Math.abs(prediction.actual) > 1e-12
          ? (Math.abs(error) / Math.abs(prediction.actual)) * 100
          : null,
    };
  });
}

export function summarizePredictionErrors(predictions: TestPrediction[], task: SupervisedTask): ErrorSummary {
  const errors = predictionErrors(predictions, task);
  const n = errors.length;
  if (!n) {
    return { n, bias: 0, mae: 0, rmse: 0, mape: null, within10: 0, within20: 0, brier: null, logLoss: null };
  }
  const bias = errors.reduce((sum, entry) => sum + entry.error, 0) / n;
  const mae = errors.reduce((sum, entry) => sum + entry.absError, 0) / n;
  const rmse = Math.sqrt(errors.reduce((sum, entry) => sum + entry.error ** 2, 0) / n);
  const percentages = errors.map((entry) => entry.percentError).filter((value): value is number => value !== null);
  const within10 =
    task === 'regression'
      ? errors.filter((entry) => entry.percentError !== null && entry.percentError <= 10).length
      : errors.filter((entry) => entry.absError <= 0.1).length;
  const within20 =
    task === 'regression'
      ? errors.filter((entry) => entry.percentError !== null && entry.percentError <= 20).length
      : errors.filter((entry) => entry.absError <= 0.2).length;
  return {
    n,
    bias,
    mae,
    rmse,
    mape: percentages.length ? percentages.reduce((sum, value) => sum + value, 0) / percentages.length : null,
    within10,
    within20,
    brier:
      task === 'classification'
        ? errors.reduce((sum, entry) => sum + (entry.actual - entry.score) ** 2, 0) / n
        : null,
    logLoss:
      task === 'classification'
        ? errors.reduce((sum, entry) => {
            const probability = Math.max(1e-6, Math.min(1 - 1e-6, entry.score));
            return sum - (entry.actual * Math.log(probability) + (1 - entry.actual) * Math.log(1 - probability));
          }, 0) / n
        : null,
  };
}

export function worstPredictionErrors(
  predictions: TestPrediction[],
  task: SupervisedTask,
  limit = 8
): PredictionError[] {
  return predictionErrors(predictions, task)
    .sort((a, b) => b.absError - a.absError)
    .slice(0, limit);
}

export type GroupError = {
  group: string;
  n: number;
  mae: number;
  bias: number;
  actualMean: number;
  predictedMean: number;
};

export function errorsByGroup(
  rows: Row[],
  predictions: TestPrediction[],
  column: string,
  task: SupervisedTask,
  limit = 8
): GroupError[] {
  const byId = new Map<number, Row>();
  rows.forEach((row, index) => {
    const id = Number(row.__id);
    byId.set(Number.isFinite(id) ? id : index, row);
  });
  const groups = new Map<string, { errors: number[]; actual: number[]; predicted: number[] }>();
  for (const entry of predictionErrors(predictions, task)) {
    const row = byId.get(entry.rowId);
    if (!row) continue;
    const raw = row[column];
    const group = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
    const bucket = groups.get(group) ?? { errors: [], actual: [], predicted: [] };
    bucket.errors.push(entry.error);
    bucket.actual.push(entry.actual);
    bucket.predicted.push(entry.score);
    groups.set(group, bucket);
  }
  return Array.from(groups.entries())
    .map(([group, bucket]) => ({
      group,
      n: bucket.errors.length,
      mae: bucket.errors.reduce((sum, value) => sum + Math.abs(value), 0) / bucket.errors.length,
      bias: bucket.errors.reduce((sum, value) => sum + value, 0) / bucket.errors.length,
      actualMean: bucket.actual.reduce((sum, value) => sum + value, 0) / bucket.actual.length,
      predictedMean: bucket.predicted.reduce((sum, value) => sum + value, 0) / bucket.predicted.length,
    }))
    .sort((a, b) => b.mae - a.mae)
    .slice(0, limit);
}

export type CalibrationBin = {
  low: number;
  high: number;
  n: number;
  predicted: number;
  observed: number;
};

/** Probability calibration for binary classification, in equal-width bins. */
export function calibrationBins(predictions: TestPrediction[], binCount = 5): CalibrationBin[] {
  const scored = predictions.filter(
    (prediction) => prediction.probability !== null && Number.isFinite(prediction.probability)
  );
  const bins = Array.from({ length: binCount }, (_, index) => ({
    low: index / binCount,
    high: (index + 1) / binCount,
    predicted: 0,
    observed: 0,
    n: 0,
  }));
  for (const prediction of scored) {
    const probability = prediction.probability as number;
    const index = Math.min(binCount - 1, Math.max(0, Math.floor(probability * binCount)));
    const bin = bins[index];
    bin.predicted += probability;
    bin.observed += prediction.actual;
    bin.n++;
  }
  return bins.map((bin) => ({
    ...bin,
    predicted: bin.n ? bin.predicted / bin.n : 0,
    observed: bin.n ? bin.observed / bin.n : 0,
  }));
}

export function predictionWindow(predictions: TestPrediction[]): { start: string | null; end: string | null } {
  const dates = predictions
    .map((prediction) => prediction.date)
    .filter((date): date is string => Boolean(date))
    .sort();
  return { start: dates[0] ?? null, end: dates[dates.length - 1] ?? null };
}

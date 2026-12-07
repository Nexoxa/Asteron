import type { Row } from './types';
import { mean, stdDev } from './stats';

/**
 * Model development and evaluation.
 *
 * A compact, deterministic model lab built for the Statistics panel. It
 * supports regression and categorical classification (including multiclass),
 * numeric features plus calendar-derived features, a holdout split and k-fold
 * cross-validation. Everything is local and seeded.
 */

export type ModelTask = 'regression' | 'classification';
export type ModelAlgorithm = 'linear' | 'logistic' | 'tree' | 'forest';

export type ModelDevOptions = {
  task: ModelTask;
  target: string;
  features: string[];
  algorithm?: ModelAlgorithm;
  folds?: number;
  testFraction?: number;
  seed?: number;
  useCalendar?: boolean;
  dateColumn?: string;
};

export type ClassMetric = { label: string; support: number; precision: number; recall: number; f1: number };
export type ModelMetrics = {
  n: number;
  rmse: number | null;
  mae: number | null;
  r2: number | null;
  accuracy: number | null;
  macroF1: number | null;
  logLoss: number | null;
};
export type ModelPrediction = {
  rowId: number;
  actual: number;
  actualLabel: string;
  predicted: number;
  predictedLabel: string;
  probabilities: number[] | null;
};
export type FoldResult = {
  fold: number;
  trainN: number;
  testN: number;
  metrics: ModelMetrics;
  confusionMatrix: number[][];
  perClass: ClassMetric[];
  predictions: ModelPrediction[];
};
export type ModelScore = {
  value: number;
  label: string;
  probabilities: number[] | null;
};
export type ModelDevResult = {
  task: ModelTask;
  target: string;
  algorithm: ModelAlgorithm;
  features: string[];
  modelFeatures: string[];
  classes: string[];
  classMode: 'numeric' | 'categorical' | 'threshold';
  trainN: number;
  testN: number;
  rowsUsed: number;
  dateColumn: string | null;
  calendarFeatures: string[];
  metrics: ModelMetrics;
  confusionMatrix: number[][];
  perClass: ClassMetric[];
  predictions: ModelPrediction[];
  importance: { feature: string; value: number }[];
  folds: FoldResult[];
  cvMean: number | null;
  cvSd: number | null;
  cvMetric: 'accuracy' | 'rmse';
  recipe: ModelRecipe;
  score: (inputs: Record<string, number>, date?: string) => ModelScore;
};
export type ModelRecipe = {
  format: 'asteron-model';
  version: 1;
  task: ModelTask;
  target: string;
  algorithm: ModelAlgorithm;
  features: string[];
  calendarFeatures: string[];
  classes: string[];
  seed: number;
  dateColumn: string | null;
  folds: number;
  testFraction: number;
};

type Matrix = {
  X: number[][];
  y: number[];
  labels: string[];
  rowIds: number[];
  dates: (string | null)[];
  dateTimes: number[];
  featureNames: string[];
  means: number[];
  sds: number[];
  classLabels: string[];
  classMode: 'numeric' | 'categorical' | 'threshold';
};

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(length: number, random: () => number): number[] {
  const order = Array.from({ length }, (_, index) => index);
  for (let index = length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}

function parseDate(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return Number.NaN;
  const text = String(raw).slice(0, 10);
  return Date.parse(`${text}T00:00:00Z`);
}

function calendarFeatures(time: number): number[] {
  const date = new Date(time);
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    Math.floor((time - start) / 86_400_000) + 1,
    (date.getUTCDay() + 6) % 7,
    Math.floor(time / 86_400_000 / 365),
  ];
}

function prepare(rows: Row[], options: ModelDevOptions): Matrix {
  const task = options.task;
  const rawTargets = rows
    .map((row) => row[options.target])
    .filter((value) => value !== null && value !== undefined && value !== '');
  if (task === 'regression') {
    const numeric = rawTargets.map(Number).filter(Number.isFinite);
    if (!numeric.length) throw new Error('The outcome has no numeric values.');
  }
  const classLabels =
    task === 'classification'
      ? Array.from(new Set(rawTargets.map((value) => String(value)))).sort()
      : [];
  if (task === 'classification' && classLabels.length < 2) {
    throw new Error('Classification needs at least two outcome classes.');
  }
  if (task === 'classification' && classLabels.length > 8) {
    throw new Error('Classification supports up to eight outcome classes.');
  }
  const classIndex = new Map(classLabels.map((label, index) => [label, index]));
  const useCalendar = Boolean(options.useCalendar && options.dateColumn);
  const raw: number[][] = [];
  const outcomes: number[] = [];
  const labels: string[] = [];
  const rowIds: number[] = [];
  const dates: (string | null)[] = [];
  const dateTimes: number[] = [];

  rows.forEach((row, index) => {
    const rawTarget = row[options.target];
    if (rawTarget === null || rawTarget === undefined || rawTarget === '') return;
    const numericTarget = Number(rawTarget);
    const label = String(rawTarget);
    if (task === 'regression' && !Number.isFinite(numericTarget)) return;
    if (task === 'classification' && !classIndex.has(label)) return;
    const values: number[] = [];
    for (const feature of options.features) {
      const rawFeature = row[feature];
      if (rawFeature === null || rawFeature === undefined || rawFeature === '') return;
      const value = Number(rawFeature);
      if (!Number.isFinite(value)) return;
      values.push(value);
    }
    let dateLabel: string | null = null;
    let time = Number.NaN;
    if (useCalendar) {
      dateLabel = row[options.dateColumn!] === null || row[options.dateColumn!] === undefined ? null : String(row[options.dateColumn!]);
      time = parseDate(dateLabel);
      if (!Number.isFinite(time)) return;
      values.push(...calendarFeatures(time));
    }
    raw.push(values);
    outcomes.push(task === 'classification' ? (classIndex.get(label) as number) : numericTarget);
    labels.push(task === 'classification' ? label : String(numericTarget));
    const id = Number(row.__id);
    rowIds.push(Number.isFinite(id) ? id : index);
    dates.push(dateLabel);
    dateTimes.push(time);
  });

  if (raw.length < 6) throw new Error('Need at least six complete rows to develop and evaluate a model.');
  const baseNames = [...options.features];
  if (useCalendar) baseNames.push('Date year', 'Date month', 'Date day', 'Date weekday', 'Date trend');
  const means = baseNames.map((_, column) => mean(raw.map((row) => row[column])));
  const sds = baseNames.map((_, column) => stdDev(raw.map((row) => row[column])));
  return {
    X: raw.map((row) => row.map((value, column) => (sds[column] > 1e-12 ? (value - means[column]) / sds[column] : 0))),
    y: outcomes,
    labels,
    rowIds,
    dates,
    dateTimes,
    featureNames: baseNames,
    means,
    sds,
    classLabels,
    classMode: task === 'regression' ? 'numeric' : 'categorical',
  };
}

function trainTest(length: number, testFraction: number, seed: number): { train: number[]; test: number[] } {
  const order = shuffled(length, mulberry32(seed));
  const testSize = clamp(Math.round(length * testFraction), 1, Math.max(1, length - 1));
  return { test: order.slice(0, testSize), train: order.slice(testSize) };
}

function foldsFor(length: number, folds: number, seed: number): number[][] {
  const order = shuffled(length, mulberry32(seed));
  const count = clamp(folds, 2, 10);
  const size = Math.ceil(length / count);
  return Array.from({ length: count }, (_, index) => order.slice(index * size, (index + 1) * size)).filter(
    (fold) => fold.length > 0
  );
}

type Fitted = {
  predict: (point: number[]) => number[];
  importance: number[];
  parameters: Record<string, string | number>;
};

type TreeNode =
  | { leaf: true; value: number[]; n: number }
  | { leaf: false; feature: number; threshold: number; left: TreeNode; right: TreeNode; value: number[]; n: number };

function impurity(values: number[], task: ModelTask, classes: number): number {
  if (!values.length) return 0;
  if (task === 'regression') {
    const average = mean(values);
    return values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length;
  }
  const counts = new Array(classes).fill(0);
  values.forEach((value) => (counts[value] += 1));
  const total = values.length;
  return 1 - counts.reduce((sum, count) => sum + (count / total) ** 2, 0);
}

function leafValue(y: number[], indices: number[], task: ModelTask, classes: number): number[] {
  if (task === 'regression') return [mean(indices.map((index) => y[index]))];
  const counts = new Array(classes).fill(0);
  indices.forEach((index) => (counts[y[index]] += 1));
  const total = indices.length || 1;
  return counts.map((count) => count / total);
}

function buildTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  task: ModelTask,
  classes: number,
  options: { maxDepth: number; minLeaf: number; importance: number[] }
): TreeNode {
  const value = leafValue(y, indices, task, classes);
  if (depth >= options.maxDepth || indices.length < options.minLeaf * 2) {
    return { leaf: true, value, n: indices.length };
  }
  const parent = impurity(indices.map((index) => y[index]), task, classes);
  if (parent <= 1e-12) return { leaf: true, value, n: indices.length };
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];
  for (let feature = 0; feature < (X[0]?.length ?? 0); feature++) {
    const sorted = Array.from(new Set(indices.map((index) => X[index][feature]))).sort((a, b) => a - b);
    if (sorted.length < 2) continue;
    const steps = Math.min(12, sorted.length - 1);
    const candidates = new Set<number>();
    for (let step = 1; step <= steps; step++) {
      const slot = Math.round((step * (sorted.length - 1)) / steps);
      if (slot > 0 && slot < sorted.length) candidates.add((sorted[slot - 1] + sorted[slot]) / 2);
    }
    for (const threshold of candidates) {
      const left: number[] = [];
      const right: number[] = [];
      for (const index of indices) (X[index][feature] <= threshold ? left : right).push(index);
      if (left.length < options.minLeaf || right.length < options.minLeaf) continue;
      const gain =
        parent -
        (left.length / indices.length) * impurity(left.map((index) => y[index]), task, classes) -
        (right.length / indices.length) * impurity(right.map((index) => y[index]), task, classes);
      if (gain > bestGain + 1e-12) {
        bestGain = gain;
        bestFeature = feature;
        bestThreshold = threshold;
        bestLeft = left;
        bestRight = right;
      }
    }
  }
  if (bestFeature < 0) return { leaf: true, value, n: indices.length };
  options.importance[bestFeature] += bestGain * indices.length;
  return {
    leaf: false,
    feature: bestFeature,
    threshold: bestThreshold,
    value,
    n: indices.length,
    left: buildTree(X, y, bestLeft, depth + 1, task, classes, options),
    right: buildTree(X, y, bestRight, depth + 1, task, classes, options),
  };
}

function predictTree(node: TreeNode, point: number[]): number[] {
  let current: TreeNode = node;
  while (true) {
    const active = current;
    if (active.leaf) return active.value;
    const branch = active as Extract<TreeNode, { leaf: false }>;
    current = point[branch.feature] <= branch.threshold ? branch.left : branch.right;
  }
}

function fitLinear(X: number[][], y: number[]): Fitted {
  const width = (X[0]?.length ?? 0) + 1;
  const xtx = Array.from({ length: width }, () => new Array(width).fill(0));
  const xty = new Array(width).fill(0);
  for (let row = 0; row < X.length; row++) {
    const design = [1, ...X[row]];
    for (let first = 0; first < width; first++) {
      xty[first] += design[first] * y[row];
      for (let second = 0; second < width; second++) xtx[first][second] += design[first] * design[second];
    }
  }
  for (let index = 1; index < width; index++) xtx[index][index] += 1e-8;
  const coefficients = solve(xtx, xty);
  return {
    predict: (point) => [coefficients[0] + point.reduce((sum, value, index) => sum + value * (coefficients[index + 1] ?? 0), 0)],
    importance: normalize(coefficients.slice(1).map(Math.abs)),
    parameters: { ridge: 1e-8 },
  };
}

function solve(matrix: number[][], vector: number[]): number[] {
  const size = matrix.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
    }
    if (Math.abs(augmented[pivot][column]) < 1e-12) continue;
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const divisor = augmented[column][column];
    for (let index = column; index <= size; index++) augmented[column][index] /= divisor;
    for (let row = 0; row < size; row++) {
      if (row === column) continue;
      const factor = augmented[row][column];
      if (!factor) continue;
      for (let index = column; index <= size; index++) augmented[row][index] -= factor * augmented[column][index];
    }
  }
  return augmented.map((row) => row[size]);
}

function normalize(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + Math.abs(value), 0);
  return total > 0 ? values.map((value) => Math.abs(value) / total) : values.map(() => 0);
}

function fitSoftmax(X: number[][], y: number[], classes: number): Fitted {
  const width = X[0]?.length ?? 0;
  const weights = Array.from({ length: classes }, () => new Array(width).fill(0));
  const bias = new Array(classes).fill(0);
  const rate = 0.12;
  for (let epoch = 0; epoch < 300; epoch++) {
    const grad = Array.from({ length: classes }, () => new Array(width).fill(0));
    const gradBias = new Array(classes).fill(0);
    for (let row = 0; row < X.length; row++) {
      const scores = weights.map((vector, klass) => bias[klass] + vector.reduce((sum, value, column) => sum + value * X[row][column], 0));
      const max = Math.max(...scores);
      const exp = scores.map((value) => Math.exp(value - max));
      const total = exp.reduce((sum, value) => sum + value, 0);
      const probs = exp.map((value) => value / total);
      for (let klass = 0; klass < classes; klass++) {
        const error = probs[klass] - (y[row] === klass ? 1 : 0);
        gradBias[klass] += error;
        for (let column = 0; column < width; column++) grad[klass][column] += error * X[row][column];
      }
    }
    for (let klass = 0; klass < classes; klass++) {
      bias[klass] -= rate * gradBias[klass] / X.length;
      for (let column = 0; column < width; column++) {
        weights[klass][column] -= rate * (grad[klass][column] / X.length + 1e-4 * weights[klass][column]);
      }
    }
  }
  return {
    predict: (point) => {
      const scores = weights.map((vector, klass) => bias[klass] + vector.reduce((sum, value, column) => sum + value * point[column], 0));
      const max = Math.max(...scores);
      const exp = scores.map((value) => Math.exp(value - max));
      const total = exp.reduce((sum, value) => sum + value, 0);
      return exp.map((value) => value / total);
    },
    importance: normalize(weights.flatMap((vector) => vector.map(Math.abs))),
    parameters: { epochs: 300, learningRate: rate, l2: 0.0001 },
  };
}

function fitTreeModel(
  X: number[][],
  y: number[],
  task: ModelTask,
  classes: number,
  options: { maxDepth: number; minLeaf: number }
): Fitted {
  const importance = new Array(X[0]?.length ?? 0).fill(0);
  const tree = buildTree(X, y, Array.from({ length: X.length }, (_, index) => index), 0, task, classes, {
    ...options,
    importance,
  });
  return {
    predict: (point) => predictTree(tree, point),
    importance: normalize(importance),
    parameters: options,
  };
}

function fitForestModel(
  X: number[][],
  y: number[],
  task: ModelTask,
  classes: number,
  options: { maxDepth: number; minLeaf: number; trees: number; seed: number }
): Fitted {
  const random = mulberry32(options.seed);
  const width = X[0]?.length ?? 0;
  const subset = Math.max(1, Math.round(Math.sqrt(width)));
  const importance = new Array(width).fill(0);
  const trees: TreeNode[] = [];
  for (let tree = 0; tree < options.trees; tree++) {
    const features = shuffled(width, random).slice(0, subset);
    const sample = Array.from({ length: X.length }, () => Math.floor(random() * X.length));
    const local = new Array(width).fill(0);
    const built = buildTree(X, y, sample, 0, task, classes, {
      maxDepth: options.maxDepth,
      minLeaf: options.minLeaf,
      importance: local,
    });
    trees.push(built);
    local.forEach((value, feature) => (importance[feature] += value));
  }
  return {
    predict: (point) => {
      const sums = new Array(task === 'regression' ? 1 : classes).fill(0);
      for (const tree of trees) {
        const value = predictTree(tree, point);
        value.forEach((entry, index) => (sums[index] += entry));
      }
      return sums.map((value) => value / trees.length);
    },
    importance: normalize(importance),
    parameters: { trees: options.trees, maxDepth: options.maxDepth, minLeaf: options.minLeaf },
  };
}

function fitModel(
  algorithm: ModelAlgorithm,
  task: ModelTask,
  X: number[][],
  y: number[],
  classes: number,
  seed: number
): Fitted {
  if (task === 'regression') {
    if (algorithm === 'tree') return fitTreeModel(X, y, task, classes, { maxDepth: 6, minLeaf: 5 });
    if (algorithm === 'forest') return fitForestModel(X, y, task, classes, { maxDepth: 5, minLeaf: 5, trees: 24, seed });
    return fitLinear(X, y);
  }
  if (algorithm === 'logistic') return fitSoftmax(X, y, classes);
  if (algorithm === 'tree') return fitTreeModel(X, y, task, classes, { maxDepth: 6, minLeaf: 5 });
  return fitForestModel(X, y, task, classes, { maxDepth: 5, minLeaf: 5, trees: 24, seed });
}

function regressionMetrics(actual: number[], predicted: number[]): ModelMetrics {
  const n = actual.length;
  if (!n) return { n, rmse: null, mae: null, r2: null, accuracy: null, macroF1: null, logLoss: null };
  let sq = 0;
  let abs = 0;
  const average = mean(actual);
  let variance = 0;
  for (let index = 0; index < n; index++) {
    const error = actual[index] - predicted[index];
    sq += error * error;
    abs += Math.abs(error);
    variance += (actual[index] - average) ** 2;
  }
  return {
    n,
    rmse: Math.sqrt(sq / n),
    mae: abs / n,
    r2: variance > 0 ? 1 - sq / variance : sq === 0 ? 1 : 0,
    accuracy: null,
    macroF1: null,
    logLoss: null,
  };
}

function classificationMetrics(actual: number[], probabilities: number[][], classes: string[]): {
  metrics: ModelMetrics;
  confusionMatrix: number[][];
  perClass: ClassMetric[];
} {
  const k = classes.length;
  const n = actual.length;
  const matrix = Array.from({ length: k }, () => new Array(k).fill(0));
  let logLoss = 0;
  for (let index = 0; index < n; index++) {
    const predicted = probabilities[index].indexOf(Math.max(...probabilities[index]));
    matrix[actual[index]][predicted] += 1;
    const probability = Math.max(1e-6, Math.min(1 - 1e-6, probabilities[index][actual[index]] ?? 0));
    logLoss -= Math.log(probability);
  }
  const perClass = classes.map((label, klass) => {
    const tp = matrix[klass][klass];
    const support = matrix[klass].reduce((sum, value) => sum + value, 0);
    const predicted = matrix.reduce((sum, row) => sum + row[klass], 0);
    const precision = predicted ? tp / predicted : 0;
    const recall = support ? tp / support : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return { label, support, precision, recall, f1 };
  });
  const correct = matrix.reduce((sum, row, index) => sum + row[index], 0);
  return {
    metrics: {
      n,
      rmse: null,
      mae: null,
      r2: null,
      accuracy: n ? correct / n : null,
      macroF1: perClass.length ? perClass.reduce((sum, entry) => sum + entry.f1, 0) / perClass.length : null,
      logLoss: n ? logLoss / n : null,
    },
    confusionMatrix: matrix,
    perClass,
  };
}

function score(
  task: ModelTask,
  matrix: Matrix,
  predictions: number[][],
  indices: number[]
): { metrics: ModelMetrics; confusionMatrix: number[][]; perClass: ClassMetric[]; rows: ModelPrediction[] } {
  const actual = indices.map((index) => matrix.y[index]);
  const probs = indices.map((_, position) => predictions[position]);
  const predicted =
    task === 'regression'
      ? probs.map((entry) => entry[0])
      : probs.map((entry) => entry.indexOf(Math.max(...entry)));
  const scored =
    task === 'regression'
      ? { metrics: regressionMetrics(actual, predicted), confusionMatrix: [], perClass: [] }
      : classificationMetrics(actual, probs, matrix.classLabels);
  const rows = indices.map((index, position) => ({
    rowId: matrix.rowIds[index],
    actual: matrix.y[index],
    actualLabel: matrix.labels[index],
    predicted: predicted[position],
    predictedLabel:
      task === 'regression' ? String(Number(predicted[position].toFixed(4))) : matrix.classLabels[predicted[position]] ?? '',
    probabilities: task === 'classification' ? probs[position] : null,
  }));
  return { ...scored, rows };
}

export function fitModelDev(rows: Row[], options: ModelDevOptions): ModelDevResult {
  const task = options.task;
  const algorithm: ModelAlgorithm = options.algorithm ?? (task === 'regression' ? 'linear' : 'logistic');
  const features = Array.from(new Set(options.features.filter(Boolean)));
  if (!options.target) throw new Error('Choose an outcome column.');
  if (!features.length) throw new Error('Choose at least one feature.');
  if (features.includes(options.target)) throw new Error('The outcome cannot also be a feature.');
  const matrix = prepare(rows, options);
  const classes = Math.max(2, matrix.classLabels.length);
  if (task === 'regression') {
    const classCount = 1;
    const split = trainTest(matrix.X.length, clamp(options.testFraction ?? 0.25, 0.1, 0.5), options.seed ?? 42);
    const fitted = fitModel(algorithm, task, split.train.map((index) => matrix.X[index]), split.train.map((index) => matrix.y[index]), classCount, options.seed ?? 42);
    const scored = score(
      task,
      matrix,
      split.test.map((index) => fitted.predict(matrix.X[index])),
      split.test
    );
    const folds = foldsFor(matrix.X.length, options.folds ?? 5, options.seed ?? 42).map((test, index) => {
      const testSet = new Set(test);
      const train = matrix.X.map((_, rowIndex) => rowIndex).filter((rowIndex) => !testSet.has(rowIndex));
      const fold = fitModel(algorithm, task, train.map((rowIndex) => matrix.X[rowIndex]), train.map((rowIndex) => matrix.y[rowIndex]), classCount, (options.seed ?? 42) + index + 1);
      const foldScore = score(
        task,
        matrix,
        test.map((rowIndex) => fold.predict(matrix.X[rowIndex])),
        test
      );
      return {
        fold: index + 1,
        trainN: train.length,
        testN: test.length,
        metrics: foldScore.metrics,
        confusionMatrix: [],
        perClass: [],
        predictions: foldScore.rows,
      };
    });
    const foldValues = folds.map((fold) => fold.metrics.rmse ?? 0);
    const scoreRow = (inputs: Record<string, number>, date?: string): ModelScore => {
      const values = features.map((name) => Number(inputs[name]));
      if (values.some((value) => !Number.isFinite(value))) throw new Error('Fill every feature with a number.');
      if (matrix.featureNames.length > features.length) {
        const time = parseDate(date);
        if (!Number.isFinite(time)) throw new Error('Choose a valid date for the calendar features.');
        values.push(...calendarFeatures(time));
      }
      const point = values.map((value, index) =>
        matrix.sds[index] > 1e-12 ? (value - matrix.means[index]) / matrix.sds[index] : 0
      );
      const prediction = fitted.predict(point)[0];
      return { value: prediction, label: String(Number(prediction.toFixed(4))), probabilities: null };
    };
    return {
      task,
      target: options.target,
      algorithm,
      features,
      modelFeatures: matrix.featureNames,
      classes: [],
      classMode: 'numeric',
      trainN: split.train.length,
      testN: split.test.length,
      rowsUsed: matrix.X.length,
      dateColumn: options.useCalendar ? options.dateColumn ?? null : null,
      calendarFeatures: matrix.featureNames.filter((name) => name.startsWith('Date ')),
      metrics: scored.metrics,
      confusionMatrix: [],
      perClass: [],
      predictions: scored.rows,
      importance: matrix.featureNames
        .map((feature, index) => ({ feature, value: fitted.importance[index] ?? 0 }))
        .sort((a, b) => b.value - a.value),
      folds,
      cvMean: foldValues.length ? mean(foldValues) : null,
      cvSd: foldValues.length > 1 ? stdDev(foldValues) : null,
      cvMetric: 'rmse',
      score: scoreRow,
      recipe: {
        format: 'asteron-model',
        version: 1,
        task,
        target: options.target,
        algorithm,
        features,
        calendarFeatures: matrix.featureNames.filter((name) => name.startsWith('Date ')),
        classes: [],
        seed: options.seed ?? 42,
        dateColumn: options.useCalendar ? options.dateColumn ?? null : null,
        folds: clamp(options.folds ?? 5, 2, 10),
        testFraction: clamp(options.testFraction ?? 0.25, 0.1, 0.5),
      },
    };
  }

  const split = trainTest(matrix.X.length, clamp(options.testFraction ?? 0.25, 0.1, 0.5), options.seed ?? 42);
  const fitted = fitModel(
    algorithm,
    task,
    split.train.map((index) => matrix.X[index]),
    split.train.map((index) => matrix.y[index]),
    classes,
    options.seed ?? 42
  );
  const scored = score(
    task,
    matrix,
    split.test.map((index) => fitted.predict(matrix.X[index])),
    split.test
  );
  const folds = foldsFor(matrix.X.length, options.folds ?? 5, options.seed ?? 42).map((test, index) => {
    const testSet = new Set(test);
    const train = matrix.X.map((_, rowIndex) => rowIndex).filter((rowIndex) => !testSet.has(rowIndex));
    const fold = fitModel(
      algorithm,
      task,
      train.map((rowIndex) => matrix.X[rowIndex]),
      train.map((rowIndex) => matrix.y[rowIndex]),
      classes,
      (options.seed ?? 42) + index + 1
    );
    const foldScore = score(
      task,
      matrix,
      test.map((rowIndex) => fold.predict(matrix.X[rowIndex])),
      test
    );
    return {
      fold: index + 1,
      trainN: train.length,
      testN: test.length,
      metrics: foldScore.metrics,
      confusionMatrix: foldScore.confusionMatrix,
      perClass: foldScore.perClass,
      predictions: foldScore.rows,
    };
  });
  const foldValues = folds.map((fold) => fold.metrics.accuracy ?? 0);
  const scoreRow = (inputs: Record<string, number>, date?: string): ModelScore => {
    const values = features.map((name) => Number(inputs[name]));
    if (values.some((value) => !Number.isFinite(value))) throw new Error('Fill every feature with a number.');
    if (matrix.featureNames.length > features.length) {
      const time = parseDate(date);
      if (!Number.isFinite(time)) throw new Error('Choose a valid date for the calendar features.');
      values.push(...calendarFeatures(time));
    }
    const point = values.map((value, index) =>
      matrix.sds[index] > 1e-12 ? (value - matrix.means[index]) / matrix.sds[index] : 0
    );
    const probabilities = fitted.predict(point);
    const index = probabilities.indexOf(Math.max(...probabilities));
    return { value: index, label: matrix.classLabels[index] ?? '', probabilities };
  };
  return {
    task,
    target: options.target,
    algorithm,
    features,
    modelFeatures: matrix.featureNames,
    classes: matrix.classLabels,
    classMode: 'categorical',
    trainN: split.train.length,
    testN: split.test.length,
    rowsUsed: matrix.X.length,
    dateColumn: options.useCalendar ? options.dateColumn ?? null : null,
    calendarFeatures: matrix.featureNames.filter((name) => name.startsWith('Date ')),
    metrics: scored.metrics,
    confusionMatrix: scored.confusionMatrix,
    perClass: scored.perClass,
    predictions: scored.rows,
    importance: matrix.featureNames
      .map((feature, index) => ({ feature, value: fitted.importance[index] ?? 0 }))
      .sort((a, b) => b.value - a.value),
    folds,
    cvMean: foldValues.length ? mean(foldValues) : null,
    cvSd: foldValues.length > 1 ? stdDev(foldValues) : null,
    cvMetric: 'accuracy',
    score: scoreRow,
    recipe: {
      format: 'asteron-model',
      version: 1,
      task,
      target: options.target,
      algorithm,
      features,
      calendarFeatures: matrix.featureNames.filter((name) => name.startsWith('Date ')),
      classes: matrix.classLabels,
      seed: options.seed ?? 42,
      dateColumn: options.useCalendar ? options.dateColumn ?? null : null,
      folds: clamp(options.folds ?? 5, 2, 10),
      testFraction: clamp(options.testFraction ?? 0.25, 0.1, 0.5),
    },
  };
}

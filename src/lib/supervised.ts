import type { Row } from './types';
import { mean, stdDev } from './stats';

/**
 * Supervised machine learning for the Statistics panel.
 *
 * A single deterministic train/test split feeds every model so comparisons are
 * fair. Regression covers ordinary least squares, CART, random forest, gradient
 * boosting, linear epsilon-SVR and a one-hidden-layer MLP. Classification
 * covers logistic regression, CART, random forest, gradient boosting, a linear
 * hinge SVM and the same MLP with a sigmoid output. Everything is seeded and
 * local; no rows leave the workspace.
 */

export type SupervisedTask = 'regression' | 'classification';
export type SupervisedAlgorithm = 'linear' | 'logistic' | 'tree' | 'forest' | 'boosting' | 'svm' | 'mlp';

export type SupervisedOptions = {
  task?: SupervisedTask;
  target: string;
  features: string[];
  threshold?: number | null;
  algorithm?: SupervisedAlgorithm;
  testFraction?: number;
  splitMode?: 'random' | 'chronological';
  dateColumn?: string;
  algorithms?: SupervisedAlgorithm[];
  seed?: number;
  maxDepth?: number;
  minLeaf?: number;
  trees?: number;
  rounds?: number;
  learningRate?: number;
  epochs?: number;
  hidden?: number;
  c?: number;
  epsilon?: number;
};

export type SupervisedMetrics = {
  n: number;
  rmse: number | null;
  mae: number | null;
  r2: number | null;
  mape: number | null;
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  auc: number | null;
};

export type Confusion = { tp: number; fp: number; tn: number; fn: number };

export type FeatureRank = { feature: string; correlation: number };

export type TestPrediction = {
  rowId: number;
  date?: string | null;
  actual: number;
  predicted: number;
  probability: number | null;
  predictedLabel: number | null;
};

export type SupervisedModel = {
  algorithm: SupervisedAlgorithm;
  label: string;
  predict: (values: Record<string, number>) => number;
  metrics: SupervisedMetrics;
  confusion: Confusion;
  importance: { feature: string; value: number }[];
  parameters: Record<string, string | number>;
  predictions: TestPrediction[];
};

export type SupervisedRun = {
  task: SupervisedTask;
  target: string;
  threshold: number | null;
  features: string[];
  trainN: number;
  testN: number;
  rowsUsed: number;
  means: number[];
  splitMode: 'random' | 'chronological';
  dateColumn: string | null;
  splitSeed: number;
  ranking: FeatureRank[];
  models: SupervisedModel[];
  bestAlgorithm: SupervisedAlgorithm | null;
  bestMetric: number | null;
  selected: SupervisedModel | null;
};

type MatrixData = {
  X: number[][];
  y: number[];
  rowIds: number[];
  means: number[];
  sds: number[];
  dates: (string | null)[];
  dateTimes: number[];
};
type InternalModel = {
  predict: (point: number[]) => number;
  importance: number[];
  parameters: Record<string, string | number>;
};

const ALGORITHM_LABELS: Record<SupervisedAlgorithm, string> = {
  linear: 'Linear regression',
  logistic: 'Logistic regression',
  tree: 'Decision tree',
  forest: 'Random forest',
  boosting: 'Gradient boosting',
  svm: 'Support vector machine',
  mlp: 'Neural network',
};

const REGRESSION_ALGORITHMS: SupervisedAlgorithm[] = ['linear', 'tree', 'forest', 'boosting', 'svm', 'mlp'];
const CLASSIFICATION_ALGORITHMS: SupervisedAlgorithm[] = ['logistic', 'tree', 'forest', 'boosting', 'svm', 'mlp'];

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const dot = (a: number[], b: number[]) => a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
const sigmoid = (value: number) => 1 / (1 + Math.exp(-clamp(value, -35, 35)));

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

function normalized(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + Math.abs(value), 0);
  return total > 0 ? values.map((value) => Math.abs(value) / total) : values.map(() => 0);
}

function correlation(a: number[], b: number[]): number {
  if (a.length < 2) return 0;
  const meanA = mean(a);
  const meanB = mean(b);
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let index = 0; index < a.length; index++) {
    covariance += (a[index] - meanA) * (b[index] - meanB);
    varianceA += (a[index] - meanA) ** 2;
    varianceB += (b[index] - meanB) ** 2;
  }
  const denominator = Math.sqrt(varianceA * varianceB);
  return denominator > 0 ? covariance / denominator : 0;
}

function solveLinearSystem(matrix: number[][], vector: number[]): number[] {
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
      if (factor === 0) continue;
      for (let index = column; index <= size; index++) augmented[row][index] -= factor * augmented[column][index];
    }
  }
  return augmented.map((row) => row[size]);
}

/** Correlation of each feature with a numeric target or a thresholded binary target. */
export function rankFeatures(
  rows: Row[],
  target: string,
  features: string[],
  task: SupervisedTask = 'regression',
  threshold = 0
): FeatureRank[] {
  const usable = rows.filter((row) => {
    const value = Number(row[target]);
    if (row[target] === null || row[target] === undefined || row[target] === '' || !Number.isFinite(value)) return false;
    return features.every((feature) => {
      const raw = row[feature];
      return raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw));
    });
  });
  return features
    .map((feature) => {
      const values = usable.map((row) => Number(row[feature]));
      const outcomes = usable.map((row) => {
        const value = Number(row[target]);
        return task === 'classification' ? (value > threshold ? 1 : 0) : value;
      });
      return { feature, correlation: correlation(values, outcomes) };
    })
    .sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));
}

function prepare(
  rows: Row[],
  target: string,
  features: string[],
  task: SupervisedTask,
  threshold: number,
  dateColumn?: string,
  requiredDates = false
): MatrixData {
  const raw: number[][] = [];
  const outcomes: number[] = [];
  const rowIds: number[] = [];
  const dates: (string | null)[] = [];
  const dateTimes: number[] = [];
  rows.forEach((row, index) => {
    const rawTarget = row[target];
    if (rawTarget === null || rawTarget === undefined || rawTarget === '') return;
    const targetValue = Number(rawTarget);
    if (!Number.isFinite(targetValue)) return;
    const values: number[] = [];
    for (const feature of features) {
      const rawFeature = row[feature];
      if (rawFeature === null || rawFeature === undefined || rawFeature === '') return;
      const value = Number(rawFeature);
      if (!Number.isFinite(value)) return;
      values.push(value);
    }
    let dateLabel: string | null = null;
    let dateTime = Number.NaN;
    if (dateColumn) {
      const rawDate = row[dateColumn];
      if (rawDate !== null && rawDate !== undefined && rawDate !== '') {
        dateLabel = String(rawDate);
        dateTime = Date.parse(dateLabel);
      }
      if (requiredDates && !Number.isFinite(dateTime)) return;
    }
    raw.push(values);
    outcomes.push(task === 'classification' ? (targetValue > threshold ? 1 : 0) : targetValue);
    const id = Number(row.__id);
    rowIds.push(Number.isFinite(id) ? id : index);
    dates.push(dateLabel);
    dateTimes.push(dateTime);
  });
  const means = features.map((_, column) => mean(raw.map((row) => row[column])));
  const sds = features.map((_, column) => stdDev(raw.map((row) => row[column])));
  return {
    X: raw.map((row) => row.map((value, column) => (sds[column] > 1e-12 ? (value - means[column]) / sds[column] : 0))),
    y: outcomes,
    rowIds,
    means,
    sds,
    dates,
    dateTimes,
  };
}

function split(length: number, testFraction: number, seed: number): { train: number[]; test: number[] } {
  const order = shuffled(length, mulberry32(seed));
  const testSize = clamp(Math.round(length * testFraction), 1, Math.max(1, length - 1));
  return { test: order.slice(0, testSize), train: order.slice(testSize) };
}

function chronologicalSplit(times: number[], testFraction: number): { train: number[]; test: number[] } {
  const ordered = times
    .map((time, index) => ({ time, index }))
    .sort((a, b) => a.time - b.time || a.index - b.index);
  const testSize = clamp(Math.round(times.length * testFraction), 1, Math.max(1, times.length - 1));
  return {
    train: ordered.slice(0, ordered.length - testSize).map((entry) => entry.index),
    test: ordered.slice(ordered.length - testSize).map((entry) => entry.index),
  };
}

function regressionMetrics(actual: number[], predicted: number[]): SupervisedMetrics {
  const n = actual.length;
  if (!n) return { n, rmse: null, mae: null, r2: null, mape: null, accuracy: null, precision: null, recall: null, f1: null, auc: null };
  let sq = 0;
  let abs = 0;
  let mape = 0;
  let mapeCount = 0;
  const average = mean(actual);
  let variance = 0;
  for (let index = 0; index < n; index++) {
    const error = actual[index] - predicted[index];
    sq += error * error;
    abs += Math.abs(error);
    variance += (actual[index] - average) ** 2;
    if (Math.abs(actual[index]) > 1e-12) {
      mape += Math.abs(error / actual[index]);
      mapeCount++;
    }
  }
  return {
    n,
    rmse: Math.sqrt(sq / n),
    mae: abs / n,
    r2: variance > 0 ? 1 - sq / variance : sq === 0 ? 1 : 0,
    mape: mapeCount ? (mape / mapeCount) * 100 : null,
    accuracy: null,
    precision: null,
    recall: null,
    f1: null,
    auc: null,
  };
}

function classificationMetrics(actual: number[], probabilities: number[]): { metrics: SupervisedMetrics; confusion: Confusion } {
  const n = actual.length;
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let index = 0; index < n; index++) {
    const prediction = probabilities[index] >= 0.5 ? 1 : 0;
    if (actual[index] === 1 && prediction === 1) tp++;
    else if (actual[index] === 0 && prediction === 1) fp++;
    else if (actual[index] === 0 && prediction === 0) tn++;
    else fn++;
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const positives = actual.filter((value) => value === 1).length;
  let auc: number | null = null;
  if (positives > 0 && positives < n) {
    let wins = 0;
    let pairs = 0;
    for (let first = 0; first < n; first++) {
      if (actual[first] !== 1) continue;
      for (let second = 0; second < n; second++) {
        if (actual[second] !== 0) continue;
        pairs++;
        if (probabilities[first] > probabilities[second]) wins++;
        else if (probabilities[first] === probabilities[second]) wins += 0.5;
      }
    }
    auc = pairs ? wins / pairs : null;
  }
  return {
    metrics: {
      n,
      rmse: null,
      mae: null,
      r2: null,
      mape: null,
      accuracy: n ? (tp + tn) / n : null,
      precision,
      recall,
      f1: precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0,
      auc,
    },
    confusion: { tp, fp, tn, fn },
  };
}

type BranchNode = { leaf: false; feature: number; threshold: number; left: TreeNode; right: TreeNode; value: number; n: number };
type TreeNode = { leaf: true; value: number; n: number } | BranchNode;

function treeImpurity(values: number[], task: SupervisedTask): number {
  if (!values.length) return 0;
  if (task === 'regression') {
    const average = mean(values);
    return values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length;
  }
  const probability = values.reduce((sum, value) => sum + value, 0) / values.length;
  return 2 * probability * (1 - probability);
}

function buildTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  task: SupervisedTask,
  options: { maxDepth: number; minLeaf: number; features: number[]; importance: number[] }
): TreeNode {
  const values = indices.map((index) => y[index]);
  const value = mean(values);
  if (depth >= options.maxDepth || indices.length < options.minLeaf * 2) {
    return { leaf: true, value, n: indices.length };
  }
  const parent = treeImpurity(values, task);
  if (parent <= 1e-12) return { leaf: true, value, n: indices.length };

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];
  for (const feature of options.features) {
    const sorted = Array.from(new Set(indices.map((index) => X[index][feature]).filter(Number.isFinite))).sort(
      (a, b) => a - b
    );
    if (sorted.length < 2) continue;
    const candidates = new Set<number>();
    const steps = Math.min(16, sorted.length - 1);
    for (let step = 1; step <= steps; step++) {
      const slot = Math.round((step * (sorted.length - 1)) / steps);
      if (slot > 0 && slot < sorted.length) candidates.add((sorted[slot - 1] + sorted[slot]) / 2);
    }
    for (const threshold of candidates) {
      const left: number[] = [];
      const right: number[] = [];
      for (const index of indices) {
        if (X[index][feature] <= threshold) left.push(index);
        else right.push(index);
      }
      if (left.length < options.minLeaf || right.length < options.minLeaf) continue;
      const gain =
        parent -
        (left.length / indices.length) * treeImpurity(left.map((index) => y[index]), task) -
        (right.length / indices.length) * treeImpurity(right.map((index) => y[index]), task);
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
    left: buildTree(X, y, bestLeft, depth + 1, task, options),
    right: buildTree(X, y, bestRight, depth + 1, task, options),
  };
}

function treePredict(node: TreeNode, point: number[]): number {
  let current = node;
  while (true) {
    if (current.leaf) return current.value;
    const branch = current as BranchNode;
    current = point[branch.feature] <= branch.threshold ? branch.left : branch.right;
  }
}

function fitTree(
  X: number[][],
  y: number[],
  task: SupervisedTask,
  options: { maxDepth: number; minLeaf: number; features: number[]; sample?: number[] }
): InternalModel {
  const indices = options.sample ?? Array.from({ length: X.length }, (_, index) => index);
  const importance = new Array(X[0]?.length ?? 0).fill(0);
  const features = options.features;
  const tree = buildTree(X, y, indices, 0, task, {
    maxDepth: options.maxDepth,
    minLeaf: options.minLeaf,
    features,
    importance,
  });
  return {
    predict: (point) => treePredict(tree, point),
    importance: normalized(importance),
    parameters: { maxDepth: options.maxDepth, minLeaf: options.minLeaf },
  };
}

function fitForest(
  X: number[][],
  y: number[],
  task: SupervisedTask,
  options: { maxDepth: number; minLeaf: number; trees: number; seed: number }
): InternalModel {
  const random = mulberry32(options.seed);
  const width = X[0]?.length ?? 0;
  const subsetSize = Math.max(1, Math.round(Math.sqrt(width)));
  const trees: TreeNode[] = [];
  const importance = new Array(width).fill(0);
  for (let index = 0; index < options.trees; index++) {
    const features = shuffled(width, random).slice(0, subsetSize);
    const sample = Array.from({ length: X.length }, () => Math.floor(random() * X.length));
    const local = new Array(width).fill(0);
    trees.push(
      buildTree(X, y, sample, 0, task, {
        maxDepth: options.maxDepth,
        minLeaf: options.minLeaf,
        features,
        importance: local,
      })
    );
    local.forEach((value, feature) => (importance[feature] += value));
  }
  return {
    predict: (point) => trees.reduce((sum, tree) => sum + treePredict(tree, point), 0) / trees.length,
    importance: normalized(importance),
    parameters: { trees: options.trees, maxDepth: options.maxDepth, minLeaf: options.minLeaf },
  };
}

function fitBoosting(
  X: number[][],
  y: number[],
  task: SupervisedTask,
  options: { rounds: number; learningRate: number; maxDepth: number; minLeaf: number }
): InternalModel {
  const width = X[0]?.length ?? 0;
  const features = Array.from({ length: width }, (_, index) => index);
  const trees: TreeNode[] = [];
  const importance = new Array(width).fill(0);
  if (task === 'regression') {
    const base = mean(y);
    const predictions = y.map(() => base);
    for (let round = 0; round < options.rounds; round++) {
      const residual = y.map((value, index) => value - predictions[index]);
      const tree = buildTree(
        X,
        residual,
        Array.from({ length: X.length }, (_, index) => index),
        0,
        'regression',
        { maxDepth: options.maxDepth, minLeaf: options.minLeaf, features, importance }
      );
      trees.push(tree);
      for (let index = 0; index < X.length; index++) predictions[index] += options.learningRate * treePredict(tree, X[index]);
    }
    return {
      predict: (point) => base + trees.reduce((sum, tree) => sum + options.learningRate * treePredict(tree, point), 0),
      importance: normalized(importance),
      parameters: { rounds: options.rounds, learningRate: options.learningRate, maxDepth: options.maxDepth },
    };
  }
  const prior = clamp(mean(y), 0.01, 0.99);
  let base = Math.log(prior / (1 - prior));
  const raw = y.map(() => base);
  for (let round = 0; round < options.rounds; round++) {
    const residual = y.map((value, index) => value - sigmoid(raw[index]));
    const tree = buildTree(
      X,
      residual,
      Array.from({ length: X.length }, (_, index) => index),
      0,
      'regression',
      { maxDepth: options.maxDepth, minLeaf: options.minLeaf, features, importance }
    );
    trees.push(tree);
    for (let index = 0; index < X.length; index++) raw[index] += options.learningRate * treePredict(tree, X[index]);
  }
  return {
    predict: (point) => sigmoid(base + trees.reduce((sum, tree) => sum + options.learningRate * treePredict(tree, point), 0)),
    importance: normalized(importance),
    parameters: { rounds: options.rounds, learningRate: options.learningRate, maxDepth: options.maxDepth },
  };
}

function fitLinear(X: number[][], y: number[]): InternalModel {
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
  const coefficients = solveLinearSystem(xtx, xty);
  const beta = coefficients.slice(1);
  return {
    predict: (point) => coefficients[0] + dot(beta, point),
    importance: normalized(beta),
    parameters: { ridge: 1e-8 },
  };
}

function fitLogistic(X: number[][], y: number[]): InternalModel {
  const width = X[0]?.length ?? 0;
  const weights = new Array(width).fill(0);
  let bias = 0;
  const rate = 0.1;
  for (let epoch = 0; epoch < 400; epoch++) {
    const gradient = new Array(width).fill(0);
    let biasGradient = 0;
    for (let row = 0; row < X.length; row++) {
      const error = sigmoid(dot(weights, X[row]) + bias) - y[row];
      biasGradient += error;
      for (let column = 0; column < width; column++) gradient[column] += error * X[row][column];
    }
    for (let column = 0; column < width; column++) weights[column] -= rate * (gradient[column] / X.length + 1e-4 * weights[column]);
    bias -= rate * biasGradient / X.length;
  }
  return {
    predict: (point) => sigmoid(dot(weights, point) + bias),
    importance: normalized(weights),
    parameters: { epochs: 400, learningRate: rate, l2: 0.0001 },
  };
}

function fitSvm(X: number[][], y: number[], task: SupervisedTask, c: number, epsilon: number): InternalModel {
  const width = X[0]?.length ?? 0;
  const weights = new Array(width).fill(0);
  let bias = 0;
  if (task === 'classification') {
    const signs = y.map((value) => (value === 1 ? 1 : -1));
    const rate = 0.05;
    const lambda = 1 / Math.max(1, c * X.length);
    const random = mulberry32(17);
    for (let epoch = 0; epoch < 220; epoch++) {
      for (const row of shuffled(X.length, random)) {
        const margin = signs[row] * (dot(weights, X[row]) + bias);
        if (margin < 1) {
          for (let column = 0; column < width; column++) weights[column] += rate * (signs[row] * X[row][column] - lambda * weights[column]);
          bias += rate * signs[row];
        } else {
          for (let column = 0; column < width; column++) weights[column] -= rate * lambda * weights[column];
        }
      }
    }
    return {
      predict: (point) => sigmoid(dot(weights, point) + bias),
      importance: normalized(weights),
      parameters: { c, epochs: 220, learningRate: 0.05 },
    };
  }
  const centre = mean(y);
  const spread = stdDev(y) || 1;
  const scaled = y.map((value) => (value - centre) / spread);
  const rate = 0.01;
  for (let epoch = 0; epoch < 160; epoch++) {
    for (let row = 0; row < X.length; row++) {
      const prediction = dot(weights, X[row]) + bias;
      const error = scaled[row] - prediction;
      if (error > epsilon) {
        for (let column = 0; column < width; column++) weights[column] += rate * (X[row][column] - 0.01 * weights[column]);
        bias += rate;
      } else if (error < -epsilon) {
        for (let column = 0; column < width; column++) weights[column] += rate * (-X[row][column] - 0.01 * weights[column]);
        bias -= rate;
      } else {
        for (let column = 0; column < width; column++) weights[column] -= rate * 0.01 * weights[column];
      }
    }
  }
  return {
    predict: (point) => centre + spread * (dot(weights, point) + bias),
    importance: normalized(weights),
    parameters: { c, epsilon, epochs: 160, learningRate: 0.01 },
  };
}

function fitMlp(
  X: number[][],
  y: number[],
  task: SupervisedTask,
  hidden: number,
  epochs: number,
  learningRate: number,
  seed: number
): InternalModel {
  const width = X[0]?.length ?? 0;
  const random = mulberry32(seed);
  const scale = (limit: number) => (random() * 2 - 1) * limit;
  const w1 = Array.from({ length: hidden }, () => Array.from({ length: width }, () => scale(0.5)));
  const b1 = new Array(hidden).fill(0);
  const w2 = Array.from({ length: hidden }, () => scale(0.5));
  let b2 = 0;
  const centre = task === 'regression' ? mean(y) : 0;
  const spread = task === 'regression' ? stdDev(y) || 1 : 1;
  const scaled = task === 'regression' ? y.map((value) => (value - centre) / spread) : y;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW1 = Array.from({ length: hidden }, () => new Array(width).fill(0));
    const gradB1 = new Array(hidden).fill(0);
    const gradW2 = new Array(hidden).fill(0);
    let gradB2 = 0;
    for (let row = 0; row < X.length; row++) {
      const hiddenValues = w1.map((weights, unit) => Math.tanh(dot(weights, X[row]) + b1[unit]));
      const output = task === 'regression' ? dot(w2, hiddenValues) + b2 : sigmoid(dot(w2, hiddenValues) + b2);
      const delta = task === 'regression' ? (2 * (output - scaled[row])) / X.length : (output - y[row]) / X.length;
      for (let unit = 0; unit < hidden; unit++) {
        gradW2[unit] += delta * hiddenValues[unit];
        const hiddenDelta = delta * w2[unit] * (1 - hiddenValues[unit] ** 2);
        gradB1[unit] += hiddenDelta;
        for (let column = 0; column < width; column++) gradW1[unit][column] += hiddenDelta * X[row][column];
      }
      gradB2 += delta;
    }
    for (let unit = 0; unit < hidden; unit++) {
      w2[unit] -= learningRate * gradW2[unit];
      b1[unit] -= learningRate * gradB1[unit];
      for (let column = 0; column < width; column++) w1[unit][column] -= learningRate * gradW1[unit][column];
    }
    b2 -= learningRate * gradB2;
  }
  return {
    predict: (point) => {
      const hiddenValues = w1.map((weights, unit) => Math.tanh(dot(weights, point) + b1[unit]));
      const output = dot(w2, hiddenValues) + b2;
      return task === 'regression' ? centre + spread * output : sigmoid(output);
    },
    importance: normalized(
      Array.from({ length: width }, (_, column) =>
        w1.reduce((sum, weights) => sum + Math.abs(weights[column]), 0)
      )
    ),
    parameters: { hidden, epochs, learningRate, seed },
  };
}

function modelFactory(
  algorithm: SupervisedAlgorithm,
  task: SupervisedTask,
  X: number[][],
  y: number[],
  options: Required<Pick<SupervisedOptions, 'seed'>> & SupervisedOptions
): InternalModel {
  switch (algorithm) {
    case 'linear':
      return fitLinear(X, y);
    case 'logistic':
      return fitLogistic(X, y);
    case 'tree':
      return fitTree(X, y, task, {
        maxDepth: options.maxDepth ?? 6,
        minLeaf: options.minLeaf ?? 5,
        features: Array.from({ length: X[0]?.length ?? 0 }, (_, index) => index),
      });
    case 'forest':
      return fitForest(X, y, task, {
        maxDepth: options.maxDepth ?? 5,
        minLeaf: options.minLeaf ?? 5,
        trees: options.trees ?? 32,
        seed: options.seed,
      });
    case 'boosting':
      return fitBoosting(X, y, task, {
        rounds: options.rounds ?? 30,
        learningRate: options.learningRate ?? 0.1,
        maxDepth: options.maxDepth ?? 3,
        minLeaf: options.minLeaf ?? 5,
      });
    case 'svm':
      return fitSvm(X, y, task, options.c ?? 1, options.epsilon ?? 0.1);
    default:
      return fitMlp(X, y, task, options.hidden ?? 8, options.epochs ?? 160, options.learningRate ?? 0.05, options.seed);
  }
}

/** Train every applicable model on one split and score the held-out rows. */
export function fitSupervised(rows: Row[], options: SupervisedOptions): SupervisedRun {
  const task = options.task ?? 'regression';
  const target = options.target;
  const features = Array.from(new Set(options.features.filter(Boolean)));
  if (!target) throw new Error('Choose an outcome column.');
  if (features.length < 1) throw new Error('Choose at least one feature.');
  if (features.includes(target)) throw new Error('The outcome cannot also be a feature.');
  const rawTarget = rows
    .map((row) => (row[target] === null || row[target] === undefined || row[target] === '' ? NaN : Number(row[target])))
    .filter(Number.isFinite);
  if (!rawTarget.length) throw new Error('The outcome has no numeric values.');
  const threshold =
    task === 'classification'
      ? Number.isFinite(options.threshold ?? NaN)
        ? Number(options.threshold)
        : mean(rawTarget)
      : null;
  const splitMode = options.splitMode ?? 'random';
  const dateColumn = options.dateColumn?.trim() || null;
  if (splitMode === 'chronological' && !dateColumn) {
    throw new Error('Choose a date column for a chronological holdout.');
  }
  const data = prepare(rows, target, features, task, threshold ?? 0, dateColumn ?? undefined, splitMode === 'chronological');
  if (data.X.length < 4) throw new Error('Need at least four complete rows to train and test a model.');
  if (task === 'classification') {
    const positives = data.y.filter((value) => value === 1).length;
    if (positives === 0 || positives === data.y.length) {
      throw new Error('The classification threshold leaves only one class.');
    }
  }
  const testFraction = clamp(options.testFraction ?? 0.3, 0.1, 0.5);
  const splitIndices =
    splitMode === 'chronological'
      ? chronologicalSplit(data.dateTimes, testFraction)
      : split(data.X.length, testFraction, options.seed ?? 42);
  const trainX = splitIndices.train.map((index) => data.X[index]);
  const trainY = splitIndices.train.map((index) => data.y[index]);
  const testX = splitIndices.test.map((index) => data.X[index]);
  const testY = splitIndices.test.map((index) => data.y[index]);
  if (trainX.length < 2 || testX.length < 1) throw new Error('The split is too small to train and test.');
  if (task === 'classification') {
    const trainPositives = trainY.filter((value) => value === 1).length;
    if (trainPositives === 0 || trainPositives === trainY.length) {
      throw new Error('The training split leaves only one class; change the threshold or seed.');
    }
  }
  const algorithms = task === 'regression' ? REGRESSION_ALGORITHMS : CLASSIFICATION_ALGORITHMS;
  const requested = (options.algorithms ?? []).filter((algorithm) => algorithms.includes(algorithm));
  const activeAlgorithms = requested.length ? requested : algorithms;
  const models: SupervisedModel[] = activeAlgorithms.map((algorithm) => {
    const fitted = modelFactory(algorithm, task, trainX, trainY, { ...options, seed: options.seed ?? 42 });
    const scores = testX.map((point) => fitted.predict(point));
    const predictionValues = scores.map((score) => (task === 'classification' ? (score >= 0.5 ? 1 : 0) : score));
    const scored =
      task === 'classification'
        ? classificationMetrics(testY, scores)
        : { metrics: regressionMetrics(testY, scores), confusion: { tp: 0, fp: 0, tn: 0, fn: 0 } };
    return {
      algorithm,
      label: ALGORITHM_LABELS[algorithm],
      predict: (values) => {
        const point = features.map((feature, column) =>
          data.sds[column] > 1e-12 ? (Number(values[feature] ?? data.means[column]) - data.means[column]) / data.sds[column] : 0
        );
        return fitted.predict(point);
      },
      metrics: scored.metrics,
      confusion: scored.confusion,
      importance: features
        .map((feature, index) => ({ feature, value: fitted.importance[index] ?? 0 }))
        .sort((a, b) => b.value - a.value),
      parameters: fitted.parameters,
      predictions: testY.map((actual, index) => ({
        rowId: data.rowIds[splitIndices.test[index]],
        date: data.dates[splitIndices.test[index]] ?? null,
        actual,
        predicted: predictionValues[index],
        probability: task === 'classification' ? scores[index] : null,
        predictedLabel: task === 'classification' ? predictionValues[index] : null,
      })),
    };
  });
  const best = models.reduce((winner, model) => {
    if (task === 'regression') {
      return (model.metrics.rmse ?? Infinity) < (winner.metrics.rmse ?? Infinity) ? model : winner;
    }
    const score = (model.metrics.f1 ?? 0) * 1000 + (model.metrics.accuracy ?? 0);
    const winnerScore = (winner.metrics.f1 ?? 0) * 1000 + (winner.metrics.accuracy ?? 0);
    return score > winnerScore ? model : winner;
  });
  const selected = models.find((model) => model.algorithm === (options.algorithm ?? models[0].algorithm)) ?? models[0];
  return {
    task,
    target,
    threshold,
    features,
    trainN: trainX.length,
    testN: testX.length,
    rowsUsed: data.X.length,
    means: data.means,
    splitMode,
    dateColumn,
    splitSeed: options.seed ?? 42,
    ranking: rankFeatures(rows, target, features, task, threshold ?? 0),
    models,
    bestAlgorithm: best.algorithm,
    bestMetric: task === 'regression' ? best.metrics.rmse : best.metrics.f1,
    selected,
  };
}

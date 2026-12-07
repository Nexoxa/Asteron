import { describe, expect, it } from 'vitest';
import { fitSupervised, rankFeatures } from '../src/lib/supervised';
import type { Row } from '../src/lib/types';

function regressionRows(count = 90): Row[] {
  return Array.from({ length: count }, (_, index) => {
    const x1 = (index % 30) - 15;
    const x2 = Math.floor(index / 30) - 1;
    const noise = (((index * 7) % 5) - 2) * 0.02;
    return { x1, x2, y: 3 + 2 * x1 - 1.5 * x2 + noise, __id: index };
  });
}

function classificationRows(count = 96): Row[] {
  return Array.from({ length: count }, (_, index) => {
    const x1 = (index % 24) - 12;
    const x2 = Math.floor(index / 24) - 2;
    return { x1, x2, y: x1 + x2 > 0 ? 1 : 0, __id: index };
  });
}

const options = {
  target: 'y',
  features: ['x1', 'x2'],
  seed: 42,
  trees: 12,
  rounds: 20,
  epochs: 120,
  hidden: 6,
};

describe('feature ranking', () => {
  it('ranks the feature with the strongest target relationship first', () => {
    const rows = regressionRows();
    const ranking = rankFeatures(rows, 'y', ['x1', 'x2']);
    expect(ranking[0].feature).toBe('x1');
    expect(Math.abs(ranking[0].correlation)).toBeGreaterThan(Math.abs(ranking[1].correlation));
  });

  it('uses the binary threshold for classification ranking', () => {
    const rows = classificationRows();
    const ranking = rankFeatures(rows, 'y', ['x1', 'x2'], 'classification', 0.5);
    expect(ranking).toHaveLength(2);
    expect(ranking.every((entry) => Number.isFinite(entry.correlation))).toBe(true);
  });
});

describe('regression models', () => {
  const run = fitSupervised(regressionRows(), { ...options, task: 'regression', testFraction: 0.25 });

  it('trains every regression family on one split', () => {
    expect(run.models.map((model) => model.algorithm)).toEqual(['linear', 'tree', 'forest', 'boosting', 'svm', 'mlp']);
    expect(run.trainN + run.testN).toBe(run.rowsUsed);
    expect(run.models.every((model) => model.predictions.length === run.testN)).toBe(true);
    expect(run.models.every((model) => (model.metrics.rmse ?? Infinity) < 10)).toBe(true);
  });

  it('recovers the exact linear relationship with least squares', () => {
    const linear = run.models.find((model) => model.algorithm === 'linear')!;
    expect(linear.metrics.rmse).toBeLessThan(0.1);
    expect(linear.metrics.r2).toBeGreaterThan(0.99);
    expect(linear.metrics.mae).toBeLessThan(0.1);
  });

  it('compares models and marks a best RMSE', () => {
    expect(run.models).toHaveLength(6);
    expect(run.bestAlgorithm).not.toBeNull();
    expect(run.bestMetric).not.toBeNull();
    const best = run.models.find((model) => model.algorithm === run.bestAlgorithm)!;
    expect(best.metrics.rmse).toBe(run.bestMetric);
  });

  it('makes predictions from raw feature values', () => {
    const linear = run.models.find((model) => model.algorithm === 'linear')!;
    const prediction = linear.predict({ x1: -0.5, x2: 0 });
    expect(prediction).toBeCloseTo(2, 1);
    expect(Number.isFinite(prediction)).toBe(true);
  });

  it('normalizes feature importance for every model', () => {
    for (const model of run.models) {
      const total = model.importance.reduce((sum, entry) => sum + entry.value, 0);
      expect(total).toBeCloseTo(1, 5);
      expect(model.importance.map((entry) => entry.feature)).toEqual(['x1', 'x2']);
    }
  });

  it('is reproducible for the same seed', () => {
    const again = fitSupervised(regressionRows(), { ...options, task: 'regression', testFraction: 0.25 });
    expect(again.models.map((model) => model.metrics.rmse)).toEqual(run.models.map((model) => model.metrics.rmse));
    expect(again.models[0].predictions).toEqual(run.models[0].predictions);
  });
});

describe('classification models', () => {
  const run = fitSupervised(classificationRows(), {
    ...options,
    task: 'classification',
    threshold: 0.5,
    testFraction: 0.25,
  });

  it('trains every classification family and reports probabilities', () => {
    expect(run.models.map((model) => model.algorithm)).toEqual(['logistic', 'tree', 'forest', 'boosting', 'svm', 'mlp']);
    expect(run.models.every((model) => model.predictions.every((entry) => entry.probability !== null))).toBe(true);
    expect(run.models.every((model) => (model.metrics.accuracy ?? 0) > 0.8)).toBe(true);
  });

  it('separates the linearly separable groups', () => {
    const logistic = run.models.find((model) => model.algorithm === 'logistic')!;
    expect(logistic.metrics.accuracy).toBeGreaterThan(0.95);
    expect(logistic.metrics.auc).toBeGreaterThan(0.95);
    expect((logistic.confusion.tp ?? 0) + logistic.confusion.tn).toBeGreaterThan(0);
  });

  it('reports a complete confusion matrix and F1 metric', () => {
    for (const model of run.models) {
      const { tp, fp, tn, fn } = model.confusion;
      expect(tp + fp + tn + fn).toBe(run.testN);
      expect(model.metrics.f1).not.toBeNull();
      expect(model.metrics.accuracy).not.toBeNull();
    }
  });

  it('marks the best classification model by F1 then accuracy', () => {
    const best = run.models.find((model) => model.algorithm === run.bestAlgorithm)!;
    for (const model of run.models) {
      expect((model.metrics.f1 ?? 0) <= (best.metrics.f1 ?? 0)).toBe(true);
    }
    expect(run.bestMetric).toBe(best.metrics.f1);
  });

  it('predicts a probability for a new row', () => {
    const logistic = run.models.find((model) => model.algorithm === 'logistic')!;
    const positive = logistic.predict({ x1: 10, x2: 5 });
    const negative = logistic.predict({ x1: -10, x2: -5 });
    expect(positive).toBeGreaterThan(0.5);
    expect(negative).toBeLessThan(0.5);
  });
});

describe('prediction splits', () => {
  const datedRows: Row[] = Array.from({ length: 24 }, (_, index) => ({
    date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    x: index,
    y: index * 2,
    __id: index,
  }));

  it('holds out the latest rows for a chronological split', () => {
    const run = fitSupervised(datedRows, {
      ...options,
      target: 'y',
      features: ['x'],
      algorithm: 'linear',
      algorithms: ['linear'],
      splitMode: 'chronological',
      dateColumn: 'date',
      testFraction: 0.25,
    });
    expect(run.models).toHaveLength(1);
    expect(run.splitMode).toBe('chronological');
    expect(run.dateColumn).toBe('date');
    expect(run.testN).toBe(6);
    expect(run.selected?.algorithm).toBe('linear');
    expect(run.selected?.predictions.map((entry) => entry.actual)).toEqual([36, 38, 40, 42, 44, 46]);
    expect(run.selected?.predictions.map((entry) => entry.date)).toEqual([
      '2026-01-19', '2026-01-20', '2026-01-21', '2026-01-22', '2026-01-23', '2026-01-24',
    ]);
    expect(run.selected?.metrics.rmse).toBeLessThan(1e-6);
  });

  it('drops undated rows from a chronological split', () => {
    const rows = datedRows.map((row) => ({ ...row }));
    rows[0].date = '';
    const run = fitSupervised(rows, {
      ...options,
      target: 'y',
      features: ['x'],
      algorithms: ['linear'],
      splitMode: 'chronological',
      dateColumn: 'date',
      testFraction: 0.25,
    });
    expect(run.rowsUsed).toBe(23);
    expect(run.testN).toBe(6);
  });

  it('requires a date column for a chronological holdout', () => {
    expect(() =>
      fitSupervised(datedRows, {
        ...options,
        target: 'y',
        features: ['x'],
        splitMode: 'chronological',
      })
    ).toThrow(/date column/);
  });
});

describe('edge cases', () => {
  it('drops incomplete rows before splitting', () => {
    const rows = regressionRows(40);
    rows[0].x1 = null;
    const run = fitSupervised(rows, { ...options, task: 'regression' });
    expect(run.rowsUsed).toBe(39);
    expect(run.trainN + run.testN).toBe(39);
  });

  it('rejects a target used as a feature and one-class thresholds', () => {
    expect(() => fitSupervised(regressionRows(), { target: 'y', features: ['y'] })).toThrow(/cannot also be a feature/);
    expect(() =>
      fitSupervised(classificationRows(), {
        target: 'y',
        features: ['x1'],
        task: 'classification',
        threshold: 2,
      })
    ).toThrow(/only one class/);
  });

  it('rejects empty outcomes and tiny samples', () => {
    expect(() =>
      fitSupervised([{ x1: 1, y: null }], { target: 'y', features: ['x1'] })
    ).toThrow(/no numeric values/);
    expect(() =>
      fitSupervised([{ x1: 1, y: 2 }, { x1: 2, y: 3 }], { target: 'y', features: ['x1'] })
    ).toThrow(/at least four complete rows/);
  });
});

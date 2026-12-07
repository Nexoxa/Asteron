import { describe, expect, it } from 'vitest';
import { fitModelDev } from '../src/lib/modeldev';
import type { Row } from '../src/lib/types';

function classificationRows(): Row[] {
  const rows: Row[] = [];
  for (let index = 0; index < 180; index++) {
    const klass = index % 3;
    const x = klass + (index % 7) / 20;
    const y = (index % 5) / 10;
    rows.push({
      __id: index + 1,
      Grade: ['A', 'B', 'C'][klass],
      Pressure: x,
      Temperature: y,
      Date: `2026-0${(index % 9) + 1}-1${index % 9}`,
    });
  }
  return rows;
}

function regressionRows(): Row[] {
  return Array.from({ length: 120 }, (_, index) => ({
    __id: index + 1,
    Hours: index / 10,
    Output: 2 * (index / 10) + 1 + (index % 3) * 0.01,
    Date: `2026-${String((index % 12) + 1).padStart(2, '0')}-15`,
  }));
}

describe('model development', () => {
  it('fits and evaluates a three-class outcome with a full confusion matrix', () => {
    const result = fitModelDev(classificationRows(), {
      task: 'classification',
      target: 'Grade',
      features: ['Pressure', 'Temperature'],
      algorithm: 'logistic',
      folds: 3,
      seed: 7,
    });
    expect(result.classes).toEqual(['A', 'B', 'C']);
    expect(result.classMode).toBe('categorical');
    expect(result.confusionMatrix).toHaveLength(3);
    expect(result.confusionMatrix[0]).toHaveLength(3);
    expect(result.metrics.accuracy).toBeGreaterThan(0.7);
    expect(result.perClass.map((entry) => entry.label)).toEqual(['A', 'B', 'C']);
    expect(result.folds).toHaveLength(3);
    expect(result.cvMetric).toBe('accuracy');
    expect(result.predictions[0].probabilities).toHaveLength(3);
    expect(result.recipe.classes).toEqual(['A', 'B', 'C']);
    expect(result.recipe.folds).toBe(3);
    expect(result.recipe.testFraction).toBe(0.25);
  });

  it('adds calendar-derived features when a date column is supplied', () => {
    const result = fitModelDev(classificationRows(), {
      task: 'classification',
      target: 'Grade',
      features: ['Pressure'],
      algorithm: 'tree',
      folds: 2,
      useCalendar: true,
      dateColumn: 'Date',
    });
    expect(result.calendarFeatures).toEqual(['Date year', 'Date month', 'Date day', 'Date weekday', 'Date trend']);
    expect(result.modelFeatures).toContain('Date month');
    expect(result.rowsUsed).toBe(180);
    const scored = result.score({ Pressure: 1 }, '2026-06-15');
    expect(['A', 'B', 'C']).toContain(scored.label);
    expect(scored.probabilities).toHaveLength(3);
  });

  it('fits a regression and reports holdout and cross-validation error', () => {
    const result = fitModelDev(regressionRows(), {
      task: 'regression',
      target: 'Output',
      features: ['Hours'],
      algorithm: 'linear',
      folds: 3,
    });
    expect(result.metrics.r2).toBeGreaterThan(0.99);
    expect(result.metrics.rmse).toBeLessThan(0.1);
    expect(result.cvMetric).toBe('rmse');
    expect(result.cvMean).not.toBeNull();
    expect(result.classes).toEqual([]);
    expect(result.recipe.format).toBe('asteron-model');
  });

  it('rejects an outcome with only one class', () => {
    expect(() =>
      fitModelDev(
        Array.from({ length: 10 }, (_, index) => ({ __id: index, Grade: 'A', Pressure: index })),
        { task: 'classification', target: 'Grade', features: ['Pressure'] }
      )
    ).toThrow(/two outcome classes/);
  });

  it('supports a forest regression and a reusable scoring recipe', () => {
    const result = fitModelDev(regressionRows(), {
      task: 'regression',
      target: 'Output',
      features: ['Hours'],
      algorithm: 'forest',
    });
    expect(result.importance.length).toBe(1);
    expect(result.metrics.rmse).toBeLessThan(3);
  });
});

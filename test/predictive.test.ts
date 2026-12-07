import { describe, expect, it } from 'vitest';
import {
  availablePresets,
  calibrationBins,
  errorsByGroup,
  predictionErrors,
  predictionWindow,
  presetTarget,
  summarizePredictionErrors,
  worstPredictionErrors,
} from '../src/lib/predictive';
import type { Row } from '../src/lib/types';
import type { TestPrediction } from '../src/lib/supervised';

const regressionPredictions: TestPrediction[] = [
  { rowId: 1, date: '2026-01-01', actual: 10, predicted: 8, probability: null, predictedLabel: null },
  { rowId: 2, date: '2026-01-02', actual: 20, predicted: 24, probability: null, predictedLabel: null },
];

const classificationPredictions: TestPrediction[] = [
  { rowId: 1, date: '2026-01-01', actual: 1, predicted: 1, probability: 0.8, predictedLabel: 1 },
  { rowId: 2, date: '2026-01-02', actual: 0, predicted: 0, probability: 0.4, predictedLabel: 0 },
];

describe('predictive use cases', () => {
  it('offers the presets supported by the available numeric columns', () => {
    const presets = availablePresets(['Quantity', 'Profit', 'OEE %', 'Downtime Min']);
    expect(presets.map((preset) => preset.id)).toEqual(
      expect.arrayContaining(['demand', 'failure', 'ops', 'customer', 'future', 'custom'])
    );
    expect(presets.map((preset) => preset.id)).not.toContain('quality');
    expect(presets.map((preset) => preset.id)).not.toContain('defects');
  });

  it('selects the first available target for a preset', () => {
    const failure = availablePresets(['Failure', 'Downtime Min']).find((preset) => preset.id === 'failure')!;
    expect(presetTarget(failure, ['Failure', 'Downtime Min'])).toBe('Failure');
    expect(presetTarget(failure, ['Downtime Min'])).toBe('Downtime Min');
    expect(presetTarget(failure, ['Profit'])).toBeNull();
  });
});

describe('actual-versus-predicted errors', () => {
  it('summarises regression bias, error and tolerance counts', () => {
    const errors = predictionErrors(regressionPredictions, 'regression');
    expect(errors.map((entry) => entry.error)).toEqual([2, -4]);
    expect(errors.map((entry) => entry.percentError)).toEqual([20, 20]);
    const summary = summarizePredictionErrors(regressionPredictions, 'regression');
    expect(summary).toMatchObject({ n: 2, bias: -1, mae: 3, mape: 20, within10: 0, within20: 2 });
    expect(summary.rmse).toBeCloseTo(Math.sqrt(10), 6);
    expect(summary.brier).toBeNull();
  });

  it('scores probability error with Brier and log loss', () => {
    const errors = predictionErrors(classificationPredictions, 'classification');
    expect(errors.map((entry) => entry.score)).toEqual([0.8, 0.4]);
    const summary = summarizePredictionErrors(classificationPredictions, 'classification');
    expect(summary.bias).toBeCloseTo(-0.1, 6);
    expect(summary.mae).toBeCloseTo(0.3, 6);
    expect(summary.within10).toBe(0);
    expect(summary.within20).toBe(1);
    expect(summary.brier).toBeCloseTo(0.1, 6);
    expect(summary.logLoss).toBeCloseTo((Math.log(1 / 0.8) + Math.log(1 / 0.6)) / 2, 6);
  });

  it('returns the largest absolute errors first', () => {
    const worst = worstPredictionErrors(regressionPredictions, 'regression', 1);
    expect(worst).toHaveLength(1);
    expect(worst[0].rowId).toBe(2);
    expect(worst[0].absError).toBe(4);
  });

  it('handles an empty held-out set', () => {
    expect(summarizePredictionErrors([], 'regression')).toMatchObject({ n: 0, mae: 0, rmse: 0, mape: null });
    expect(worstPredictionErrors([], 'classification')).toEqual([]);
  });
});

describe('error segments and calibration', () => {
  const rows: Row[] = [
    { __id: 1, Region: 'East' },
    { __id: 2, Region: 'West' },
  ];

  it('reports error by segment, largest MAE first', () => {
    const groups = errorsByGroup(rows, regressionPredictions, 'Region', 'regression');
    expect(groups.map((group) => group.group)).toEqual(['West', 'East']);
    expect(groups[0]).toMatchObject({ n: 1, mae: 4, bias: -4, actualMean: 20, predictedMean: 24 });
  });

  it('builds probability calibration bins', () => {
    const bins = calibrationBins(classificationPredictions, 5);
    expect(bins).toHaveLength(5);
    expect(bins[2]).toMatchObject({ n: 1, predicted: 0.4, observed: 0 });
    expect(bins[4]).toMatchObject({ n: 1, predicted: 0.8, observed: 1 });
  });

  it('reports the scored date window', () => {
    expect(predictionWindow(regressionPredictions)).toEqual({ start: '2026-01-01', end: '2026-01-02' });
    expect(predictionWindow([])).toEqual({ start: null, end: null });
  });
});

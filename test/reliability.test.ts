import { describe, expect, it } from 'vitest';
import type { Column, Row } from '../src/lib/types';
import type { ReliabilityObservation } from '../src/lib/reliability';
import {
  compareFits,
  failurePattern,
  failureRates,
  findReliabilityColumns,
  fitExponential,
  fitWeibull,
  kaplanMeier,
  reliabilityObservations,
  reliabilityPrediction,
  riskBasedMaintenance,
  weibullAt,
  weibullPlot,
} from '../src/lib/reliability';

const spell = (time: number, failed = true, asset = 'A'): ReliabilityObservation => ({
  asset,
  time,
  failed,
  downtimeMin: null,
  criticality: '',
  date: '2026-01-01',
});

/** Deterministic uniform generator so the fixtures never flake. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function weibullSample(shape: number, scale: number, count: number, seed: number): number[] {
  const random = seeded(seed);
  return Array.from({ length: count }, () => Math.max(0.01, scale * Math.pow(-Math.log(1 - random()), 1 / shape)));
}

const columns: Column[] = [
  { name: 'Unit', type: 'string' },
  { name: 'Date', type: 'date' },
  { name: 'Failure', type: 'number' },
  { name: 'Run Hours', type: 'number' },
  { name: 'Downtime Min', type: 'number' },
  { name: 'Criticality', type: 'string' },
];

describe('reliability columns and observations', () => {
  it('guesses the asset, date, failure, duration, downtime and criticality columns', () => {
    expect(findReliabilityColumns(columns)).toEqual({
      asset: 'Unit',
      date: 'Date',
      failure: 'Failure',
      duration: 'Run Hours',
      downtime: 'Downtime Min',
      criticality: 'Criticality',
    });
  });

  it('reads one observation per recorded duration and skips unusable times', () => {
    const rows: Row[] = [
      { __id: 0, Unit: 'P-1', Date: '2026-01-01', Failure: 1, 'Run Hours': 120, 'Downtime Min': 30, Criticality: 'High' },
      { __id: 1, Unit: 'P-1', Date: '2026-01-10', Failure: 0, 'Run Hours': 400, 'Downtime Min': '', Criticality: 'High' },
      { __id: 2, Unit: 'P-2', Date: '2026-01-02', Failure: 1, 'Run Hours': '', Criticality: 'Low' },
      { __id: 3, Unit: 'P-2', Date: '2026-01-03', Failure: 1, 'Run Hours': -5, Criticality: 'Low' },
    ];
    const result = reliabilityObservations(rows, findReliabilityColumns(columns), '2026-02-01');
    expect(result.mode).toBe('durations');
    expect(result.unit).toBe('hours');
    expect(result.observations).toHaveLength(2);
    expect(result.observations[1]).toMatchObject({ asset: 'P-1', time: 400, failed: false });
    expect(result.skipped).toBe(2);
    expect(result.assets).toBe(1);
  });

  it('turns dated failures into intervals and a censored tail', () => {
    const dateColumns: Column[] = [
      { name: 'Machine', type: 'string' },
      { name: 'Date', type: 'date' },
      { name: 'Failure', type: 'number' },
      { name: 'Downtime Min', type: 'number' },
    ];
    const rows: Row[] = [
      { __id: 0, Machine: 'M-1', Date: '2026-01-01', Failure: 1, 'Downtime Min': 60 },
      { __id: 1, Machine: 'M-1', Date: '2026-01-06', Failure: 1, 'Downtime Min': 120 },
      { __id: 2, Machine: 'M-1', Date: '2026-01-11', Failure: 1, 'Downtime Min': 30 },
      { __id: 3, Machine: 'M-1', Date: '2026-01-21', Failure: 1, 'Downtime Min': 90 },
    ];
    const result = reliabilityObservations(rows, findReliabilityColumns(dateColumns), '2026-01-31');
    expect(result.mode).toBe('intervals');
    expect(result.unit).toBe('days');
    expect(result.observations.map((observation) => [observation.time, observation.failed])).toEqual([
      [5, true],
      [5, true],
      [10, true],
      [10, false],
    ]);
  });

  it('returns nothing when there is neither a duration nor a date', () => {
    const result = reliabilityObservations([{ __id: 0 }], {
      asset: '',
      date: '',
      failure: '',
      duration: '',
      downtime: '',
      criticality: '',
    });
    expect(result.observations).toEqual([]);
    expect(result.mode).toBe('intervals');
  });
});

describe('Weibull fitting', () => {
  it('recovers a known shape and scale from a complete sample', () => {
    const fit = fitWeibull(weibullSample(2, 1000, 400, 7).map((time) => ({ time, failed: true })));
    expect(fit).not.toBeNull();
    expect(fit!.shape).toBeCloseTo(2, 1);
    expect(fit!.shape).toBeGreaterThan(1.7);
    expect(fit!.shape).toBeLessThan(2.3);
    expect(fit!.scale).toBeGreaterThan(900);
    expect(fit!.scale).toBeLessThan(1100);
    expect(fit!.failures).toBe(400);
    expect(fit!.censored).toBe(0);
  });

  it('keeps the fit close when late spells are right-censored', () => {
    const times = weibullSample(2, 1000, 400, 11);
    // A censored unit is known only up to the censoring time, not its unobserved failure time.
    const spells = times.map((time) => (time <= 1200 ? { time, failed: true } : { time: 1200, failed: false }));
    const censored = spells.filter((entry) => !entry.failed).length;
    const fit = fitWeibull(spells);
    expect(censored).toBeGreaterThan(0);
    expect(fit).not.toBeNull();
    expect(fit!.shape).toBeGreaterThan(1.7);
    expect(fit!.shape).toBeLessThan(2.4);
    expect(fit!.censored).toBe(censored);
    expect(fit!.shapeCi!.low).toBeGreaterThan(1.5);
  });

  it('keeps the fitted lifetime identities and reports a shape interval', () => {
    const fit = fitWeibull(weibullSample(1.8, 900, 300, 3).map((time) => ({ time, failed: true })))!;
    expect(fit.b10).toBeCloseTo(fit.scale * Math.pow(Math.log(10 / 9), 1 / fit.shape), 6);
    expect(fit.median).toBeCloseTo(fit.scale * Math.pow(Math.log(2), 1 / fit.shape), 6);
    expect(fit.mean).toBeGreaterThan(fit.median);
    expect(fit.mean).toBeLessThan(fit.scale);
    expect(fit.shapeCi).not.toBeNull();
    expect(fit.shapeCi!.low).toBeLessThan(fit.shape);
    expect(fit.shapeCi!.high).toBeGreaterThan(fit.shape);
    expect(fit.aic).toBeCloseTo(4 - 2 * fit.logLikelihood, 9);
  });

  it('refuses samples without spread or with fewer than two failures', () => {
    expect(fitWeibull([{ time: 10, failed: true }, { time: 10, failed: true }, { time: 10, failed: true }])).toBeNull();
    expect(
      fitWeibull([
        { time: 10, failed: true },
        { time: 20, failed: false },
        { time: 30, failed: false },
      ])
    ).toBeNull();
  });

  it('computes reliability and hazard at a time', () => {
    const fit = fitWeibull(weibullSample(2, 1000, 200, 5).map((time) => ({ time, failed: true })))!;
    const atScale = weibullAt({ ...fit, scale: 1000, shape: 2 }, 1000);
    expect(atScale.reliability).toBeCloseTo(Math.exp(-1), 9);
    expect(atScale.failure).toBeCloseTo(1 - Math.exp(-1), 9);
    expect(atScale.hazard).toBeCloseTo(2 / 1000, 9);
    expect(Number.isNaN(weibullAt(fit, -1).reliability)).toBe(true);
  });

  it('classifies wear-out and infant-mortality samples', () => {
    const wear = fitWeibull(weibullSample(2.2, 500, 500, 21).map((time) => ({ time, failed: true })))!;
    expect(failurePattern(wear).pattern).toBe('wear-out');
    const infant = fitWeibull(weibullSample(0.6, 500, 500, 22).map((time) => ({ time, failed: true })))!;
    expect(failurePattern(infant).pattern).toBe('infant');
    expect(failurePattern(null).pattern).toBe('insufficient');
  });

  it('compares the Weibull and exponential fits by AIC', () => {
    const exponential = fitExponential(weibullSample(1, 500, 500, 31).map((time) => ({ time, failed: true })))!;
    const weibull = fitWeibull(weibullSample(1, 500, 500, 31).map((time) => ({ time, failed: true })))!;
    const choice = compareFits(weibull, exponential);
    expect(choice.better).toBe('exponential');
    expect(choice.delta).toBeGreaterThan(0);
    expect(compareFits(null, exponential).better).toBeNull();
  });
});

describe('exponential, survival and rates', () => {
  it('fits the exponential rate from failures over exposure', () => {
    const fit = fitExponential([
      { time: 100, failed: true },
      { time: 200, failed: true },
      { time: 300, failed: false },
    ])!;
    expect(fit.rate).toBeCloseTo(2 / 600, 9);
    expect(fit.mean).toBeCloseTo(300, 9);
    expect(fit.failures).toBe(2);
    expect(fit.observations).toBe(3);
  });

  it('builds Kaplan–Meier steps, Greenwood errors and the median', () => {
    const survival = kaplanMeier([
      { time: 1, failed: true },
      { time: 2, failed: true },
      { time: 3, failed: false },
      { time: 4, failed: true },
    ]);
    expect(survival.points.map((point) => point.time)).toEqual([1, 2, 4]);
    expect(survival.points[0].survival).toBeCloseTo(0.75, 9);
    expect(survival.points[1].survival).toBeCloseTo(0.5, 9);
    expect(survival.points[2].survival).toBeCloseTo(0, 9);
    expect(survival.points[0].low).toBeLessThan(survival.points[0].survival);
    expect(survival.points[0].high).toBeGreaterThan(survival.points[0].survival);
    expect(survival.median).toBe(2);
    expect(survival.failures).toBe(3);
    expect(survival.censored).toBe(1);
  });

  it('computes exposure, failure rate and MTBF per asset', () => {
    const rates = failureRates([
      spell(10, true, 'A'),
      spell(10, true, 'A'),
      spell(5, false, 'A'),
      spell(40, true, 'B'),
    ]);
    const a = rates.find((entry) => entry.asset === 'A')!;
    expect(a.exposure).toBe(25);
    expect(a.ratePer1000).toBeCloseTo(80, 9);
    expect(a.mtbf).toBeCloseTo(12.5, 9);
    expect(a.share).toBeCloseTo(2 / 3, 9);
    const b = rates.find((entry) => entry.asset === 'B')!;
    expect(b.ratePer1000).toBeCloseTo(25, 9);
  });

  it('predicts fleet failures for a horizon', () => {
    const observations = [
      spell(50, true, 'A'),
      spell(50, true, 'A'),
      spell(50, true, 'B'),
      spell(50, true, 'B'),
    ];
    const fit = fitWeibull(observations.map(({ time, failed }) => ({ time, failed })));
    const prediction = reliabilityPrediction(observations, 100, fit);
    expect(prediction.expectedFailures).toBeCloseTo(4, 9);
    expect(prediction.probabilityNoFailure).toBeCloseTo(Math.exp(-4), 9);
    expect(prediction.ratePer1000).toBeCloseTo(20, 9);
    expect(reliabilityPrediction(observations, 0, fit).expectedFailures).toBeNull();
  });

  it('ranks risk by failure probability and consequence', () => {
    const observations = [
      spell(5, true, 'Fragile'),
      spell(5, true, 'Fragile'),
      spell(50, true, 'Robust'),
      spell(50, true, 'Robust'),
      { ...spell(5, true, 'Fragile'), downtimeMin: 120 },
      { ...spell(50, true, 'Robust'), downtimeMin: 10 },
    ];
    const fit = fitWeibull(observations.map(({ time, failed }) => ({ time, failed })));
    const risk = riskBasedMaintenance({ observations, fit, horizon: 5 });
    expect(risk[0].asset).toBe('Fragile');
    expect(risk[0].score).toBe(100);
    expect(risk[0].band).toBe('high');
    expect(risk[0].probability).toBeGreaterThan(risk[1].probability!);
    expect(risk[0].consequence).toBeCloseTo(120, 9);
    expect(risk[0].action).toContain('intervention');
    expect(riskBasedMaintenance({ observations, fit, horizon: 0 })).toEqual([]);
  });

  it('places Weibull plot points on the fitted line', () => {
    const times = weibullSample(2, 1000, 40, 41);
    const observations = times.map((time) => spell(time));
    const fit = fitWeibull(observations.map(({ time, failed }) => ({ time, failed })))!;
    const plot = weibullPlot(observations, fit);
    expect(plot.points).toHaveLength(40);
    expect(plot.line).toHaveLength(2);
    expect(plot.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
    const first = plot.points[0];
    expect(plot.line![0].y).toBeCloseTo(fit.shape * (plot.line![0].x - Math.log(fit.scale)), 9);
    expect(Number.isFinite(first.rank)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import type { MaintenanceRecord } from '../src/lib/maintenance';
import {
  abnormalReadings,
  conditionPercentiles,
  conditionReadings,
  equipmentHealth,
  extractMaintenanceRecords,
  failureForecast,
  findMaintenanceColumns,
  machineDegradation,
  maintenancePriorities,
  maintenanceTrend,
  readFailureFlag,
} from '../src/lib/maintenance';

const rec = (
  id: number,
  asset: string,
  date: string,
  extra: Partial<MaintenanceRecord> = {}
): MaintenanceRecord => ({
  id,
  asset,
  date,
  failed: false,
  downtimeMin: null,
  value: null,
  criticality: '',
  ...extra,
});

const m1 = [
  rec(1, 'M-1', '2026-01-01', { failed: true, downtimeMin: 100, value: 10 }),
  rec(2, 'M-1', '2026-01-06', { value: 9 }),
  rec(3, 'M-1', '2026-01-11', { failed: true, downtimeMin: 200, value: 8 }),
  rec(4, 'M-1', '2026-01-16', { value: 9 }),
  rec(5, 'M-1', '2026-01-21', { failed: true, downtimeMin: 300, value: 8 }),
];

describe('maintenance columns and extraction', () => {
  it('guesses machine, date, failure, downtime, condition and criticality columns', () => {
    expect(
      findMaintenanceColumns([
        { name: 'Machine', type: 'string' },
        { name: 'Date', type: 'date' },
        { name: 'Failure', type: 'number' },
        { name: 'Downtime Min', type: 'number' },
        { name: 'Cycle Time Sec', type: 'number' },
        { name: 'Criticality', type: 'string' },
      ])
    ).toEqual({
      asset: 'Machine',
      date: 'Date',
      failure: 'Failure',
      downtime: 'Downtime Min',
      value: 'Cycle Time Sec',
      criticality: 'Criticality',
    });
  });

  it('prefers a Machine column over a Line column as the equipment', () => {
    const guess = findMaintenanceColumns([
      { name: 'Line', type: 'string' },
      { name: 'Machine', type: 'string' },
      { name: 'Date', type: 'date' },
      { name: 'Failure', type: 'number' },
    ]);
    expect(guess.asset).toBe('Machine');
  });

  it('reads failure flags from numbers, booleans and words', () => {
    expect(readFailureFlag(1)).toBe(true);
    expect(readFailureFlag(0)).toBe(false);
    expect(readFailureFlag('1')).toBe(true);
    expect(readFailureFlag('yes')).toBe(true);
    expect(readFailureFlag('Failure')).toBe(true);
    expect(readFailureFlag('no')).toBe(false);
    expect(readFailureFlag('')).toBe(false);
    expect(readFailureFlag(true)).toBe(true);
  });

  it('keeps dated events, skipping rows without a readable date', () => {
    const result = extractMaintenanceRecords(
      [
        { __id: 0, Machine: 'M-1', Date: '2026-01-01', Failure: 1, 'Downtime Min': 30, 'Cycle Time Sec': 12, Criticality: 'High' },
        { __id: 1, Machine: 'M-2', Date: '', Failure: 1, 'Downtime Min': 5, 'Cycle Time Sec': 9, Criticality: '' },
        { __id: 2, Machine: '', Date: '2026-01-03', Failure: 'no', 'Downtime Min': '', 'Cycle Time Sec': 'n/a', Criticality: '' },
      ],
      {
        asset: 'Machine',
        date: 'Date',
        failure: 'Failure',
        downtime: 'Downtime Min',
        value: 'Cycle Time Sec',
        criticality: 'Criticality',
      }
    );
    expect(result.skipped).toBe(1);
    expect(result.records).toHaveLength(2);
    expect(result.records[0]).toEqual({
      id: 0,
      asset: 'M-1',
      date: '2026-01-01',
      failed: true,
      downtimeMin: 30,
      value: 12,
      criticality: 'High',
    });
    expect(result.records[1].asset).toBe('All equipment');
    expect(result.records[1].failed).toBe(false);
    expect(result.records[1].value).toBeNull();
  });

  it('returns nothing without a date column', () => {
    const result = extractMaintenanceRecords([{ Machine: 'M-1' }], {
      asset: 'Machine',
      date: '',
      failure: '',
      downtime: '',
      value: '',
      criticality: '',
    });
    expect(result.records).toEqual([]);
    expect(result.skipped).toBe(1);
  });
});

describe('equipment health', () => {
  it('computes failures, MTBF, MTTR, availability and recency per asset', () => {
    const health = equipmentHealth([...m1, rec(6, 'M-2', '2026-01-01', { value: 20 })], '2026-02-01');
    const entry = health.find((row) => row.asset === 'M-1')!;
    expect(entry.events).toBe(5);
    expect(entry.failures).toBe(3);
    expect(entry.downtimeMin).toBe(600);
    expect(entry.mttrMin).toBe(200);
    expect(entry.downtimePerFailureMin).toBe(200);
    expect(entry.mtbfDays).toBe(10);
    expect(entry.windowDays).toBe(21);
    expect(entry.availability).toBeCloseTo((30240 - 600) / 30240, 4);
    expect(entry.failureRatePer30Days).toBeCloseTo(30 / 7, 3);
    expect(entry.lastFailure).toBe('2026-01-21');
    expect(entry.daysSinceLastFailure).toBe(11);
    expect(health[0].asset).toBe('M-1');
    expect(health.find((row) => row.asset === 'M-2')!.mtbfDays).toBeNull();
  });

  it('returns no rows for no records', () => {
    expect(equipmentHealth([])).toEqual([]);
  });
});

describe('maintenance trend and degradation', () => {
  it('buckets failures and downtime by month', () => {
    const trend = maintenanceTrend([...m1, rec(7, 'M-2', '2026-02-02', { failed: true, downtimeMin: 60 })]);
    expect(trend.map((period) => period.key)).toEqual(['2026-01', '2026-02']);
    expect(trend[0]).toMatchObject({ events: 5, failures: 3, downtimeMin: 600 });
    expect(trend[0].failureRate).toBeCloseTo(0.6);
    expect(trend[1]).toMatchObject({ events: 1, failures: 1, downtimeMin: 60 });
  });

  it('buckets by ISO week when asked', () => {
    const trend = maintenanceTrend(m1, 'week');
    expect(trend.map((period) => period.key)).toEqual(['2026-W01', '2026-W02', '2026-W03', '2026-W04']);
    expect(trend[1].events).toBe(2);
    expect(trend.every((period) => /^2026-W\d{2}$/.test(period.key))).toBe(true);
  });

  it('fits a per-asset condition slope and direction', () => {
    const degradation = machineDegradation(m1);
    expect(degradation).toHaveLength(1);
    expect(degradation[0]).toMatchObject({ asset: 'M-1', readings: 5, firstValue: 10, lastValue: 8 });
    expect(degradation[0].changePct).toBeCloseTo(-16);
    expect(degradation[0].slopePerEvent).toBeCloseTo(-0.4, 3);
    expect(degradation[0].direction).toBe('falling');

    const stable = machineDegradation([
      rec(1, 'M-9', '2026-01-01', { value: 10 }),
      rec(2, 'M-9', '2026-01-02', { value: 10.1 }),
      rec(3, 'M-9', '2026-01-03', { value: 10 }),
    ]);
    expect(stable[0].direction).toBe('stable');

    // A noisy final reading must not invert the fitted direction.
    const noisy = machineDegradation([
      rec(1, 'M-8', '2026-01-01', { value: 100 }),
      rec(2, 'M-8', '2026-01-02', { value: 99 }),
      rec(3, 'M-8', '2026-01-03', { value: 98 }),
      rec(4, 'M-8', '2026-01-04', { value: 97 }),
      rec(5, 'M-8', '2026-01-05', { value: 96 }),
      rec(6, 'M-8', '2026-01-06', { value: 97 }),
    ]);
    expect(noisy[0].direction).toBe('falling');
    expect(noisy[0].changePct).toBeLessThan(0);
  });

  it('needs three readings before reporting degradation', () => {
    expect(machineDegradation(m1.slice(0, 2))).toEqual([]);
  });
});

describe('abnormal behaviour and condition', () => {
  it('flags robust outliers with a median/MAD z-score', () => {
    const records = [10, 12, 9, 11, 10, 40, 11, 9].map((value, index) =>
      rec(index + 1, `M-${index + 1}`, '2026-01-01', { value })
    );
    const abnormal = abnormalReadings(records);
    expect(abnormal).toHaveLength(1);
    expect(abnormal[0].value).toBe(40);
    expect(abnormal[0].direction).toBe('high');
    expect(abnormal[0].z).toBeGreaterThan(3.2);
  });

  it('needs five readings and variation before flagging anything', () => {
    expect(abnormalReadings([rec(1, 'M-1', '2026-01-01', { value: 5 })])).toEqual([]);
    expect(
      abnormalReadings(
        Array.from({ length: 6 }, (_, index) => rec(index + 1, 'M-1', '2026-01-01', { value: 5 }))
      )
    ).toEqual([]);
  });

  it('bands the latest condition reading per asset', () => {
    const readings = conditionReadings(
      [
        rec(1, 'A', '2026-01-01', { value: 5 }),
        rec(2, 'A', '2026-01-05', { value: 15 }),
        rec(3, 'B', '2026-01-01', { value: 25 }),
        rec(4, 'C', '2026-01-09', { value: 9 }),
      ],
      10,
      20
    );
    expect(readings.map((entry) => [entry.asset, entry.band])).toEqual([
      ['B', 'critical'],
      ['A', 'warning'],
      ['C', 'normal'],
    ]);
    expect(readings.find((entry) => entry.asset === 'A')!.date).toBe('2026-01-05');
  });

  it('seeds limits from the latest-reading percentiles', () => {
    const records = ['A', 'B', 'C', 'D'].map((asset, index) =>
      rec(index + 1, asset, '2026-01-01', { value: (index + 1) * 10 })
    );
    const percentiles = conditionPercentiles(records);
    expect(percentiles.p50).toBe(20);
    expect(percentiles.p90).toBe(40);
  });
});

describe('failure forecast and priority', () => {
  it('estimates the next failure from observed intervals', () => {
    const forecast = failureForecast(m1, '2026-01-25', 30);
    expect(forecast).toHaveLength(1);
    expect(forecast[0]).toMatchObject({
      asset: 'M-1',
      failures: 3,
      meanIntervalDays: 10,
      nextDue: '2026-01-31',
      dueInDays: 6,
      overdue: false,
      withinHorizon: true,
      confidence: 'low',
    });
  });

  it('marks past-due equipment and ignores single failures', () => {
    const forecast = failureForecast([...m1, rec(9, 'M-2', '2026-01-01', { failed: true })], '2026-03-01', 30);
    expect(forecast.find((entry) => entry.asset === 'M-1')!.overdue).toBe(true);
    expect(forecast.some((entry) => entry.asset === 'M-2')).toBe(false);
  });

  it('ranks equipment by a transparent score with reasons', () => {
    const health = equipmentHealth([...m1, rec(8, 'M-2', '2026-01-01', { value: 10 })], '2026-02-01');
    const forecast = failureForecast(m1, '2026-02-15', 30);
    const degradation = machineDegradation(m1);
    const conditions = conditionReadings(m1, 9, 20);
    const priorities = maintenancePriorities({ health, forecast, degradation, conditions });
    expect(priorities).toHaveLength(2);
    expect(priorities[0].asset).toBe('M-1');
    expect(priorities[0].score).toBeGreaterThan(priorities[1].score);
    expect(priorities[0].band).not.toBe('normal');
    expect(priorities[0].reasons.join(' ')).toContain('3 failures');
    expect(priorities[0].reasons.join(' ')).toContain('condition measure falling');
    expect(priorities[0].reasons.join(' ')).toContain('next failure past due');
  });

  it('returns nothing to rank without health rows', () => {
    expect(maintenancePriorities({ health: [], forecast: [], degradation: [], conditions: [] })).toEqual([]);
  });
});

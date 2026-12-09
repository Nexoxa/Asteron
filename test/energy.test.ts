import { describe, expect, it } from 'vitest';
import type { Column, Row } from '../src/lib/types';
import { buildDataset } from '../src/lib/data';
import {
  declineFit,
  drillingSummary,
  energySummary,
  energyTrend,
  findEnergyColumns,
  productionOpportunities,
  reservoirPoints,
  reservoirSummary,
  wellPerformance,
} from '../src/lib/energy';

const columns: Column[] = [
  { name: 'Well', type: 'string' },
  { name: 'Facility', type: 'string' },
  { name: 'Formation', type: 'string' },
  { name: 'Date', type: 'date' },
  { name: 'Oil BBL/d', type: 'number' },
  { name: 'Gas MCF/d', type: 'number' },
  { name: 'Water BBL/d', type: 'number' },
  { name: 'Energy kWh', type: 'number' },
  { name: 'Tariff $/kWh', type: 'number' },
  { name: 'Depth ft', type: 'number' },
  { name: 'ROP ft/hr', type: 'number' },
  { name: 'Drilling Days', type: 'number' },
  { name: 'Reservoir Pressure psi', type: 'number' },
  { name: 'Latitude', type: 'number' },
  { name: 'Longitude', type: 'number' },
];

const month = (index: number): string => `2025-${String((index % 12) + 1).padStart(2, '0')}-01`;

/** A clean exponential decline row set: 1000 bbl/d falling 2% a month. */
function declineRows(well: string, count = 24, factor = 1): Row[] {
  return Array.from({ length: count }, (_, index) => {
    const oil = 1000 * Math.exp(-0.02 * index);
    return {
      __id: index,
      Well: well,
      Facility: 'Hub A',
      Formation: 'Wolfcamp',
      Date: index < 12 ? `2025-${String(index + 1).padStart(2, '0')}-01` : `2026-${String(index - 11).padStart(2, '0')}-01`,
      'Oil BBL/d': oil,
      'Gas MCF/d': oil * 1.5,
      'Water BBL/d': oil * 0.25,
      'Energy kWh': oil * 30 + 3000,
      'Tariff $/kWh': 0.1,
      'Depth ft': 10000,
      'ROP ft/hr': 50,
      'Drilling Days': 12,
      'Reservoir Pressure psi': 4500,
      Latitude: 31.8,
      Longitude: -102.4,
    };
  });
}

describe('energy columns and decline fitting', () => {
  it('guesses the production, energy, drilling and location columns', () => {
    const guessed = findEnergyColumns(columns);
    expect(guessed).toMatchObject({
      well: 'Well',
      facility: 'Facility',
      formation: 'Formation',
      date: 'Date',
      oil: 'Oil BBL/d',
      gas: 'Gas MCF/d',
      water: 'Water BBL/d',
      energy: 'Energy kWh',
      tariff: 'Tariff $/kWh',
      depth: 'Depth ft',
      rop: 'ROP ft/hr',
      drillingDays: 'Drilling Days',
      reservoirPressure: 'Reservoir Pressure psi',
      latitude: 'Latitude',
      longitude: 'Longitude',
    });
  });

  it('does not read a tariff or cost column as the energy measure', () => {
    const guessed = findEnergyColumns([
      { name: 'Well Name', type: 'string' },
      { name: 'Date', type: 'date' },
      { name: 'Oil Rate BBL/d', type: 'number' },
      { name: 'Electricity kWh', type: 'number' },
      { name: 'Cost per kWh', type: 'number' },
    ]);
    expect(guessed.energy).toBe('Electricity kWh');
    expect(guessed.tariff).toBe('Cost per kWh');
  });

  it('fits a clean exponential decline and recovers the rate', () => {
    const fit = declineFit(Array.from({ length: 24 }, (_, index) => ({
      index,
      rate: 1000 * Math.exp(-0.02 * index),
    })))!;
    expect(fit.slope).toBeCloseTo(-0.02, 6);
    expect(fit.r2).toBeCloseTo(1, 6);
    expect((1 - Math.exp(fit.slope)) * 100).toBeCloseTo(1.98, 2);
    expect((1 - Math.exp(fit.slope * 12)) * 100).toBeCloseTo(21.34, 1);
    expect(declineFit([{ index: 0, rate: 100 }, { index: 1, rate: 90 }])).toBeNull();
  });
});

describe('well performance and energy', () => {
  it('aggregates oil, water cut, energy intensity and the decline forecast', () => {
    const profiles = wellPerformance(declineRows('W-1'), findEnergyColumns(columns));
    expect(profiles).toHaveLength(1);
    const profile = profiles[0];
    expect(profile.well).toBe('W-1');
    expect(profile.months).toBe(24);
    expect(profile.avgOil).toBeGreaterThan(700);
    expect(profile.avgOil).toBeLessThan(1000);
    expect(profile.waterCut).toBeCloseTo(0.25 / 1.25, 3);
    expect(profile.declineMonthlyPct!).toBeCloseTo(1.98, 1);
    expect(profile.declineR2!).toBeGreaterThan(0.99);
    expect(profile.cumulativeOil).toBeGreaterThan(0);
    expect(profile.energyPerBbl!).toBeGreaterThan(0);
    expect(profile.costPerBbl!).toBeCloseTo(profile.energyPerBbl! * 0.1, 3);
    expect(profile.forecastNext12!).toBeLessThan(profile.avgOil);
    expect(profile.status).toBe('on trend');
    expect(profile.opportunityBblPerMonth).toBeNull();
  });

  it('flags a well that drops below its fitted decline and sizes the lost barrels', () => {
    const rows = declineRows('W-1');
    rows.forEach((row, index) => {
      if (index >= 18) row['Oil BBL/d'] = Number(row['Oil BBL/d']) * 0.6;
    });
    const profile = wellPerformance(rows, findEnergyColumns(columns))[0];
    expect(profile.gapPct!).toBeLessThan(-20);
    expect(profile.status).toBe('underperforming');
    expect(profile.opportunityBblPerMonth!).toBeGreaterThan(0);
    expect(profile.recentActualOil).toBeLessThan(profile.recentPredictedOil);
    const result = productionOpportunities([profile]);
    expect(result.underperforming).toBe(1);
    expect(result.opportunities[0]).toMatchObject({ well: 'W-1' });
    expect(result.opportunities[0].actualOil).toBeLessThan(result.opportunities[0].predictedOil);
    expect(result.opportunities[0].predictedOil - result.opportunities[0].actualOil).toBeCloseTo(profile.opportunityBblPerMonth! / 30, 6);
    expect(result.totalBblPerMonth).toBeCloseTo(profile.opportunityBblPerMonth!, 9);
  });

  it('summarises energy totals, intensity, peak month and facility shares', () => {
    const rows = [...declineRows('W-1'), ...declineRows('W-2').map((row) => ({ ...row, __id: Number(row.__id) + 100, Well: 'W-2', Facility: 'Hub B', 'Energy kWh': Number(row['Energy kWh']) * 2 }))];
    const columnsUsed = findEnergyColumns(columns);
    const trend = energyTrend(rows, columnsUsed);
    expect(trend).toHaveLength(24);
    expect(trend[0].kwhPerBbl!).toBeGreaterThan(0);
    const summary = energySummary(rows, columnsUsed)!;
    expect(summary.wells).toBe(2);
    expect(summary.months).toBe(24);
    expect(summary.totalKwh).toBeGreaterThan(0);
    expect(summary.totalOil).toBeGreaterThan(0);
    expect(summary.kwhPerBbl!).toBeGreaterThan(0);
    expect(summary.facilities.map((facility) => facility.facility)).toEqual(['Hub B', 'Hub A']);
    expect(summary.facilities[0].share!).toBeGreaterThan(summary.facilities[1].share!);
    expect(summary.facilities[0].kwhPerBbl!).toBeCloseTo(summary.facilities[1].kwhPerBbl! * 2, 3);
    expect(summary.peakMonth).toBe(trend[0].month);
    expect(summary.changePct).not.toBeNull();
    expect(energySummary([], columnsUsed)).toBeNull();
  });
});

describe('drilling, reservoir and the fixture', () => {
  it('computes drilling days, feet per day and days per 1,000 ft', () => {
    const wells = drillingSummary(declineRows('W-1'), findEnergyColumns(columns));
    expect(wells).toHaveLength(1);
    expect(wells[0]).toMatchObject({ well: 'W-1', depth: 10000, rop: 50, days: 12 });
    expect(wells[0].ftPerDay!).toBeCloseTo(10000 / 12, 6);
    expect(wells[0].daysPer1000Ft!).toBeCloseTo(1.2, 6);
  });

  it('summarises reservoirs and builds pressure-versus-depth points', () => {
    const points = reservoirPoints(declineRows('W-1'), findEnergyColumns(columns));
    expect(points).toHaveLength(1);
    expect(points[0].pressure).toBe(4500);
    const summary = reservoirSummary(declineRows('W-1'), findEnergyColumns(columns));
    expect(summary[0].formation).toBe('Wolfcamp');
    expect(summary[0].gradient!).toBeCloseTo(0.45, 6);
    expect(summary[0].avgOil).toBeGreaterThan(700);
  });

  it('ships a deterministic energy field with decline, energy and underperformers', () => {
    const dataset = buildDataset('energy');
    expect(dataset.name).toBe('Energy Field');
    expect(dataset.rows).toHaveLength(480);
    expect(dataset.columns).toHaveLength(16);
    expect(buildDataset('energy').rows).toEqual(dataset.rows);
    const columnsUsed = findEnergyColumns(dataset.columns);
    const profiles = wellPerformance(dataset.rows, columnsUsed);
    expect(profiles).toHaveLength(20);
    expect(profiles.filter((profile) => profile.status === 'underperforming')).toHaveLength(3);
    expect(profiles.filter((profile) => profile.status === 'outperforming')).toHaveLength(1);
    const summary = energySummary(dataset.rows, columnsUsed)!;
    expect(summary.wells).toBe(20);
    expect(summary.facilities).toHaveLength(4);
    const opportunities = productionOpportunities(profiles);
    expect(opportunities.totalBblPerMonth).toBeGreaterThan(0);
    expect(reservoirSummary(dataset.rows, columnsUsed).length).toBe(4);
    expect(drillingSummary(dataset.rows, columnsUsed)).toHaveLength(20);
    expect(reservoirPoints(dataset.rows, columnsUsed)).toHaveLength(20);
  });
});

import type { Column, Row } from './types';

/**
 * Energy analytics: well performance and decline, production optimisation,
 * energy consumption and intensity, drilling summaries, reservoir summaries
 * and spatial well points.
 *
 * Everything is computed locally from the current scope. Decline fits are
 * log-linear over the observed months; nothing is sent to a SCADA, historian,
 * production allocation or accounting service.
 */

export type EnergyColumns = {
  date: string;
  well: string;
  facility: string;
  formation: string;
  oil: string;
  gas: string;
  water: string;
  energy: string;
  tariff: string;
  depth: string;
  rop: string;
  drillingDays: string;
  reservoirPressure: string;
  latitude: string;
  longitude: string;
};

const norm = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

function bestColumn(columns: Column[], patterns: RegExp[], type?: Column['type'], exclude?: RegExp): string {
  const ranked = columns
    .filter((column) => (!type || column.type === type) && (!exclude || !exclude.test(norm(column.name))))
    .map((column) => ({ name: column.name, rank: patterns.findIndex((pattern) => pattern.test(norm(column.name))) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return ranked[0]?.name ?? '';
}

/** Guesses the columns an energy or production table uses. */
export function findEnergyColumns(columns: Column[]): EnergyColumns {
  return {
    date: bestColumn(columns, [/^(date|month|period|productiondate|timestamp)$/, /(date|month|period)/], 'date'),
    well: bestColumn(columns, [/^(well|wellname|wellid|wellnameid)$/, /^well/], 'string'),
    facility: bestColumn(columns, [/^(facility|site|plant|hub|station|area)$/, /(facility|hub|station|plant)/], 'string'),
    formation: bestColumn(columns, [/^(formation|reservoir|zone|play)$/, /(formation|reservoir|zone)/], 'string'),
    oil: bestColumn(columns, [/^(oil|oilbbl|oilrate|oilbopd|bopd|oilbblperday)$/, /oil.*(bbl|rate|bopd)/], 'number'),
    gas: bestColumn(columns, [/^(gas|gasmcf|gasrate|gasmcfperday|mcfd)$/, /gas.*(mcf|rate)/], 'number'),
    water: bestColumn(columns, [/^(water|waterbbl|waterrate|waterbwpd|bwpd)$/, /water.*(bbl|rate)/], 'number'),
    energy: bestColumn(columns, [/^(energy|energykwh|kwh|power|consumption|electricity)$/, /(energy|kwh|electric|power)/], 'number', /(tariff|cost|price)/),
    tariff: bestColumn(columns, [/^(tariff|price|tariffperkwh|costperkwh|rateperkwh)$/, /(tariff|costperkwh|priceperkwh)/], 'number'),
    depth: bestColumn(columns, [/^(depth|depthft|totaldepth|tvd|measureddepth)$/, /depth/], 'number'),
    rop: bestColumn(columns, [/^(rop|ropfthr|penetrationrate|drillingrate)$/, /(rop|penetrationrate|drillingrate)/], 'number'),
    drillingDays: bestColumn(columns, [/^(drillingdays|drilldays|daysdrilled|spudtodays)$/, /(drillingdays|drilldays|daysdrilled)/], 'number'),
    reservoirPressure: bestColumn(columns, [/^(reservoirpressure|reservoirpressurepsi|formationpressure|porepressure|respressure)$/, /(reservoirpressure|formationpressure|porepressure)/], 'number'),
    latitude: bestColumn(columns, [/^(latitude|lat)$/], 'number'),
    longitude: bestColumn(columns, [/^(longitude|lon|lng)$/], 'number'),
  };
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function monthKey(value: unknown): string | null {
  const text = String(value ?? '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(text) ? text : null;
}

function mean(values: number[]): number {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

type MonthPoint = {
  month: string;
  oil: number;
  gas: number;
  water: number;
  energy: number;
  cost: number;
  pressure: number | null;
};

export type DeclineFit = {
  slope: number;
  intercept: number;
  r2: number;
  points: number;
};

/** Least-squares fit of ln(rate) against month index; r² on the log scale. */
export function declineFit(points: { index: number; rate: number }[]): DeclineFit | null {
  const usable = points.filter((point) => Number.isFinite(point.rate) && point.rate > 0);
  if (usable.length < 3) return null;
  const n = usable.length;
  const meanX = mean(usable.map((point) => point.index));
  const logs = usable.map((point) => Math.log(point.rate));
  const meanY = mean(logs);
  let numerator = 0;
  let denominator = 0;
  usable.forEach((point, index) => {
    numerator += (point.index - meanX) * (logs[index] - meanY);
    denominator += (point.index - meanX) ** 2;
  });
  if (!(denominator > 0)) return null;
  const slope = numerator / denominator;
  const intercept = meanY - slope * meanX;
  let ssTotal = 0;
  let ssResidual = 0;
  usable.forEach((point, index) => {
    const predicted = intercept + slope * point.index;
    ssTotal += (logs[index] - meanY) ** 2;
    ssResidual += (logs[index] - predicted) ** 2;
  });
  return { slope, intercept, r2: ssTotal > 0 ? clamp(1 - ssResidual / ssTotal, 0, 1) : 1, points: n };
}

export type WellPerformance = {
  well: string;
  facility: string;
  formation: string;
  months: number;
  firstMonth: string;
  lastMonth: string;
  avgOil: number;
  avgGas: number;
  avgWater: number;
  waterCut: number | null;
  cumulativeOil: number;
  energyKwh: number;
  energyCost: number;
  energyPerBbl: number | null;
  costPerBbl: number | null;
  declineMonthlyPct: number | null;
  declineAnnualPct: number | null;
  declineR2: number | null;
  gapPct: number | null;
  recentActualOil: number;
  recentPredictedOil: number;
  status: 'underperforming' | 'on trend' | 'outperforming';
  forecastNext12: number | null;
  forecastCumulative12: number | null;
  opportunityBblPerMonth: number | null;
  latitude: number | null;
  longitude: number | null;
};

/** One profile per well, sorted by average oil rate. */
export function wellPerformance(rows: Row[], columns: EnergyColumns): WellPerformance[] {
  if (!columns.well || !columns.oil) return [];
  const buckets = new Map<string, Row[]>();
  for (const row of rows) {
    const well = String(row[columns.well] ?? '').trim();
    if (!well) continue;
    const bucket = buckets.get(well);
    if (bucket) bucket.push(row);
    else buckets.set(well, [row]);
  }
  const out: WellPerformance[] = [];
  for (const [well, entries] of buckets) {
    const points: MonthPoint[] = [];
    for (const row of entries) {
      const month = columns.date ? monthKey(row[columns.date]) : null;
      if (columns.date && !month) continue;
      const oil = toNumber(row[columns.oil]);
      if (oil === null || oil < 0) continue;
      const energy = columns.energy ? toNumber(row[columns.energy]) ?? 0 : 0;
      const tariff = columns.tariff ? toNumber(row[columns.tariff]) ?? 0 : 0;
      points.push({
        month: month ?? String(points.length).padStart(2, '0'),
        oil,
        gas: columns.gas ? toNumber(row[columns.gas]) ?? 0 : 0,
        water: columns.water ? toNumber(row[columns.water]) ?? 0 : 0,
        energy,
        cost: energy * tariff,
        pressure: columns.reservoirPressure ? toNumber(row[columns.reservoirPressure]) : null,
      });
    }
    if (points.length < 2) continue;
    points.sort((a, b) => a.month.localeCompare(b.month));
    const oilValues = points.map((point) => point.oil);
    const avgOil = mean(oilValues);
    const totalOil = oilValues.reduce((total, value) => total + value, 0);
    const totalWater = points.reduce((total, point) => total + point.water, 0);
    const energyKwh = points.reduce((total, point) => total + point.energy, 0);
    const energyCost = points.reduce((total, point) => total + point.cost, 0);
    const cumulativeOil = totalOil * 30;
    const baselineCount = points.length >= 12 ? Math.max(3, Math.floor(points.length * 0.75)) : points.length;
    const baseline = points.slice(0, baselineCount);
    const fit = declineFit(baseline.map((point, index) => ({ index, rate: point.oil })));
    const monthlyDecline = fit ? (1 - Math.exp(fit.slope)) * 100 : null;
    const annualDecline = fit ? (1 - Math.exp(fit.slope * 12)) * 100 : null;
    const quarter = Math.max(1, Math.ceil(points.length * 0.25));
    const lastQuarter = points.slice(points.length - quarter).map((point) => point.oil);
    const predictedQuarter = fit
      ? points.slice(points.length - quarter).map((_, offset) => {
          const index = points.length - quarter + offset;
          return Math.exp(fit.intercept + fit.slope * index);
        })
      : lastQuarter;
    const actualMean = mean(lastQuarter);
    const predictedMean = mean(predictedQuarter);
    const gapPct = predictedMean > 0 ? ((actualMean - predictedMean) / predictedMean) * 100 : null;
    const status: WellPerformance['status'] =
      gapPct !== null && gapPct < -10 ? 'underperforming' : gapPct !== null && gapPct > 10 ? 'outperforming' : 'on trend';
    const lastOil = oilValues[oilValues.length - 1];
    const forecastNext12 = fit ? lastOil * Math.exp(fit.slope * 12) : null;
    const forecastCumulative12 = fit
      ? Array.from({ length: 12 }, (_, offset) => lastOil * Math.exp(fit.slope * (offset + 1)) * 30).reduce(
          (total, value) => total + value,
          0
        )
      : null;
    const opportunity = status === 'underperforming' ? Math.max(0, (predictedMean - actualMean) * 30) : 0;
    const first = entries.find((row) => toNumber(row[columns.latitude ?? '']) !== null) ?? entries[0];
    out.push({
      well,
      facility: columns.facility ? String(first[columns.facility] ?? '').trim() || '—' : '—',
      formation: columns.formation ? String(first[columns.formation] ?? '').trim() || '—' : '—',
      months: points.length,
      firstMonth: points[0].month,
      lastMonth: points[points.length - 1].month,
      avgOil,
      avgGas: mean(points.map((point) => point.gas)),
      avgWater: mean(points.map((point) => point.water)),
      waterCut: totalOil + totalWater > 0 ? totalWater / (totalOil + totalWater) : null,
      cumulativeOil,
      energyKwh,
      energyCost,
      energyPerBbl: cumulativeOil > 0 ? energyKwh / cumulativeOil : null,
      costPerBbl: cumulativeOil > 0 ? energyCost / cumulativeOil : null,
      declineMonthlyPct: monthlyDecline,
      declineAnnualPct: annualDecline,
      declineR2: fit ? fit.r2 : null,
      gapPct,
      recentActualOil: actualMean,
      recentPredictedOil: predictedMean,
      status,
      forecastNext12,
      forecastCumulative12,
      opportunityBblPerMonth: opportunity || null,
      latitude: columns.latitude ? toNumber(first[columns.latitude]) : null,
      longitude: columns.longitude ? toNumber(first[columns.longitude]) : null,
    });
  }
  return out.sort((a, b) => b.avgOil - a.avgOil || a.well.localeCompare(b.well));
}

export type EnergyFacility = {
  facility: string;
  wells: number;
  kwh: number;
  cost: number;
  share: number | null;
  oil: number;
  kwhPerBbl: number | null;
};

export type EnergySummary = {
  wells: number;
  months: number;
  totalKwh: number;
  totalCost: number;
  avgTariff: number | null;
  totalOil: number;
  kwhPerBbl: number | null;
  costPerBbl: number | null;
  peakMonth: string | null;
  peakKwh: number | null;
  changePct: number | null;
  intensityChangePct: number | null;
  facilities: EnergyFacility[];
};

export type EnergyTrendPoint = {
  month: string;
  kwh: number;
  cost: number;
  oil: number;
  kwhPerBbl: number | null;
  wells: number;
};

/** Monthly energy, cost, oil and intensity. */
export function energyTrend(rows: Row[], columns: EnergyColumns): EnergyTrendPoint[] {
  if (!columns.date || !columns.energy) return [];
  const buckets = new Map<string, { kwh: number; cost: number; oil: number; wells: Set<string> }>();
  for (const row of rows) {
    const month = monthKey(row[columns.date]);
    if (!month) continue;
    const kwh = toNumber(row[columns.energy]);
    if (kwh === null) continue;
    const tariff = columns.tariff ? toNumber(row[columns.tariff]) ?? 0 : 0;
    const oil = columns.oil ? (toNumber(row[columns.oil]) ?? 0) * 30 : 0;
    const bucket = buckets.get(month) ?? { kwh: 0, cost: 0, oil: 0, wells: new Set<string>() };
    bucket.kwh += kwh;
    bucket.cost += kwh * tariff;
    bucket.oil += oil;
    if (columns.well) bucket.wells.add(String(row[columns.well] ?? ''));
    buckets.set(month, bucket);
  }
  return Array.from(buckets.entries())
    .map(([month, bucket]) => ({
      month,
      kwh: bucket.kwh,
      cost: bucket.cost,
      oil: bucket.oil,
      kwhPerBbl: bucket.oil > 0 ? bucket.kwh / bucket.oil : null,
      wells: bucket.wells.size,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/** Fleet energy totals, intensity, peak month, half-split change and facility shares. */
export function energySummary(rows: Row[], columns: EnergyColumns): EnergySummary | null {
  const trend = energyTrend(rows, columns);
  if (!trend.length) return null;
  const totalKwh = trend.reduce((total, point) => total + point.kwh, 0);
  const totalCost = trend.reduce((total, point) => total + point.cost, 0);
  const totalOil = trend.reduce((total, point) => total + point.oil, 0);
  const peak = trend.reduce((best, point) => (point.kwh > best.kwh ? point : best), trend[0]);
  const half = Math.max(1, Math.floor(trend.length / 2));
  const earlier = trend.slice(0, half);
  const recent = trend.slice(-half);
  const changePct = mean(earlier.map((point) => point.kwh)) > 0
    ? ((mean(recent.map((point) => point.kwh)) - mean(earlier.map((point) => point.kwh))) / mean(earlier.map((point) => point.kwh))) * 100
    : null;
  const intensity = (list: EnergyTrendPoint[]) => {
    const kwh = list.reduce((total, point) => total + point.kwh, 0);
    const oil = list.reduce((total, point) => total + point.oil, 0);
    return oil > 0 ? kwh / oil : null;
  };
  const earlierIntensity = intensity(earlier);
  const recentIntensity = intensity(recent);
  const intensityChangePct =
    earlierIntensity && earlierIntensity > 0 && recentIntensity !== null
      ? ((recentIntensity - earlierIntensity) / earlierIntensity) * 100
      : null;

  const buckets = new Map<string, { wells: Set<string>; kwh: number; cost: number; oil: number }>();
  const wells = new Set<string>();
  for (const row of rows) {
    const kwh = toNumber(row[columns.energy]);
    if (kwh === null) continue;
    const facility = columns.facility ? String(row[columns.facility] ?? '').trim() || '—' : 'All facilities';
    const well = columns.well ? String(row[columns.well] ?? '').trim() : '';
    if (well) wells.add(well);
    const tariff = columns.tariff ? toNumber(row[columns.tariff]) ?? 0 : 0;
    const oil = columns.oil ? (toNumber(row[columns.oil]) ?? 0) * 30 : 0;
    const bucket = buckets.get(facility) ?? { wells: new Set<string>(), kwh: 0, cost: 0, oil: 0 };
    if (well) bucket.wells.add(well);
    bucket.kwh += kwh;
    bucket.cost += kwh * tariff;
    bucket.oil += oil;
    buckets.set(facility, bucket);
  }
  const facilities = Array.from(buckets.entries())
    .map(([facility, bucket]) => ({
      facility,
      wells: bucket.wells.size,
      kwh: bucket.kwh,
      cost: bucket.cost,
      share: totalKwh > 0 ? bucket.kwh / totalKwh : null,
      oil: bucket.oil,
      kwhPerBbl: bucket.oil > 0 ? bucket.kwh / bucket.oil : null,
    }))
    .sort((a, b) => b.kwh - a.kwh || a.facility.localeCompare(b.facility));

  return {
    wells: wells.size,
    months: trend.length,
    totalKwh,
    totalCost,
    avgTariff: totalKwh > 0 ? totalCost / totalKwh : null,
    totalOil,
    kwhPerBbl: totalOil > 0 ? totalKwh / totalOil : null,
    costPerBbl: totalOil > 0 ? totalCost / totalOil : null,
    peakMonth: peak.month,
    peakKwh: peak.kwh,
    changePct,
    intensityChangePct,
    facilities,
  };
}

export type DrillingWell = {
  well: string;
  depth: number;
  rop: number;
  days: number;
  ftPerDay: number | null;
  daysPer1000Ft: number | null;
};

/** Per-well drilling totals from depth, rate of penetration and drilling days. */
export function drillingSummary(rows: Row[], columns: EnergyColumns): DrillingWell[] {
  if (!columns.well || !columns.depth) return [];
  const buckets = new Map<string, { depth: number | null; rop: number | null; days: number | null }>();
  for (const row of rows) {
    const well = String(row[columns.well] ?? '').trim();
    if (!well) continue;
    const depth = toNumber(row[columns.depth]);
    if (depth === null || depth <= 0) continue;
    const bucket = buckets.get(well) ?? { depth: null, rop: null, days: null };
    bucket.depth = bucket.depth ?? depth;
    const rop = columns.rop ? toNumber(row[columns.rop]) : null;
    if (rop !== null && rop > 0) bucket.rop = bucket.rop ?? rop;
    const days = columns.drillingDays ? toNumber(row[columns.drillingDays]) : null;
    if (days !== null && days > 0) bucket.days = bucket.days ?? days;
    buckets.set(well, bucket);
  }
  return Array.from(buckets.entries())
    .map(([well, bucket]) => {
      const depth = bucket.depth as number;
      const rop = bucket.rop;
      const days = bucket.days ?? (rop ? depth / rop / 24 : null);
      return {
        well,
        depth,
        rop: rop ?? 0,
        days: days ?? 0,
        ftPerDay: days && days > 0 ? depth / days : null,
        daysPer1000Ft: days && days > 0 ? (days / depth) * 1000 : null,
      };
    })
    .sort((a, b) => b.depth - a.depth || a.well.localeCompare(b.well));
}

export type ReservoirPoint = {
  well: string;
  formation: string;
  depth: number;
  pressure: number;
  latitude: number | null;
  longitude: number | null;
};

/** Latest depth and reservoir pressure per well, for a pressure-versus-depth view. */
export function reservoirPoints(rows: Row[], columns: EnergyColumns): ReservoirPoint[] {
  if (!columns.well || !columns.formation || !columns.depth || !columns.reservoirPressure) return [];
  const latest = new Map<string, { month: string; point: ReservoirPoint }>();
  for (const row of rows) {
    const well = String(row[columns.well] ?? '').trim();
    if (!well) continue;
    const depth = toNumber(row[columns.depth]);
    const pressure = toNumber(row[columns.reservoirPressure]);
    if (depth === null || pressure === null) continue;
    const month = columns.date ? monthKey(row[columns.date]) ?? '' : '';
    const current = latest.get(well);
    if (!current || month > current.month) {
      latest.set(well, {
        month,
        point: {
          well,
          formation: String(row[columns.formation] ?? '').trim() || '—',
          depth,
          pressure,
          latitude: columns.latitude ? toNumber(row[columns.latitude]) : null,
          longitude: columns.longitude ? toNumber(row[columns.longitude]) : null,
        },
      });
    }
  }
  return Array.from(latest.values()).map((entry) => entry.point).sort((a, b) => b.depth - a.depth);
}

export type ReservoirSummary = {
  formation: string;
  wells: number;
  pressure: number;
  depth: number;
  gradient: number | null;
  avgOil: number;
};

/** Reservoir summary grouped by formation. */
export function reservoirSummary(rows: Row[], columns: EnergyColumns): ReservoirSummary[] {
  const points = reservoirPoints(rows, columns);
  if (!points.length) return [];
  const oilByFormation = new Map<string, number[]>();
  if (columns.oil) {
    for (const row of rows) {
      const formation = String(row[columns.formation] ?? '').trim();
      const oil = toNumber(row[columns.oil]);
      if (!formation || oil === null) continue;
      const bucket = oilByFormation.get(formation);
      if (bucket) bucket.push(oil);
      else oilByFormation.set(formation, [oil]);
    }
  }
  const groups = new Map<string, ReservoirPoint[]>();
  for (const point of points) {
    const bucket = groups.get(point.formation);
    if (bucket) bucket.push(point);
    else groups.set(point.formation, [point]);
  }
  return Array.from(groups.entries())
    .map(([formation, entries]) => {
      const pressure = mean(entries.map((entry) => entry.pressure));
      const depth = mean(entries.map((entry) => entry.depth));
      return {
        formation,
        wells: entries.length,
        pressure,
        depth,
        gradient: depth > 0 ? pressure / depth : null,
        avgOil: mean(oilByFormation.get(formation) ?? []),
      };
    })
    .sort((a, b) => b.pressure - a.pressure || a.formation.localeCompare(b.formation));
}

export type ProductionOpportunity = {
  well: string;
  facility: string;
  gapPct: number;
  actualOil: number;
  predictedOil: number;
  opportunityBblPerMonth: number;
  action: string;
};

/** Wells below their fitted decline, ranked by monthly barrels of lost production. */
export function productionOpportunities(profiles: WellPerformance[]): {
  opportunities: ProductionOpportunity[];
  totalBblPerMonth: number;
  underperforming: number;
  onTrend: number;
  outperforming: number;
} {
  const opportunities = profiles
    .filter((profile) => profile.status === 'underperforming' && profile.opportunityBblPerMonth !== null)
    .map((profile) => ({
      well: profile.well,
      facility: profile.facility,
      gapPct: profile.gapPct as number,
      actualOil: profile.recentActualOil,
      predictedOil: profile.recentPredictedOil,
      opportunityBblPerMonth: profile.opportunityBblPerMonth as number,
      action:
        (profile.waterCut ?? 0) > 0.55
          ? 'Check water handling and lift efficiency'
          : 'Check artificial lift, wellbore and choke settings',
    }))
    .sort((a, b) => b.opportunityBblPerMonth - a.opportunityBblPerMonth || a.well.localeCompare(b.well));
  return {
    opportunities,
    totalBblPerMonth: opportunities.reduce((total, entry) => total + entry.opportunityBblPerMonth, 0),
    underperforming: opportunities.length,
    onTrend: profiles.filter((profile) => profile.status === 'on trend').length,
    outperforming: profiles.filter((profile) => profile.status === 'outperforming').length,
  };
}

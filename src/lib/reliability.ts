import type { Column, Row } from './types';
import {
  extractMaintenanceRecords,
  readFailureFlag,
  type MaintenanceColumns,
} from './maintenance';

/**
 * Reliability engineering: time-to-failure observations, Weibull and
 * exponential fits with right censoring, Kaplan–Meier survival, failure-rate
 * and lifetime figures, failure patterns and risk-based maintenance ranking.
 *
 * Everything runs on the current scope's rows and is computed locally. The
 * fits are maximum-likelihood estimates over observed spells; no CMMS,
 * historian or telemetry service is called, and no row leaves the workspace.
 */

export type TimeUnit = 'hours' | 'days' | 'cycles';

export type ReliabilityColumns = {
  asset: string;
  date: string;
  failure: string;
  duration: string;
  downtime: string;
  criticality: string;
};

export type ReliabilityObservation = {
  asset: string;
  time: number;
  failed: boolean;
  downtimeMin: number | null;
  criticality: string;
  date: string;
};

const norm = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

function bestColumn(columns: Column[], patterns: RegExp[], type?: Column['type']): string {
  const ranked = columns
    .filter((column) => !type || column.type === type)
    .map((column) => ({ name: column.name, rank: patterns.findIndex((pattern) => pattern.test(norm(column.name))) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return ranked[0]?.name ?? '';
}

/** Guesses the columns a reliability table uses. */
export function findReliabilityColumns(columns: Column[]): ReliabilityColumns {
  const date = bestColumn(columns, [/^(date|day|timestamp|eventdate|failuredate)$/, /(date|time)$/], 'date');
  const asset = bestColumn(
    columns,
    [
      /^(machine|equipment|asset|unit|pump|compressor|tool|device|vehicle|component)$/,
      /^(line|cell|station|workcenter|fleet)$/,
      /(asset|machine|equipment|unit|component)id$/,
      /(machine|asset|equipment|unit|component)$/,
    ],
    'string'
  );
  const failure = bestColumn(columns, [
    /^(failure|failed|isfailure|breakdown|fault|incident|event|censored|status)$/,
    /(failure|breakdown|fault|censor)/,
  ]);
  const duration = bestColumn(
    columns,
    [
      /^(runhours|runtimehours|operatinghours|timehours|ttf|timetofailure|failuretime|life|lifetime|cycles|hours|runtime)$/,
      /(runhours|operatinghours|timetofailure|failuretime|hours|cycles|lifetime)/,
    ],
    'number'
  );
  const downtime = bestColumn(
    columns,
    [
      /^(downtime|downtimemin|downtimeminutes|repairtime|repairminutes|durationmin|consequence)$/,
      /(downtime|repairtime|consequence)/,
    ],
    'number'
  );
  const criticality = bestColumn(columns, [/^(criticality|priority|criticalityclass|tier|riskclass|severity)$/], 'string');
  return { asset, date, failure, duration, downtime, criticality };
}

function timeUnitFor(name: string): TimeUnit {
  if (/day/i.test(name)) return 'days';
  if (/cycle/i.test(name)) return 'cycles';
  return 'hours';
}

export type ReliabilityObservations = {
  observations: ReliabilityObservation[];
  mode: 'durations' | 'intervals';
  unit: TimeUnit;
  skipped: number;
  assets: number;
};

const DAY_MS = 86_400_000;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function validDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(`${text}T00:00:00Z`));
}

/**
 * Builds the time-to-failure observations.
 *
 * - With a duration column, each row is one spell: its recorded time, the
 *   failure flag and an optional consequence.
 * - Without one, dated failure events become inter-failure intervals per
 *   asset, and the time from the last failure to `asOf` is a censored spell.
 *   Same-day failures produce a zero-length interval and are dropped.
 */
export function reliabilityObservations(
  rows: Row[],
  columns: ReliabilityColumns,
  asOf?: string
): ReliabilityObservations {
  if (columns.duration) {
    const unit = timeUnitFor(columns.duration);
    const observations: ReliabilityObservation[] = [];
    let skipped = 0;
    rows.forEach((row) => {
      const time = Number(row[columns.duration]);
      if (!Number.isFinite(time) || time <= 0) {
        skipped++;
        return;
      }
      const date = columns.date ? String(row[columns.date] ?? '').slice(0, 10) : '';
      observations.push({
        asset: (columns.asset && String(row[columns.asset] ?? '').trim()) || 'All units',
        time,
        failed: columns.failure ? readFailureFlag(row[columns.failure]) : true,
        downtimeMin: columns.downtime ? toFinite(row[columns.downtime]) : null,
        criticality: (columns.criticality && String(row[columns.criticality] ?? '').trim()) || '',
        date: validDate(date) ? date : '',
      });
    });
    return {
      observations,
      mode: 'durations',
      unit,
      skipped,
      assets: new Set(observations.map((observation) => observation.asset)).size,
    };
  }

  if (!columns.date) {
    return { observations: [], mode: 'intervals', unit: 'days', skipped: rows.length, assets: 0 };
  }

  const maintenance: MaintenanceColumns = {
    asset: columns.asset,
    date: columns.date,
    failure: columns.failure,
    downtime: columns.downtime,
    value: '',
    criticality: columns.criticality,
  };
  const extraction = extractMaintenanceRecords(rows, maintenance);
  const byAsset = new Map<string, typeof extraction.records>();
  for (const record of extraction.records) {
    const bucket = byAsset.get(record.asset);
    if (bucket) bucket.push(record);
    else byAsset.set(record.asset, [record]);
  }

  const lastDate = extraction.records.reduce((latest, record) => (record.date > latest ? record.date : latest), '');
  const reference = asOf && validDate(asOf) ? asOf : lastDate;
  const observations: ReliabilityObservation[] = [];
  let skipped = extraction.skipped;

  for (const [asset, events] of byAsset) {
    const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    let previous = sorted[0].date;
    let lastFailure: (typeof sorted)[number] | null = null;
    for (const event of sorted) {
      const gap = daysBetween(previous, event.date);
      if (!event.failed || gap <= 0) continue;
      observations.push({
        asset,
        time: gap,
        failed: true,
        downtimeMin: event.downtimeMin,
        criticality: event.criticality,
        date: event.date,
      });
      previous = event.date;
      lastFailure = event;
    }
    const tailStart = lastFailure ? lastFailure.date : sorted[0].date;
    const tail = reference ? daysBetween(tailStart, reference) : 0;
    if (tail > 0) {
      observations.push({
        asset,
        time: tail,
        failed: false,
        downtimeMin: tailStart === sorted[0].date ? null : lastFailure?.downtimeMin ?? null,
        criticality: lastFailure?.criticality ?? '',
        date: reference,
      });
    } else if (!lastFailure) {
      skipped++;
    }
  }

  const seen = new Set<string>();
  for (const observation of observations) seen.add(observation.asset);
  return { observations, mode: 'intervals', unit: 'days', skipped, assets: seen.size };
}

function toFinite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function mean(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** Lanczos approximation, good to double precision for x > 0. */
function gamma(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  const coefficients = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  const shifted = x - 1;
  let series = coefficients[0];
  const t = shifted + 7.5;
  for (let index = 1; index < 9; index++) series += coefficients[index] / (shifted + index);
  return Math.sqrt(2 * Math.PI) * Math.pow(t, shifted + 0.5) * Math.exp(-t) * series;
}

export type WeibullFit = {
  shape: number;
  scale: number;
  mean: number;
  median: number;
  b10: number;
  logLikelihood: number;
  aic: number;
  observations: number;
  failures: number;
  censored: number;
  totalTime: number;
  shapeCi: { low: number; high: number } | null;
};

type Spell = { time: number; failed: boolean };

/** Maximum-likelihood Weibull fit with right-censored spells. */
export function fitWeibull(spells: Spell[], minFailures = 2): WeibullFit | null {
  const data = spells.filter((spell) => Number.isFinite(spell.time) && spell.time > 0);
  const failures = data.filter((spell) => spell.failed).length;
  if (data.length < 3 || failures < minFailures) return null;
  const times = data.map((spell) => spell.time);
  const totalTime = times.reduce((total, time) => total + time, 0);
  const reference = mean(times);
  const spread = Math.max(...times) / Math.min(...times);
  if (!Number.isFinite(spread) || spread < 1.0001) return null;

  const scaled = times.map((time) => time / reference);
  const logs = scaled.map((time) => Math.log(time));
  const failureLogSum = data.reduce((total, spell, index) => total + (spell.failed ? logs[index] : 0), 0);
  const limit = 25;

  const score = (shape: number): number => {
    let sumPow = 0;
    let sumPowLog = 0;
    for (let index = 0; index < scaled.length; index++) {
      const powered = Math.pow(scaled[index], shape);
      sumPow += powered;
      sumPowLog += powered * logs[index];
    }
    return 1 / shape + failureLogSum / failures - sumPowLog / sumPow;
  };

  let low = 0.02;
  let high = limit;
  let scoreLow = score(low);
  let scoreHigh = score(high);
  if (!Number.isFinite(scoreLow) || !Number.isFinite(scoreHigh) || scoreLow < 0) return null;
  if (scoreHigh > 0) return null;

  for (let step = 0; step < 240; step++) {
    const middle = (low + high) / 2;
    if (score(middle) > 0) low = middle;
    else high = middle;
  }
  const shape = (low + high) / 2;

  const profile = (candidate: number): { scale: number; logLikelihood: number } => {
    let sumPow = 0;
    for (const time of scaled) sumPow += Math.pow(time, candidate);
    const scaleScaled = Math.pow(sumPow / failures, 1 / candidate);
    // At the profile scale, Σ(t/η)^β equals the failure count.
    const logLikelihood =
      failures * Math.log(candidate) -
      failures * candidate * Math.log(scaleScaled) +
      (candidate - 1) * failureLogSum -
      failures;
    return { scale: scaleScaled * reference, logLikelihood: logLikelihood - failures * Math.log(reference) };
  };

  const best = profile(shape);
  const scale = best.scale;
  if (!Number.isFinite(scale) || scale <= 0) return null;

  const logLikelihoodAt = (candidate: number): number => profile(candidate).logLikelihood;
  const target = best.logLikelihood - 1.92;
  const ciLow = findProfileBound(logLikelihoodAt, target, shape, 0.02, -1, limit);
  const ciHigh = findProfileBound(logLikelihoodAt, target, shape, limit, 1, limit);
  const shapeCi = ciLow !== null && ciHigh !== null ? { low: ciLow, high: ciHigh } : null;

  const meanLife = scale * gamma(1 + 1 / shape);
  const median = scale * Math.pow(Math.log(2), 1 / shape);
  const b10 = scale * Math.pow(-Math.log(0.9), 1 / shape);

  return {
    shape,
    scale,
    mean: meanLife,
    median,
    b10,
    logLikelihood: best.logLikelihood,
    aic: 2 * 2 - 2 * best.logLikelihood,
    observations: data.length,
    failures,
    censored: data.length - failures,
    totalTime,
    shapeCi,
  };
}

function findProfileBound(
  logLikelihood: (shape: number) => number,
  target: number,
  inside: number,
  outside: number,
  direction: 1 | -1,
  limit: number
): number | null {
  let far = outside;
  let farValue = logLikelihood(far);
  let guard = 0;
  while (farValue > target && guard++ < 40) {
    far = direction === 1 ? far * 1.5 : far / 1.5;
    if (!Number.isFinite(far) || far <= 0 || far > limit * 4) return null;
    farValue = logLikelihood(far);
  }
  let near = inside;
  for (let step = 0; step < 120; step++) {
    const middle = (near + far) / 2;
    if (logLikelihood(middle) > target) near = middle;
    else far = middle;
  }
  return (near + far) / 2;
}

/** Closed-form reliability figures at a given time for a fitted Weibull. */
export function weibullAt(fit: WeibullFit, time: number): { reliability: number; failure: number; hazard: number } {
  if (!(fit.scale > 0) || !(fit.shape > 0) || !(time >= 0)) {
    return { reliability: Number.NaN, failure: Number.NaN, hazard: Number.NaN };
  }
  const ratio = time / fit.scale;
  const reliability = Math.exp(-Math.pow(ratio, fit.shape));
  return {
    reliability,
    failure: 1 - reliability,
    hazard: (fit.shape / fit.scale) * Math.pow(ratio, fit.shape - 1),
  };
}

export type ExponentialFit = {
  rate: number;
  mean: number;
  logLikelihood: number;
  aic: number;
  observations: number;
  failures: number;
};

/** Exponential MLE over the observed exposure. */
export function fitExponential(spells: Spell[], minFailures = 2): ExponentialFit | null {
  const data = spells.filter((spell) => Number.isFinite(spell.time) && spell.time > 0);
  const failures = data.filter((spell) => spell.failed).length;
  if (failures < minFailures) return null;
  const exposure = data.reduce((total, spell) => total + spell.time, 0);
  if (!(exposure > 0)) return null;
  const rate = failures / exposure;
  const logLikelihood = failures * Math.log(rate) - rate * exposure;
  return {
    rate,
    mean: 1 / rate,
    logLikelihood,
    aic: 2 - 2 * logLikelihood,
    observations: data.length,
    failures,
  };
}

export type DistributionChoice = {
  better: 'weibull' | 'exponential' | null;
  delta: number | null;
};

/** Compares the Weibull and exponential fits by AIC; a lower AIC is better. */
export function compareFits(weibull: WeibullFit | null, exponential: ExponentialFit | null): DistributionChoice {
  if (!weibull || !exponential) return { better: null, delta: null };
  const delta = weibull.aic - exponential.aic;
  return { better: Math.abs(delta) < 1e-9 ? null : delta < 0 ? 'weibull' : 'exponential', delta };
}

export type SurvivalPoint = {
  time: number;
  atRisk: number;
  failures: number;
  survival: number;
  se: number;
  low: number;
  high: number;
};

export type SurvivalFit = {
  points: SurvivalPoint[];
  median: number | null;
  failures: number;
  censored: number;
};

/** Kaplan–Meier survival estimate with Greenwood standard errors. */
export function kaplanMeier(spells: Spell[]): SurvivalFit {
  const data = spells.filter((spell) => Number.isFinite(spell.time) && spell.time > 0);
  const failures = data.filter((spell) => spell.failed).length;
  if (!data.length) return { points: [], median: null, failures, censored: 0 };
  const grouped = new Map<number, number>();
  for (const spell of data) {
    if (!spell.failed) continue;
    grouped.set(spell.time, (grouped.get(spell.time) ?? 0) + 1);
  }
  const times = Array.from(grouped.keys()).sort((a, b) => a - b);
  const points: SurvivalPoint[] = [];
  let survival = 1;
  let varianceSum = 0;
  for (const time of times) {
    const atRisk = data.filter((spell) => spell.time >= time).length;
    const deaths = grouped.get(time) ?? 0;
    if (atRisk <= 0) continue;
    survival *= 1 - deaths / atRisk;
    if (atRisk > deaths) varianceSum += deaths / (atRisk * (atRisk - deaths));
    const se = survival * Math.sqrt(varianceSum);
    points.push({
      time,
      atRisk,
      failures: deaths,
      survival,
      se,
      low: Math.max(0, survival - 1.96 * se),
      high: Math.min(1, survival + 1.96 * se),
    });
  }
  const medianPoint = points.find((point) => point.survival <= 0.5);
  return { points, median: medianPoint ? medianPoint.time : null, failures, censored: data.length - failures };
}

export type FailurePattern = {
  pattern: 'infant' | 'random' | 'wear-out' | 'mixed' | 'insufficient';
  label: string;
  detail: string;
};

/** Classifies the failure pattern from the Weibull shape and its profile CI. */
export function failurePattern(fit: WeibullFit | null): FailurePattern {
  if (!fit || !fit.shapeCi) {
    return { pattern: 'insufficient', label: 'Not enough data', detail: 'At least two failures are needed to estimate a shape.' };
  }
  const { low, high } = fit.shapeCi;
  const shape = fit.shape.toFixed(2);
  if (low > 1.02) {
    return {
      pattern: 'wear-out',
      label: 'Wear-out',
      detail: `Shape ${shape} (95% CI ${low.toFixed(2)}–${high.toFixed(2)}) is above 1, so failures increase with age.`,
    };
  }
  if (high < 0.98) {
    return {
      pattern: 'infant',
      label: 'Infant mortality',
      detail: `Shape ${shape} (95% CI ${low.toFixed(2)}–${high.toFixed(2)}) is below 1, so early failures dominate.`,
    };
  }
  if (high <= 1.02) {
    return {
      pattern: 'random',
      label: 'Random',
      detail: `Shape ${shape} (95% CI ${low.toFixed(2)}–${high.toFixed(2)}) is consistent with 1, so failures do not depend on age.`,
    };
  }
  return {
    pattern: 'mixed',
    label: 'Mixed',
    detail: `Shape ${shape} (95% CI ${low.toFixed(2)}–${high.toFixed(2)}) spans 1, so early and wear-out failures may both be present.`,
  };
}

export type FailureRate = {
  asset: string;
  observations: number;
  failures: number;
  censored: number;
  exposure: number;
  ratePer1000: number | null;
  mtbf: number | null;
  share: number | null;
};

/** Failure rate and mean time between failures per asset. */
export function failureRates(observations: ReliabilityObservation[]): FailureRate[] {
  const totalFailures = observations.filter((observation) => observation.failed).length;
  const byAsset = new Map<string, ReliabilityObservation[]>();
  for (const observation of observations) {
    const bucket = byAsset.get(observation.asset);
    if (bucket) bucket.push(observation);
    else byAsset.set(observation.asset, [observation]);
  }
  return Array.from(byAsset.entries())
    .map(([asset, spells]) => {
      const failures = spells.filter((spell) => spell.failed).length;
      const exposure = spells.reduce((total, spell) => total + spell.time, 0);
      return {
        asset,
        observations: spells.length,
        failures,
        censored: spells.length - failures,
        exposure,
        ratePer1000: exposure > 0 ? (failures / exposure) * 1000 : null,
        mtbf: failures ? exposure / failures : null,
        share: totalFailures ? failures / totalFailures : null,
      };
    })
    .sort((a, b) => (b.ratePer1000 ?? 0) - (a.ratePer1000 ?? 0) || a.asset.localeCompare(b.asset));
}

export type RiskRow = {
  asset: string;
  probability: number | null;
  consequence: number | null;
  score: number;
  band: 'high' | 'medium' | 'low';
  expectedFailures: number | null;
  action: string;
};

export type RiskInput = {
  observations: ReliabilityObservation[];
  fit: WeibullFit | null;
  horizon: number;
};

/**
 * Ranks equipment by risk: the chance of a failure in the horizon times the
 * observed mean downtime per failure. The probability uses the asset's mean
 * time between failures under an exponential assumption, falling back to the
 * fleet Weibull fit. The score is a transparent ranking, not a probability.
 */
export function riskBasedMaintenance({ observations, fit, horizon }: RiskInput): RiskRow[] {
  if (!(horizon > 0) || !observations.length) return [];
  const rates = failureRates(observations);
  const downtimeByAsset = new Map<string, number[]>();
  for (const observation of observations) {
    if (!observation.failed || observation.downtimeMin === null) continue;
    const bucket = downtimeByAsset.get(observation.asset);
    if (bucket) bucket.push(observation.downtimeMin);
    else downtimeByAsset.set(observation.asset, [observation.downtimeMin]);
  }
  const fleetProbability = fit ? 1 - weibullAt(fit, horizon).reliability : null;
  const draft = rates.map((rate) => {
    const durations = downtimeByAsset.get(rate.asset) ?? [];
    const consequence = durations.length ? mean(durations) : null;
    const probability = rate.mtbf
      ? 1 - Math.exp(-horizon / rate.mtbf)
      : fleetProbability;
    const expectedFailures = rate.mtbf ? horizon / rate.mtbf : null;
    const raw = (probability ?? 0) * Math.max(1, consequence ?? 1);
    return { asset: rate.asset, probability, consequence, expectedFailures, raw };
  });
  const max = Math.max(1e-9, ...draft.map((entry) => entry.raw));
  return draft
    .map((entry) => {
      const score = Math.round(100 * (entry.raw / max));
      const band = score >= 66 ? 'high' : score >= 33 ? 'medium' : 'low';
      return {
        asset: entry.asset,
        probability: entry.probability,
        consequence: entry.consequence,
        expectedFailures: entry.expectedFailures,
        score,
        band: band as RiskRow['band'],
        action:
          band === 'high'
            ? 'Plan an intervention before the horizon'
            : band === 'medium'
              ? 'Inspect in the next maintenance window'
              : 'Continue condition monitoring',
      };
    })
    .sort((a, b) => b.score - a.score || a.asset.localeCompare(b.asset));
}

export type ReliabilityPrediction = {
  expectedFailures: number | null;
  probabilityNoFailure: number | null;
  reliability: number | null;
  ratePer1000: number | null;
};

/** Fleet-level prediction for a horizon from the observed exposure. */
export function reliabilityPrediction(
  observations: ReliabilityObservation[],
  horizon: number,
  fit: WeibullFit | null
): ReliabilityPrediction {
  const failures = observations.filter((observation) => observation.failed).length;
  const exposure = observations.reduce((total, observation) => total + observation.time, 0);
  const assets = new Set(observations.map((observation) => observation.asset)).size;
  if (!(horizon > 0) || exposure <= 0 || !failures) {
    return { expectedFailures: null, probabilityNoFailure: null, reliability: fit ? weibullAt(fit, horizon).reliability : null, ratePer1000: null };
  }
  const rate = failures / exposure;
  const expectedFailures = rate * assets * horizon;
  return {
    expectedFailures,
    probabilityNoFailure: Math.exp(-expectedFailures),
    reliability: fit ? weibullAt(fit, horizon).reliability : null,
    ratePer1000: rate * 1000,
  };
}

export type WeibullPlotPoint = { x: number; y: number; time: number; rank: number };

/** Weibull probability-plot coordinates (Bernard median ranks) and fitted line. */
export function weibullPlot(observations: ReliabilityObservation[], fit: WeibullFit | null): {
  points: WeibullPlotPoint[];
  line: { x: number; y: number }[] | null;
} {
  const failures = observations
    .filter((observation) => observation.failed && observation.time > 0)
    .map((observation) => observation.time)
    .sort((a, b) => a - b);
  if (failures.length < 2) return { points: [], line: null };
  const points = failures.map((time, index) => {
    const rank = (index + 1 - 0.3) / (failures.length + 0.4);
    return { x: Math.log(time), y: Math.log(-Math.log(1 - rank)), time, rank };
  });
  if (!fit) return { points, line: null };
  const xs = points.map((point) => point.x);
  const low = Math.min(...xs);
  const high = Math.max(...xs);
  return {
    points,
    line: [
      { x: low, y: fit.shape * (low - Math.log(fit.scale)) },
      { x: high, y: fit.shape * (high - Math.log(fit.scale)) },
    ],
  };
}

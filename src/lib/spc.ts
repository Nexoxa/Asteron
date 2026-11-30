/**
 * Statistical process control for a numeric column.
 *
 * Input is a position-preserving series: a missing value stays in place as
 * null. Gaps break moving ranges and subgroup formation rather than compacting
 * the sequence, so a chart never connects across an omitted row and an X-bar
 * subgroup is never assembled from non-consecutive observations.
 *
 * Individuals charts use the average moving range (MR-bar / d2 with n = 2) as
 * the short-term sigma estimate; X-bar/R charts use R-bar / d2(n) with the
 * standard A2, D3 and D4 constants for subgroup sizes 2–10. Capability uses
 * that within-subgroup sigma for Cp/Cpk and the overall sample deviation for
 * Pp/Ppk, so the two pairs answer different questions. Nelson rules are
 * evaluated against the chart centre and sigma and never span a gap.
 */

export type SeriesValue = number | null;

export type ControlPoint = { index: number; value: number; out: boolean };

export type ControlViolation = { rule: number; label: string; index: number };

export type ControlChart = {
  points: ControlPoint[];
  center: number;
  ucl: number;
  lcl: number;
  sigma: number;
  violations: ControlViolation[];
  /** Number of positions on the x axis, including gaps. */
  span: number;
};

export type IndividualsResult = {
  individuals: ControlChart;
  movingRange: ControlChart;
  mean: number;
  mrBar: number;
  present: number;
  missing: number;
};

export type SubgroupResult = {
  xbar: ControlChart;
  range: ControlChart;
  groups: number;
  size: number;
  grandMean: number;
  rBar: number;
  present: number;
  missing: number;
  /** Rows left over in incomplete subgroups, including runs cut short by a gap. */
  incomplete: number;
};

export type AttributeResult = {
  chart: ControlChart;
  rate: number;
  defective: number;
  inspected: number;
  groups: number;
  size: number;
  missing: number;
  incomplete: number;
};

export type Capability = {
  cp: number | null;
  cpk: number | null;
  pp: number | null;
  ppk: number | null;
  withinSigma: number | null;
  overallSigma: number | null;
  inSpec: number | null;
  below: number;
  above: number;
  total: number;
};

const D2: Record<number, number> = { 2: 1.128, 3: 1.693, 4: 2.059, 5: 2.326, 6: 2.534, 7: 2.704, 8: 2.847, 9: 2.97, 10: 3.078 };
const A2: Record<number, number> = { 2: 1.88, 3: 1.023, 4: 0.729, 5: 0.577, 6: 0.483, 7: 0.419, 8: 0.373, 9: 0.337, 10: 0.308 };
const D3: Record<number, number> = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0.076, 8: 0.136, 9: 0.184, 10: 0.223 };
const D4: Record<number, number> = { 2: 3.267, 3: 2.575, 4: 2.282, 5: 2.114, 6: 2.004, 7: 1.924, 8: 1.864, 9: 1.816, 10: 1.777 };

export const SUBGROUP_SIZES = [2, 3, 4, 5, 6, 7, 8, 9, 10];

function meanOf(values: number[]): number {
  if (!values.length) return NaN;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function presentValues(series: SeriesValue[]): number[] {
  return series.filter((value): value is number => value !== null && Number.isFinite(value));
}

export function missingCount(series: SeriesValue[]): number {
  let missing = 0;
  for (const value of series) if (value === null || !Number.isFinite(value)) missing += 1;
  return missing;
}

function limitPoints(points: { index: number; value: number }[], ucl: number, lcl: number): ControlPoint[] {
  return points.map(({ index, value }) => ({ index, value, out: value > ucl || value < lcl }));
}

function nelson(values: number[], center: number, sigma: number, offset = 0): ControlViolation[] {
  const found: ControlViolation[] = [];
  if (!(sigma > 0) || values.length < 2) return found;
  const z = values.map((value) => (value - center) / sigma);
  const push = (rule: number, label: string, index: number) => found.push({ rule, label, index: index + offset });

  z.forEach((value, index) => { if (Math.abs(value) > 3) push(1, 'Beyond 3σ', index); });

  for (let i = 8; i < z.length; i++) {
    const window = z.slice(i - 8, i + 1);
    if (window.every((value) => value > 0) || window.every((value) => value < 0)) push(2, '9 points on one side', i);
  }

  for (let i = 5; i < values.length; i++) {
    let rising = true;
    let falling = true;
    for (let j = i - 4; j <= i; j++) {
      if (!(values[j] > values[j - 1])) rising = false;
      if (!(values[j] < values[j - 1])) falling = false;
    }
    if (rising || falling) push(3, '6 points trending', i);
  }

  for (let i = 14; i < values.length; i++) {
    let alternating = true;
    for (let j = i - 12; j <= i; j++) {
      const step = values[j] - values[j - 1];
      const previous = values[j - 1] - values[j - 2];
      if (step === 0 || previous === 0 || Math.sign(step) === Math.sign(previous)) {
        alternating = false;
        break;
      }
    }
    if (alternating) push(4, '14 points alternating', i);
  }

  for (let i = 2; i < z.length; i++) {
    const window = z.slice(i - 2, i + 1);
    if (window.filter((value) => value > 2).length >= 2 || window.filter((value) => value < -2).length >= 2) {
      push(5, '2 of 3 beyond 2σ', i);
    }
  }

  for (let i = 4; i < z.length; i++) {
    const window = z.slice(i - 4, i + 1);
    if (window.filter((value) => value > 1).length >= 4 || window.filter((value) => value < -1).length >= 4) {
      push(6, '4 of 5 beyond 1σ', i);
    }
  }

  for (let i = 14; i < z.length; i++) {
    if (z.slice(i - 14, i + 1).every((value) => Math.abs(value) < 1)) push(7, '15 points within 1σ', i);
  }

  for (let i = 7; i < z.length; i++) {
    if (z.slice(i - 7, i + 1).every((value) => Math.abs(value) > 1)) push(8, '8 points beyond 1σ', i);
  }

  return found;
}

/** Evaluate rules per consecutive run so no window spans a gap. */
function nelsonRuns(series: SeriesValue[], center: number, sigma: number): ControlViolation[] {
  const found: ControlViolation[] = [];
  let run: number[] = [];
  let start = 0;
  const flush = () => {
    if (run.length) found.push(...nelson(run, center, sigma, start));
    run = [];
  };
  series.forEach((value, index) => {
    if (value === null) {
      flush();
    } else {
      if (!run.length) start = index;
      run.push(value);
    }
  });
  flush();
  return found;
}

export function individualsChart(series: SeriesValue[]): IndividualsResult {
  const present = presentValues(series);
  const missing = missingCount(series);
  const mean = meanOf(present);
  const ranges: { index: number; value: number }[] = [];
  for (let i = 1; i < series.length; i++) {
    const previous = series[i - 1];
    const value = series[i];
    if (previous !== null && value !== null) ranges.push({ index: i, value: Math.abs(value - previous) });
  }
  const mrBar = meanOf(ranges.map((entry) => entry.value));
  const sigma = mrBar / D2[2];
  const ucl = mean + 3 * sigma;
  const lcl = mean - 3 * sigma;
  const mrUcl = D4[2] * mrBar;

  return {
    mean,
    mrBar,
    present: present.length,
    missing,
    individuals: {
      points: limitPoints(
        series.map((value, index) => ({ index, value })).filter((entry): entry is { index: number; value: number } => entry.value !== null),
        ucl,
        lcl
      ),
      center: mean,
      ucl,
      lcl,
      sigma,
      violations: nelsonRuns(series, mean, sigma),
      span: series.length,
    },
    movingRange: {
      points: limitPoints(ranges, mrUcl, 0),
      center: mrBar,
      ucl: mrUcl,
      lcl: 0,
      sigma,
      violations: nelson(ranges.map((entry) => entry.value), mrBar, ((D4[2] - 1) * mrBar) / 3).map((violation) => ({
        ...violation,
        index: ranges[violation.index]?.index ?? violation.index,
      })),
      span: series.length,
    },
  };
}

export type Subgroup = { values: number[]; start: number };

/** Consecutive complete subgroups; a gap closes the current run. */
export function subgroupRuns(series: SeriesValue[], size: number): { groups: Subgroup[]; incomplete: number } {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const groups: Subgroup[] = [];
  let incomplete = 0;
  let run: number[] = [];
  let start = 0;

  const flush = () => {
    while (run.length >= width) {
      groups.push({ values: run.slice(0, width), start });
      run = run.slice(width);
      start += width;
    }
    incomplete += run.length;
    run = [];
  };

  series.forEach((value, index) => {
    if (value === null) {
      flush();
      return;
    }
    if (!run.length) start = index;
    run.push(value);
  });
  flush();

  return { groups, incomplete };
}

export function xbarRChart(series: SeriesValue[], size: number): SubgroupResult {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const { groups, incomplete } = subgroupRuns(series, width);
  const means = groups.map((group) => meanOf(group.values));
  const ranges = groups.map((group) => Math.max(...group.values) - Math.min(...group.values));
  const grandMean = meanOf(means);
  const rBar = meanOf(ranges);
  const sigma = rBar / D2[width];
  const xbarUcl = grandMean + A2[width] * rBar;
  const xbarLcl = grandMean - A2[width] * rBar;
  const rangeUcl = D4[width] * rBar;
  const rangeLcl = D3[width] * rBar;
  const present = presentValues(series).length;
  return {
    size: width,
    groups: groups.length,
    present,
    missing: missingCount(series),
    incomplete,
    grandMean,
    rBar,
    xbar: {
      points: limitPoints(means.map((value, index) => ({ index, value })), xbarUcl, xbarLcl),
      center: grandMean,
      ucl: xbarUcl,
      lcl: xbarLcl,
      sigma,
      violations: nelson(means, grandMean, (A2[width] * rBar) / 3),
      span: means.length,
    },
    range: {
      points: limitPoints(ranges.map((value, index) => ({ index, value })), rangeUcl, rangeLcl),
      center: rBar,
      ucl: rangeUcl,
      lcl: rangeLcl,
      sigma,
      violations: nelson(ranges, rBar, ((D4[width] - 1) * rBar) / 3),
      span: ranges.length,
    },
  };
}

/**
 * p-chart for a series already coded 1 (defective) / 0 (conforming) / null
 * (unclassified). Subgroup size is constant; null classifications break a run
 * exactly like missing measurements do.
 */
export function pChart(defectives: SeriesValue[], size: number): AttributeResult {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const { groups, incomplete } = subgroupRuns(defectives, width);
  const proportions = groups.map((group) => meanOf(group.values));
  const defective = groups.reduce((total, group) => total + group.values.reduce((sum, value) => sum + value, 0), 0);
  const inspected = groups.length * width;
  const pBar = inspected ? defective / inspected : NaN;
  const sigma = inspected ? Math.sqrt((pBar * (1 - pBar)) / width) : NaN;
  const ucl = pBar + 3 * sigma;
  const lcl = Math.max(0, pBar - 3 * sigma);
  return {
    chart: {
      points: limitPoints(proportions.map((value, index) => ({ index, value })), ucl, lcl),
      center: pBar,
      ucl: Number.isFinite(ucl) ? ucl : 0,
      lcl: Number.isFinite(lcl) ? lcl : 0,
      sigma: Number.isFinite(sigma) ? sigma : 0,
      violations: nelson(proportions, pBar, sigma),
      span: proportions.length,
    },
    rate: pBar,
    defective,
    inspected,
    groups: groups.length,
    size: width,
    missing: missingCount(defectives),
    incomplete,
  };
}

/**
 * u-chart: defects per unit. `units` is the exposure per row (opportunities,
 * volume, hours); null exposure or a null classification breaks the run. Limits
 * use the average units per complete subgroup, the usual approximation when
 * subgroup exposure varies modestly.
 */
export function uChart(defectives: SeriesValue[], units: SeriesValue[], size: number): AttributeResult {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const paired = defectives.map((value, index) => (value === null || units[index] === null ? null : value));
  const { groups, incomplete } = subgroupRuns(paired, width);
  const counts = groups.map((group) => group.values.reduce((sum, value) => sum + value, 0));
  const exposures = groups.map((group) => {
    let total = 0;
    for (let offset = 0; offset < width; offset++) total += units[group.start + offset] ?? 0;
    return total;
  });
  const totalDefects = counts.reduce((sum, value) => sum + value, 0);
  const totalUnits = exposures.reduce((sum, value) => sum + value, 0);
  const rates = counts.map((count, index) => (exposures[index] > 0 ? count / exposures[index] : 0));
  const uBar = totalUnits > 0 ? totalDefects / totalUnits : NaN;
  const averageUnits = exposures.length ? totalUnits / exposures.length : 0;
  const sigma = averageUnits > 0 ? Math.sqrt(Math.max(0, uBar) / averageUnits) : NaN;
  const ucl = uBar + 3 * sigma;
  const lcl = Math.max(0, uBar - 3 * sigma);
  return {
    chart: {
      points: limitPoints(rates.map((value, index) => ({ index, value })), ucl, lcl),
      center: uBar,
      ucl: Number.isFinite(ucl) ? ucl : 0,
      lcl: Number.isFinite(lcl) ? lcl : 0,
      sigma: Number.isFinite(sigma) ? sigma : 0,
      violations: nelson(rates, uBar, sigma),
      span: rates.length,
    },
    rate: uBar,
    defective: totalDefects,
    inspected: Math.round(totalUnits),
    groups: groups.length,
    size: width,
    missing: missingCount(paired),
    incomplete,
  };
}

/** c-chart: defect counts per constant-size subgroup, with Poisson limits. */
export function cChart(defectives: SeriesValue[], size: number): AttributeResult {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const { groups, incomplete } = subgroupRuns(defectives, width);
  const counts = groups.map((group) => group.values.reduce((sum, value) => sum + value, 0));
  const cBar = meanOf(counts);
  const sigma = counts.length ? Math.sqrt(Math.max(0, cBar)) : NaN;
  const ucl = cBar + 3 * sigma;
  const lcl = Math.max(0, cBar - 3 * sigma);
  return {
    chart: {
      points: limitPoints(counts.map((value, index) => ({ index, value })), ucl, lcl),
      center: cBar,
      ucl: Number.isFinite(ucl) ? ucl : 0,
      lcl: Number.isFinite(lcl) ? lcl : 0,
      sigma: Number.isFinite(sigma) ? sigma : 0,
      violations: nelson(counts, cBar, sigma),
      span: counts.length,
    },
    rate: cBar,
    defective: counts.reduce((sum, value) => sum + value, 0),
    inspected: groups.length * width,
    groups: groups.length,
    size: width,
    missing: missingCount(defectives),
    incomplete,
  };
}

export function capability(values: number[], lsl: number | null, usl: number | null, withinSigma: number | null): Capability {
  const mean = meanOf(values);
  const overallSigma = values.length > 1
    ? Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1))
    : null;
  const sigmaWithin = withinSigma && withinSigma > 0 ? withinSigma : null;
  const sigmaOverall = overallSigma && overallSigma > 0 ? overallSigma : null;

  const cp = sigmaWithin && lsl !== null && usl !== null ? (usl - lsl) / (6 * sigmaWithin) : null;
  const cpk = sigmaWithin
    ? lsl !== null && usl !== null
      ? Math.min((usl - mean) / (3 * sigmaWithin), (mean - lsl) / (3 * sigmaWithin))
      : usl !== null
        ? (usl - mean) / (3 * sigmaWithin)
        : lsl !== null
          ? (mean - lsl) / (3 * sigmaWithin)
          : null
    : null;
  const pp = sigmaOverall && lsl !== null && usl !== null ? (usl - lsl) / (6 * sigmaOverall) : null;
  const ppk = sigmaOverall
    ? lsl !== null && usl !== null
      ? Math.min((usl - mean) / (3 * sigmaOverall), (mean - lsl) / (3 * sigmaOverall))
      : usl !== null
        ? (usl - mean) / (3 * sigmaOverall)
        : lsl !== null
          ? (mean - lsl) / (3 * sigmaOverall)
          : null
    : null;

  let below = 0;
  let above = 0;
  for (const value of values) {
    if (lsl !== null && value < lsl) below += 1;
    if (usl !== null && value > usl) above += 1;
  }
  const bounded = lsl !== null || usl !== null;

  return {
    cp,
    cpk,
    pp,
    ppk,
    withinSigma: sigmaWithin,
    overallSigma: sigmaOverall,
    inSpec: bounded ? values.length - below - above : null,
    below,
    above,
    total: values.length,
  };
}

export type ShapeDiagnostics = {
  skewness: number | null;
  autocorrelation: number | null;
};

/** Skewness and lag-1 autocorrelation, skipping pairs separated by a gap. */
export function shapeDiagnostics(series: SeriesValue[]): ShapeDiagnostics {
  const values = presentValues(series);
  let skewness: number | null = null;
  if (values.length >= 3) {
    const mean = meanOf(values);
    const m2 = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const m3 = values.reduce((sum, value) => sum + (value - mean) ** 3, 0) / values.length;
    if (m2 > 0) skewness = m3 / m2 ** 1.5;
  }
  const pairs: [number, number][] = [];
  for (let i = 1; i < series.length; i++) {
    const previous = series[i - 1];
    const value = series[i];
    if (previous !== null && value !== null) pairs.push([previous, value]);
  }
  let autocorrelation: number | null = null;
  if (pairs.length >= 3) {
    const left = pairs.map((pair) => pair[0]);
    const right = pairs.map((pair) => pair[1]);
    const meanLeft = meanOf(left);
    const meanRight = meanOf(right);
    let covariance = 0;
    let varianceLeft = 0;
    let varianceRight = 0;
    for (let i = 0; i < pairs.length; i++) {
      covariance += (left[i] - meanLeft) * (right[i] - meanRight);
      varianceLeft += (left[i] - meanLeft) ** 2;
      varianceRight += (right[i] - meanRight) ** 2;
    }
    if (varianceLeft > 0 && varianceRight > 0) autocorrelation = covariance / Math.sqrt(varianceLeft * varianceRight);
  }
  return { skewness, autocorrelation };
}

/** Unique rule signals for a compact summary: count and first offending point. */
export function ruleSummary(chart: ControlChart): { rule: number; label: string; count: number; first: number }[] {
  const map = new Map<number, { rule: number; label: string; count: number; first: number }>();
  for (const violation of chart.violations) {
    const entry = map.get(violation.rule);
    if (entry) entry.count += 1;
    else map.set(violation.rule, { rule: violation.rule, label: violation.label, count: 1, first: violation.index });
  }
  return Array.from(map.values()).sort((a, b) => a.rule - b.rule);
}

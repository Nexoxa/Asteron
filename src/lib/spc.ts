/**
 * Statistical process control for a numeric column.
 *
 * Individuals charts use the average moving range (MR-bar / d2 with n = 2) as
 * the short-term sigma estimate; X-bar/R charts use R-bar / d2(n) with the
 * standard A2, D3 and D4 constants for subgroup sizes 2–10. Capability uses
 * that within-subgroup sigma for Cp/Cpk and the overall sample deviation for
 * Pp/Ppk, so the two pairs answer different questions. Nelson rules are
 * evaluated against the chart centre and sigma.
 */

export type ControlPoint = { index: number; value: number; out: boolean };

export type ControlViolation = { rule: number; label: string; index: number };

export type ControlChart = {
  points: ControlPoint[];
  center: number;
  ucl: number;
  lcl: number;
  sigma: number;
  violations: ControlViolation[];
};

export type IndividualsResult = {
  individuals: ControlChart;
  movingRange: ControlChart;
  mean: number;
  mrBar: number;
};

export type SubgroupResult = {
  xbar: ControlChart;
  range: ControlChart;
  groups: number;
  skipped: number;
  grandMean: number;
  rBar: number;
  size: number;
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

function points(values: number[], center: number, ucl: number, lcl: number): ControlPoint[] {
  return values.map((value, index) => ({ index, value, out: value > ucl || value < lcl }));
}

function nelson(values: number[], center: number, sigma: number): ControlViolation[] {
  const found: ControlViolation[] = [];
  if (!(sigma > 0) || values.length < 2) return found;
  const z = values.map((value) => (value - center) / sigma);
  const push = (rule: number, label: string, index: number) => found.push({ rule, label, index });

  if (values.length >= 1) z.forEach((value, index) => { if (Math.abs(value) > 3) push(1, 'Beyond 3σ', index); });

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

export function individualsChart(values: number[]): IndividualsResult {
  const mean = meanOf(values);
  const ranges = values.slice(1).map((value, index) => Math.abs(value - values[index]));
  const mrBar = meanOf(ranges);
  const sigma = mrBar / D2[2];
  const ucl = mean + 3 * sigma;
  const lcl = mean - 3 * sigma;
  const mrUcl = D4[2] * mrBar;
  const mrCenter = mrBar;
  return {
    mean,
    mrBar,
    individuals: {
      points: points(values, mean, ucl, lcl),
      center: mean,
      ucl,
      lcl,
      sigma,
      violations: nelson(values, mean, sigma),
    },
    movingRange: {
      points: ranges.map((value, index) => ({ index, value, out: value > mrUcl || value < 0 })),
      center: mrCenter,
      ucl: mrUcl,
      lcl: 0,
      sigma: mrBar / D2[2],
      violations: [],
    },
  };
}

export function subgroups(values: number[], size: number): number[][] {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const groups: number[][] = [];
  for (let i = 0; i + width <= values.length; i += width) groups.push(values.slice(i, i + width));
  return groups;
}

export function xbarRChart(values: number[], size: number): SubgroupResult {
  const width = Math.max(2, Math.min(10, Math.round(size)));
  const groups = subgroups(values, width);
  const means = groups.map((group) => meanOf(group));
  const ranges = groups.map((group) => Math.max(...group) - Math.min(...group));
  const grandMean = meanOf(means);
  const rBar = meanOf(ranges);
  const sigma = rBar / D2[width];
  const xbarUcl = grandMean + A2[width] * rBar;
  const xbarLcl = grandMean - A2[width] * rBar;
  const rangeUcl = D4[width] * rBar;
  const rangeLcl = D3[width] * rBar;
  return {
    size: width,
    groups: groups.length,
    skipped: values.length - groups.length * width,
    grandMean,
    rBar,
    xbar: {
      points: points(means, grandMean, xbarUcl, xbarLcl),
      center: grandMean,
      ucl: xbarUcl,
      lcl: xbarLcl,
      sigma,
      violations: nelson(means, grandMean, A2[width] * rBar / 3),
    },
    range: {
      points: points(ranges, rBar, rangeUcl, rangeLcl),
      center: rBar,
      ucl: rangeUcl,
      lcl: rangeLcl,
      sigma: rBar / D2[width],
      violations: [],
    },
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

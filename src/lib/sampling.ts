import { mean, percentile, stdDev } from './stats';
import { normalQuantile } from './distribution';
import { tCritical } from './tests';

/**
 * Sampling analysis: confidence intervals for a mean, the sample size needed
 * for a target margin of error, and a reproducible bootstrap distribution.
 *
 * The bootstrap uses a seeded PRNG (mulberry32), so the same values, level and
 * seed always produce the same resampled means. That keeps the panel's output
 * inspectable and the tests deterministic.
 */

export type MeanInterval = {
  mean: number;
  sd: number;
  se: number;
  critical: number;
  margin: number;
  low: number;
  high: number;
  level: number;
  n: number;
};

function usableValues(values: number[]): number[] {
  return values.filter((value) => Number.isFinite(value));
}

function checkLevel(level: number): void {
  if (!(level > 0) || !(level < 1)) throw new Error('The confidence level must be between 0 and 1.');
}

/** t-based confidence interval for a population mean. */
export function meanConfidenceInterval(values: number[], level = 0.95): MeanInterval {
  checkLevel(level);
  const usable = usableValues(values);
  if (usable.length < 2) throw new Error('A confidence interval needs at least two values.');
  const avg = mean(usable);
  const sd = stdDev(usable);
  const se = sd / Math.sqrt(usable.length);
  const critical = tCritical(usable.length - 1, 1 - (1 - level) / 2);
  const margin = critical * se;
  return {
    mean: avg,
    sd,
    se,
    critical,
    margin,
    low: avg - margin,
    high: avg + margin,
    level,
    n: usable.length,
  };
}

/**
 * Smallest sample size whose t-based half-width is at most `margin`, assuming
 * the supplied standard deviation. Starts from the normal approximation and
 * refines with the t critical value until the size is stable.
 */
export function requiredSampleSize(sd: number, margin: number, level = 0.95): number {
  checkLevel(level);
  if (!(sd > 0)) throw new Error('A sample-size estimate needs a positive standard deviation.');
  if (!(margin > 0)) throw new Error('The target margin of error must be greater than zero.');
  const probability = 1 - (1 - level) / 2;
  const z = normalQuantile(probability);
  let size = Math.max(2, Math.ceil(((z * sd) / margin) ** 2));
  for (let iteration = 0; iteration < 50; iteration++) {
    const next = Math.max(
      2,
      Math.ceil(((tCritical(size - 1, probability) * sd) / margin) ** 2)
    );
    if (next === size) break;
    size = next;
  }
  return size;
}

/** Deterministic 32-bit PRNG in [0, 1). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export type Bootstrap = {
  means: number[];
  low: number;
  high: number;
  mean: number;
  level: number;
  resamples: number;
  seed: number;
};

/** Percentile bootstrap of the sample mean. */
export function bootstrapMeans(
  values: number[],
  options: { resamples?: number; seed?: number; level?: number } = {}
): Bootstrap {
  const usable = usableValues(values);
  if (usable.length < 2) throw new Error('A bootstrap needs at least two values.');
  const level = options.level ?? 0.95;
  checkLevel(level);
  const resamples = Math.max(1, Math.min(20000, Math.round(options.resamples ?? 1000)));
  const seed = Math.round(options.seed ?? 1);
  const random = mulberry32(seed);
  const means: number[] = [];
  for (let sample = 0; sample < resamples; sample++) {
    let total = 0;
    for (let index = 0; index < usable.length; index++) {
      total += usable[Math.floor(random() * usable.length)];
    }
    means.push(total / usable.length);
  }
  means.sort((a, b) => a - b);
  return {
    means,
    low: percentile(means, ((1 - level) / 2) * 100),
    high: percentile(means, ((1 + level) / 2) * 100),
    mean: mean(usable),
    level,
    resamples,
    seed,
  };
}

export function extent(values: number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === Infinity) return [0, 1];
  if (min === max) return [min - 1, max + 1];
  return [min, max];
}

export function linTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min];
  const span = max - min;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 1e-6; v += step) out.push(Math.round(v / step) * step);
  if (!out.length) out.push(min, max);
  return out;
}

export function logTicks(min: number, max: number): number[] {
  const lo = Math.floor(Math.log10(Math.max(min, 1e-12)));
  const hi = Math.ceil(Math.log10(Math.max(max, 1e-12)));
  const out: number[] = [];
  for (let e = lo; e <= hi; e++) {
    for (const m of [1, 2, 5]) {
      const v = m * Math.pow(10, e);
      if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
    }
  }
  if (out.length > 14) return out.filter((v) => Number.isFinite(Math.log10(v)) && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9);
  return out;
}

export function fmt(n: number, opts: { money?: boolean; compact?: boolean; digits?: number } = {}): string {
  if (!Number.isFinite(n)) return '—';
  const { money, compact, digits } = opts;
  let body: string;
  const abs = Math.abs(n);
  if (compact && abs >= 1e9) body = trim(n / 1e9) + 'B';
  else if (compact && abs >= 1e6) body = trim(n / 1e6) + 'M';
  else if (compact && abs >= 1000) body = trim(n / 1000) + 'k';
  else if (digits !== undefined) body = n.toFixed(digits);
  else if (abs >= 1000) body = n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  else body = String(Math.round(n * 100) / 100);
  return (money ? '$' : '') + body;
}

function trim(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Max of a possibly huge numeric sequence without spreading it into arguments. */
export function safeMax(values: ArrayLike<number>, fallback = 0): number {
  let best = fallback;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (Number.isFinite(value) && value > best) best = value;
  }
  return best;
}

export function safeMin(values: ArrayLike<number>, fallback = 0): number {
  let best = fallback;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (Number.isFinite(value) && value < best) best = value;
  }
  return best;
}

export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(max)));
  const n = max / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
}

export function median(values: number[]): number {
  return quantile([...values].sort((a, b) => a - b), 0.5);
}

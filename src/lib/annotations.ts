export type Domain = [number, number];

/** A band entered high-to-low still shades the same range. */
export function orderedBand(from: number, to: number): [number, number] {
  return from <= to ? [from, to] : [to, from];
}

/**
 * The part of a band that overlaps the visible domain, or null when the band
 * sits entirely outside it. Both ends are inclusive, so a band touching the
 * edge still draws.
 */
export function bandExtent(from: number, to: number, domain: Domain): [number, number] | null {
  const [lo, hi] = orderedBand(from, to);
  const start = Math.max(lo, domain[0]);
  const end = Math.min(hi, domain[1]);
  return end < start ? null : [start, end];
}

export function inDomain(value: number, domain: Domain): boolean {
  return Number.isFinite(value) && value >= domain[0] && value <= domain[1];
}

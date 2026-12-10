export const PALETTE = [
  '#2ba3ae',
  '#e8388f',
  '#7cc242',
  '#e2c31b',
  '#d08318',
  '#5578b5',
  '#9a5bd0',
  '#e0473c',
  '#22a06b',
  '#7f8c8d',
  '#0f7f8a',
  '#c2683a',
];

// Series colors the reader can switch in Appearance. The order is the color
// order, so a palette with enough colors keeps the same series stable.
export const SERIES_PALETTES = {
  default: PALETTE,
  colorblind: ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#56b4e9', '#d55e00', '#f0e442', '#000000'],
  warm: ['#c1440e', '#e07a1f', '#f2b134', '#a63d40', '#7f4f24', '#d96c5f', '#e8a87c', '#8c2f39'],
  cool: ['#1d4e89', '#2ba3ae', '#5c6bc0', '#0f7f8a', '#6a4c93', '#3a9bd5', '#22a06b', '#4b6584'],
} as const;

export type SeriesPaletteName = keyof typeof SERIES_PALETTES;

let seriesColors: readonly string[] = PALETTE;

/** Charts read this at render; change it before a render pass, then remount them. */
export function setSeriesPalette(name: SeriesPaletteName): void {
  seriesColors = SERIES_PALETTES[name] ?? PALETTE;
}

export function resetSeriesPalette(): void {
  seriesColors = PALETTE;
}

export function activeSeriesPalette(): readonly string[] {
  return seriesColors;
}

export function colorMap(keys: string[]): Record<string, string> {
  const sorted = [...keys].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const map: Record<string, string> = {};
  sorted.forEach((k, i) => (map[k] = seriesColors[i % seriesColors.length]));
  return map;
}

export function ramp(t: number): string {
  // blue (low) -> near-white (mid) -> crimson (high)
  const x = Math.max(0, Math.min(1, t));
  const hex = (c: number) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0');
  let r: number, g: number, b: number;
  if (x < 0.5) {
    const k = x / 0.5;
    r = 46 + (247 - 46) * k;
    g = 111 + (247 - 111) * k;
    b = 176 + (247 - 176) * k;
  } else {
    const k = (x - 0.5) / 0.5;
    r = 247 + (178 - 247) * k;
    g = 247 + (40 - 247) * k;
    b = 247 + (56 - 247) * k;
  }
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

const CONTINUOUS_STOPS = ['#2f6fb0', '#7c5bb8', '#d1495b', '#7a1526'];
const HEAT_STOPS = ['#fff7bc', '#fee391', '#fec44f', '#fd8d3c', '#e34a33', '#99000d'];

/** Interpolates a list of hex stops. Use for numeric color columns and density surfaces. */
export function gradientColor(stops: string[], t: number): string {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const k = x - i;
  const parse = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const a = parse(stops[i]);
  const b = parse(stops[i + 1]);
  const hex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${hex(a[0] + (b[0] - a[0]) * k)}${hex(a[1] + (b[1] - a[1]) * k)}${hex(a[2] + (b[2] - a[2]) * k)}`;
}

export function continuousRamp(t: number): string {
  return gradientColor(CONTINUOUS_STOPS, t);
}

export function heatRamp(t: number): string {
  return gradientColor(HEAT_STOPS, t);
}

export function gradientCss(stops: string[], direction = 'to top'): string {
  return `linear-gradient(${direction}, ${stops.join(', ')})`;
}

export const CONTINUOUS_COLORS = CONTINUOUS_STOPS;
export const HEAT_COLORS = HEAT_STOPS;

export function shade(hexColor: string, factor: number): string {
  const h = hexColor.replace('#', '');
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(parseInt(h.slice(0, 2), 16) * factor)},${clamp(parseInt(h.slice(2, 4), 16) * factor)},${clamp(parseInt(h.slice(4, 6), 16) * factor)})`;
}

export function alpha(hexColor: string, a: number): string {
  const h = hexColor.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

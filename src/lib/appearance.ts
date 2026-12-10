import { SERIES_PALETTES, type SeriesPaletteName } from './colors';

/**
 * Local interface appearance.
 *
 * The theme, accent and series palette belong to this browser profile, not to
 * the analysis document, so the same document opens with each person's own
 * appearance. Nothing here leaves the machine.
 */

export type ThemeName = 'light' | 'dim' | 'contrast';
export type AccentName = 'teal' | 'blue' | 'violet' | 'rose' | 'amber' | 'slate';

export type Appearance = {
  theme: ThemeName;
  palette: SeriesPaletteName;
  accent: AccentName;
  reducedMotion: boolean;
};

export const APPEARANCE_KEY = 'asteron.appearance';

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'light',
  palette: 'default',
  accent: 'teal',
  reducedMotion: false,
};

export const THEMES: { name: ThemeName; label: string; description: string }[] = [
  { name: 'light', label: 'Light', description: 'White cards on a pale workspace.' },
  { name: 'dim', label: 'Dim workspace', description: 'Dark chrome and canvas. Cards stay light so chart marks keep contrast.' },
  { name: 'contrast', label: 'High contrast', description: 'Strong borders, darker text and a thicker focus ring.' },
];

export const PALETTE_INFO: Record<SeriesPaletteName, { label: string; description: string }> = {
  default: { label: 'Default', description: 'The shared teal, pink and green series colors.' },
  colorblind: { label: 'Color-blind safe', description: 'The Okabe–Ito set, readable with common color vision deficiencies.' },
  warm: { label: 'Warm', description: 'Amber, clay and rust for warm reports.' },
  cool: { label: 'Cool', description: 'Blue, indigo and green for cool reports.' },
};

export const ACCENTS: Record<
  AccentName,
  { label: string; accent: string; bright: string; weak: string; ink: string }
> = {
  teal: { label: 'Teal', accent: '#187f8a', bright: '#2ba3ae', weak: '#e8f4f5', ink: '#106b74' },
  blue: { label: 'Blue', accent: '#2563a8', bright: '#3b82c4', weak: '#e8f1fa', ink: '#1d4e89' },
  violet: { label: 'Violet', accent: '#6d4aa8', bright: '#8b65c9', weak: '#f1ebfa', ink: '#54378a' },
  rose: { label: 'Rose', accent: '#a83a62', bright: '#c95b83', weak: '#fbeaf0', ink: '#852c4b' },
  amber: { label: 'Amber', accent: '#a86a12', bright: '#c98a2b', weak: '#fbf1de', ink: '#7d4d0b' },
  slate: { label: 'Slate', accent: '#4a5a6a', bright: '#6b7d8e', weak: '#edf1f5', ink: '#35434f' },
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const THEME_NAMES = THEMES.map((theme) => theme.name);
const PALETTE_NAMES = Object.keys(SERIES_PALETTES) as SeriesPaletteName[];
const ACCENT_NAMES = Object.keys(ACCENTS) as AccentName[];

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function storageOrNull(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Read a stored appearance. Unknown or damaged values fall back one field at a time. */
export function parseAppearance(raw: string | null): Appearance {
  if (!raw) return { ...DEFAULT_APPEARANCE };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
  if (!isObject(value)) return { ...DEFAULT_APPEARANCE };
  return {
    theme: THEME_NAMES.includes(value.theme as ThemeName) ? (value.theme as ThemeName) : DEFAULT_APPEARANCE.theme,
    palette: PALETTE_NAMES.includes(value.palette as SeriesPaletteName)
      ? (value.palette as SeriesPaletteName)
      : DEFAULT_APPEARANCE.palette,
    accent: ACCENT_NAMES.includes(value.accent as AccentName)
      ? (value.accent as AccentName)
      : DEFAULT_APPEARANCE.accent,
    reducedMotion: typeof value.reducedMotion === 'boolean' ? value.reducedMotion : DEFAULT_APPEARANCE.reducedMotion,
  };
}

export function loadAppearance(storage?: StorageLike | null): Appearance {
  const target = storageOrNull(storage);
  if (!target) return { ...DEFAULT_APPEARANCE };
  try {
    return parseAppearance(target.getItem(APPEARANCE_KEY));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function saveAppearance(appearance: Appearance, storage?: StorageLike | null): boolean {
  const target = storageOrNull(storage);
  if (!target) return false;
  try {
    target.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
    return true;
  } catch {
    return false;
  }
}

/**
 * Attributes for the document root. The CSS uses `data-theme` and
 * `data-motion`; the accent variables override the base stylesheet.
 */
export function appearanceAttributes(appearance: Appearance): {
  theme: ThemeName;
  motion: 'reduce' | 'full';
  variables: Record<string, string>;
} {
  const accent = ACCENTS[appearance.accent] ?? ACCENTS.teal;
  return {
    theme: appearance.theme,
    motion: appearance.reducedMotion ? 'reduce' : 'full',
    variables: {
      '--accent': accent.accent,
      '--accent-bright': accent.bright,
      '--accent-weak': accent.weak,
      '--accent-ink': accent.ink,
    },
  };
}

export function paletteColors(name: SeriesPaletteName): readonly string[] {
  return SERIES_PALETTES[name] ?? SERIES_PALETTES.default;
}

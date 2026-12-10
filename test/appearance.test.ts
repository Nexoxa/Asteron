import { describe, expect, it } from 'vitest';
import {
  ACCENTS,
  APPEARANCE_KEY,
  DEFAULT_APPEARANCE,
  PALETTE_INFO,
  appearanceAttributes,
  loadAppearance,
  paletteColors,
  parseAppearance,
  saveAppearance,
} from '../src/lib/appearance';
import { PALETTE, SERIES_PALETTES, colorMap, resetSeriesPalette, setSeriesPalette } from '../src/lib/colors';

const hex = /^#[0-9a-f]{6}$/i;

function memoryStorage(initial = '') {
  let value = initial;
  return {
    getItem: (key: string) => (key === APPEARANCE_KEY ? value : null),
    setItem: (key: string, next: string) => {
      value = next;
    },
    read: () => value,
  };
}

describe('appearance storage', () => {
  it('falls back to the defaults for missing or damaged values', () => {
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance('not json')).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance('[]')).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance(JSON.stringify({ theme: 'neon', palette: 'unknown', accent: 4 }))).toEqual(
      DEFAULT_APPEARANCE
    );
  });

  it('keeps each valid field when another field is invalid', () => {
    const parsed = parseAppearance(JSON.stringify({ theme: 'dim', palette: 'warm', accent: 'x', reducedMotion: true }));
    expect(parsed).toEqual({ theme: 'dim', palette: 'warm', accent: 'teal', reducedMotion: true });
  });

  it('round-trips through storage and reports a failed write', () => {
    const storage = memoryStorage();
    const appearance = { theme: 'contrast' as const, palette: 'cool' as const, accent: 'rose' as const, reducedMotion: true };
    expect(saveAppearance(appearance, storage)).toBe(true);
    expect(loadAppearance(storage)).toEqual(appearance);
    expect(loadAppearance(memoryStorage('{broken'))).toEqual(DEFAULT_APPEARANCE);
    expect(saveAppearance(appearance, { getItem: () => null, setItem: () => { throw new Error('full'); } })).toBe(false);
  });
});

describe('appearance attributes and palettes', () => {
  it('maps every theme and accent to root attributes', () => {
    const attributes = appearanceAttributes({ ...DEFAULT_APPEARANCE, theme: 'dim', accent: 'violet', reducedMotion: true });
    expect(attributes.theme).toBe('dim');
    expect(attributes.motion).toBe('reduce');
    expect(attributes.variables['--accent']).toBe(ACCENTS.violet.accent);
    expect(attributes.variables['--accent-bright']).toBe(ACCENTS.violet.bright);
    expect(attributes.variables['--accent-ink']).toBe(ACCENTS.violet.ink);
    expect(appearanceAttributes({ ...DEFAULT_APPEARANCE, reducedMotion: false }).motion).toBe('full');
  });

  it('offers four palettes with at least eight distinct valid colors', () => {
    for (const name of Object.keys(SERIES_PALETTES) as (keyof typeof SERIES_PALETTES)[]) {
      const colors = paletteColors(name);
      expect(colors.length).toBeGreaterThanOrEqual(8);
      expect(new Set(colors).size).toBe(colors.length);
      colors.forEach((color) => expect(color).toMatch(hex));
      expect(PALETTE_INFO[name]).toBeDefined();
    }
    expect(paletteColors('default')).toEqual(PALETTE);
    expect(paletteColors('default')).not.toEqual(paletteColors('warm'));
  });

  it('switches the series colors used by charts', () => {
    resetSeriesPalette();
    expect(colorMap(['A'])['A']).toBe(paletteColors('default')[0]);
    setSeriesPalette('colorblind');
    expect(colorMap(['A'])['A']).toBe(paletteColors('colorblind')[0]);
    resetSeriesPalette();
    expect(colorMap(['A'])['A']).toBe(paletteColors('default')[0]);
  });
});

import { describe, expect, it } from 'vitest';
import { regionKey } from '../src/lib/geo';

describe('regionKey', () => {
  it('expands USPS state codes to the bundled basemap names', () => {
    expect(regionKey('NY')).toBe('new york');
    expect(regionKey(' ca ')).toBe('california');
    expect(regionKey('DC')).toBe('district of columbia');
  });

  it('keeps full names and country names, ignoring case and padding', () => {
    expect(regionKey('New York')).toBe('new york');
    expect(regionKey('  Texas ')).toBe('texas');
    expect(regionKey('France')).toBe('france');
  });

  it('returns an empty key for blank values so unmapped rows are skipped', () => {
    expect(regionKey('')).toBe('');
    expect(regionKey('   ')).toBe('');
  });
});

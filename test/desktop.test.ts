import { describe, expect, it } from 'vitest';
import {
  ABOUT_CAPABILITIES,
  APP_VERSION,
  STATUS_LABELS,
  platformLabel,
  runtimeSummary,
  type DesktopInfo,
} from '../src/lib/desktop';

const win: DesktopInfo = {
  version: '2.41.0',
  electron: '45.5.0',
  chrome: '142.0.0.0',
  node: '24.0.0',
  platform: 'win32',
  packaged: true,
};

describe('desktop build information', () => {
  it('reports the installed build and native shell', () => {
    expect(platformLabel(win)).toBe('Windows desktop build');
    expect(platformLabel(null)).toBe('Browser build');
    expect(runtimeSummary(win)).toBe('Electron 45.5.0 · Chromium 142.0.0.0 · Node 24.0.0 · installed package');
    expect(runtimeSummary({ ...win, packaged: false })).toContain('development build');
    expect(runtimeSummary(null)).toContain('No native shell');
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('maps every desktop scope item with an honest status', () => {
    expect(ABOUT_CAPABILITIES.map((entry) => entry.name)).toEqual([
      'Windows desktop analyst experience',
      'Advanced analytical authoring',
      'Data preparation',
      'Visualization creation',
      'Statistical analysis',
      'Scripting and data functions',
      'Analysis configuration',
      'Extension support according to the installed version',
    ]);
    expect(ABOUT_CAPABILITIES.map((entry) => entry.status)).toEqual([
      'built-in',
      'built-in',
      'built-in',
      'built-in',
      'built-in',
      'integration',
      'built-in',
      'not-installed',
    ]);
    for (const entry of ABOUT_CAPABILITIES) {
      expect(entry.detail.length).toBeGreaterThan(20);
      expect(STATUS_LABELS[entry.status]).toBeTruthy();
    }
  });
});

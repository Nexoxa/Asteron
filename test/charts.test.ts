import { describe, expect, it } from 'vitest';
import { CHART_COMPONENTS, VIZ_CATALOG } from '../src/charts/registry';
import { analysisFor, buildDataset } from '../src/lib/data';
import type { VizType } from '../src/lib/types';

describe('chart catalog', () => {
  it('has a unique catalog entry and renderer for every chart type', () => {
    const catalogTypes = VIZ_CATALOG.map((meta) => meta.type);
    expect(VIZ_CATALOG).toHaveLength(29);
    expect(new Set(catalogTypes).size).toBe(catalogTypes.length);
    expect(Object.keys(CHART_COMPONENTS).sort()).toEqual([...catalogTypes].sort());
    expect(VIZ_CATALOG.every((meta) => meta.label.length > 0)).toBe(true);
  });

  it('includes all ten core visualization types', () => {
    const core: VizType[] = ['bar', 'line', 'scatter', 'map', 'kpi', 'waterfall', 'pareto', 'beeswarm', 'gantt', 'donut'];
    const catalogTypes = VIZ_CATALOG.map((meta) => meta.type);
    for (const type of core) expect(catalogTypes).toContain(type);
  });

  it('keeps every bundled analysis renderable', () => {
    for (const sample of ['retail', 'banking', 'assay', 'marketing']) {
      const pages = analysisFor(buildDataset(sample));
      expect(pages.length).toBeGreaterThan(0);
      for (const page of pages) {
        expect(page.vizzes.length).toBeGreaterThan(0);
        for (const viz of page.vizzes) {
          expect(CHART_COMPONENTS[viz.type], `missing renderer for ${viz.type}`).toBeTypeOf('function');
        }
      }
    }
  });
});

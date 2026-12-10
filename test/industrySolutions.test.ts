import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, SAMPLES } from '../src/lib/data';
import { INDUSTRY_SOLUTIONS, solutionNeedsFile } from '../src/lib/industrySolutions';

const inventory = JSON.parse(readFileSync('docs/features.json', 'utf8'));
const subsection = inventory.sections
  .flatMap((section: any) => section.subsections)
  .find((entry: any) => entry.id === '19.5');

describe('industry solutions catalog', () => {
  it('covers every capability in issue 19.5 in order', () => {
    expect(subsection).toBeTruthy();
    expect(INDUSTRY_SOLUTIONS.map((solution) => solution.industry)).toEqual(subsection.features);
  });

  it('has unique ids and a title, description, focus and workspace for each entry', () => {
    expect(new Set(INDUSTRY_SOLUTIONS.map((solution) => solution.id)).size).toBe(13);
    for (const solution of INDUSTRY_SOLUTIONS) {
      expect(solution.id).toMatch(/^[a-z0-9-]+$/);
      expect(solution.title.length).toBeGreaterThan(3);
      expect(solution.description.length).toBeGreaterThan(20);
      expect(solution.focus.length).toBeGreaterThanOrEqual(3);
      expect(['Statistics', 'Explore', 'Process', 'What-if']).toContain(solution.workspace);
    }
  });

  it('maps every bundled sample to a real sample that builds rows', () => {
    const sampleKeys = new Set(SAMPLES.map((sample) => sample.key));
    for (const solution of INDUSTRY_SOLUTIONS) {
      if (solution.sample) {
        expect(sampleKeys.has(solution.sample), solution.id).toBe(true);
        expect(buildDataset(solution.sample).rows.length, solution.id).toBeGreaterThan(0);
      }
    }
  });

  it('requires a local file for healthcare because no patient data is bundled', () => {
    const healthcare = INDUSTRY_SOLUTIONS.find((solution) => solution.id === 'healthcare');
    expect(healthcare).toBeTruthy();
    expect(healthcare?.sample).toBeNull();
    expect(healthcare?.prerequisite).toMatch(/de-identified/i);
    expect(solutionNeedsFile(healthcare!)).toBe(true);
    expect(INDUSTRY_SOLUTIONS.filter((solution) => !solutionNeedsFile(solution))).toHaveLength(12);
  });

  it('uses the survey sample for the oil and gas path separation reference', () => {
    expect(buildDataset('survey').rows).toHaveLength(14);
    expect(SAMPLES.find((sample) => sample.key === 'survey')?.name).toBe('Well Survey Pad');
  });
});

import type { Page } from './types';
import { pageComponents } from './dashboard';

/**
 * A guided interface walks the pages in tab order. It adds no stored state, so
 * an author can build a guide by arranging pages, text and action buttons.
 */

export type GuideStep = {
  pageId: string;
  title: string;
  detail: string;
};

export function guideSteps(pages: Page[]): GuideStep[] {
  return pages.map((page) => {
    const firstLine = page.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0);
    const visuals = page.vizzes.length;
    const components = pageComponents(page).length;
    const counts = [
      visuals ? `${visuals} visual${visuals === 1 ? '' : 's'}` : '',
      components ? `${components} component${components === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    return {
      pageId: page.id,
      title: page.title,
      detail: firstLine?.slice(0, 160) || (counts.length ? counts.join(' · ') : 'No content yet'),
    };
  });
}

export function guideIndex(steps: GuideStep[], pageId: string): number {
  const index = steps.findIndex((step) => step.pageId === pageId);
  return index < 0 ? 0 : index;
}

export function guideMove(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(index) + Math.round(delta)));
}

export function guideProgress(index: number, count: number): string {
  if (count <= 0) return 'No steps';
  return `Step ${Math.min(count, Math.max(1, Math.round(index) + 1))} of ${count}`;
}

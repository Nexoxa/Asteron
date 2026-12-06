import type { Column, Row, VizSpec } from './types';
import {
  missingCount,
  numericColumns,
  numericValues,
  pearson,
  percentile,
  skewness,
  stdDev,
} from './stats';
import { groupNumeric, oneWayAnova } from './tests';

/**
 * Local, explainable exploration recommendations.
 *
 * Everything here is heuristic and runs on the current rows; no data leaves the
 * machine and there is no model call. Each recommendation states why it was
 * made, and visualization recommendations carry a ready-to-add `VizSpec` so the
 * user can act on the suggestion in one step.
 */

export type RecommendationKind = 'relationship' | 'pattern' | 'quality' | 'visualization';

export type Recommendation = {
  id: string;
  kind: RecommendationKind;
  title: string;
  detail: string;
  score: number;
  viz?: Omit<VizSpec, 'id'>;
};

const MAX_CORRELATION_COLUMNS = 6;

function format(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function pText(p: number): string {
  return p < 0.0001 ? 'p < 0.0001' : `p = ${p.toFixed(4)}`;
}

function categoryLevels(rows: Row[], column: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') continue;
    const key = String(raw);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function distinctCount(rows: Row[], column: string): number {
  const values = new Set<string>();
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') continue;
    values.add(String(raw));
  }
  return values.size;
}

/** Numeric column with the largest spread, used for the headline suggestions. */
function widestNumeric(columns: Column[], rows: Row[]): string {
  const numeric = numericColumns(columns);
  let best = numeric[0] ?? '';
  let bestSpread = -1;
  for (const name of numeric) {
    const values = numericValues(rows, name);
    if (values.length < 2) continue;
    const spread = stdDev(values);
    if (spread > bestSpread) {
      best = name;
      bestSpread = spread;
    }
  }
  return best;
}

/** Categorical column with the fewest valid levels inside 2..max. */
function coarsestCategory(columns: Column[], rows: Row[]): { name: string; levels: Map<string, number> } | null {
  const candidates = columns
    .filter((column) => column.type === 'string')
    .map((column) => ({ name: column.name, levels: categoryLevels(rows, column.name) }))
    .filter((entry) => entry.levels.size >= 2 && entry.levels.size <= 12)
    .sort((a, b) => a.levels.size - b.levels.size);
  return candidates[0] ?? null;
}

/** Strongest Pearson pair among a bounded set of numeric columns. */
function strongestPair(columns: Column[], rows: Row[]): { x: string; y: string; r: number } | null {
  const numeric = numericColumns(columns).slice(0, MAX_CORRELATION_COLUMNS);
  let best: { x: string; y: string; r: number } | null = null;
  for (let i = 0; i < numeric.length; i++) {
    for (let j = i + 1; j < numeric.length; j++) {
      const r = pearson(
        rows.map((row) => (row[numeric[i]] === '' ? null : Number(row[numeric[i]]))),
        rows.map((row) => (row[numeric[j]] === '' ? null : Number(row[numeric[j]])))
      );
      if (r === null || !Number.isFinite(r)) continue;
      if (!best || Math.abs(r) > Math.abs(best.r)) best = { x: numeric[i], y: numeric[j], r };
    }
  }
  return best;
}

export function exploreRecommendations(columns: Column[], rows: Row[], limit = 8): Recommendation[] {
  if (!rows.length) {
    return [
      {
        id: 'quality-empty',
        kind: 'quality',
        title: 'No rows in the current scope',
        detail: 'Clear or widen the filters to get recommendations for this dataset.',
        score: 100,
      },
    ];
  }
  const recommendations: Recommendation[] = [];
  const measure = widestNumeric(columns, rows);
  const category = coarsestCategory(columns, rows);
  const dates = columns.filter((column) => column.type === 'date').map((column) => column.name);

  // A strong relationship is the most valuable thing to surface first.
  const pair = strongestPair(columns, rows);
  if (pair && Math.abs(pair.r) >= 0.5) {
    const direction = pair.r >= 0 ? 'positive' : 'negative';
    const strength = Math.abs(pair.r) >= 0.8 ? 'very strong' : Math.abs(pair.r) >= 0.6 ? 'strong' : 'moderate';
    recommendations.push({
      id: `relationship-${pair.x}-${pair.y}`,
      kind: 'relationship',
      title: `${pair.y} and ${pair.x} move together`,
      detail: `Pearson r = ${pair.r.toFixed(3)} — a ${strength} ${direction} linear relationship. A scatter plot with a fitted trend shows the shape and any outliers.`,
      score: 92,
      viz: { type: 'scatter', title: `${pair.y} vs ${pair.x}`, x: pair.x, y: pair.y, trend: true, width: 6, height: 300 },
    });
  }

  // A difference across groups is the next most actionable pattern.
  if (measure && category) {
    try {
      const result = oneWayAnova(groupNumeric(rows, measure, category.name));
      if (result.p < 0.05) {
        recommendations.push({
          id: `group-${measure}-${category.name}`,
          kind: 'pattern',
          title: `${measure} differs across ${category.name}`,
          detail: `One-way ANOVA F(${Array.isArray(result.df) ? result.df.join(', ') : result.df}) = ${format(
            result.statistic
          )}, ${pText(result.p)}. Compare the distributions with a box plot before acting on the difference.`,
          score: 88,
          viz: { type: 'box', title: `${measure} by ${category.name}`, x: category.name, y: measure, width: 6, height: 300 },
        });
      }
    } catch {
      // Degenerate groups are simply not recommended.
    }
  }

  if (category && measure) {
    const top = Array.from(category.levels.entries()).sort((a, b) => b[1] - a[1])[0];
    recommendations.push({
      id: `bar-${measure}-${category.name}`,
      kind: 'visualization',
      title: `Break ${measure} down by ${category.name}`,
      detail: `A bar chart sums ${measure} for each of the ${category.levels.size} ${category.name} groups${
        top ? `; the largest is ${top[0]} with ${top[1].toLocaleString()} rows` : ''
      }.`,
      score: 80,
      viz: {
        type: 'bar',
        title: `${measure} by ${category.name}`,
        x: category.name,
        y: measure,
        agg: 'sum',
        width: 6,
        height: 300,
      },
    });
  }

  if (dates.length && measure) {
    const date = dates[0];
    const values = rows
      .map((row) => (row[date] === null || row[date] === undefined || row[date] === '' ? null : String(row[date])))
      .filter((value): value is string => value !== null)
      .sort();
    recommendations.push({
      id: `line-${measure}-${date}`,
      kind: 'visualization',
      title: `Track ${measure} over ${date}`,
      detail: `A line chart aggregates ${measure} by ${date} across ${values.length.toLocaleString()} dated rows${
        values.length ? ` (${values[0]} to ${values[values.length - 1]})` : ''
      }, making trend and seasonality visible.`,
      score: 78,
      viz: { type: 'line', title: `${measure} over ${date}`, x: date, y: measure, agg: 'sum', width: 12, height: 300 },
    });
  }

  // Crosstab when a second categorical column can break the measure down.
  const otherCategory = columns
    .filter((column) => column.type === 'string' && column.name !== category?.name)
    .map((column) => ({ name: column.name, levels: categoryLevels(rows, column.name) }))
    .filter((entry) => entry.levels.size >= 2 && entry.levels.size <= 8)
    .sort((a, b) => a.levels.size - b.levels.size)[0];
  if (category && otherCategory && measure) {
    recommendations.push({
      id: `crosstab-${measure}-${category.name}-${otherCategory.name}`,
      kind: 'visualization',
      title: `Cross ${category.name} with ${otherCategory.name}`,
      detail: `A cross table shows ${measure} for every ${category.name} × ${otherCategory.name} combination, which is useful when the two groupings interact.`,
      score: 68,
      viz: {
        type: 'crosstable',
        title: `${category.name} × ${otherCategory.name}`,
        x: category.name,
        y: measure,
        colorBy: otherCategory.name,
        agg: 'sum',
        width: 8,
        height: 320,
      },
    });
  }

  // Missing data is a quality issue that changes every downstream result.
  const missing = columns
    .map((column) => ({ name: column.name, missing: missingCount(rows, column.name) }))
    .filter((entry) => entry.missing > 0)
    .sort((a, b) => b.missing - a.missing)
    .slice(0, 2);
  for (const entry of missing) {
    const share = (entry.missing / rows.length) * 100;
    recommendations.push({
      id: `missing-${entry.name}`,
      kind: 'quality',
      title: `${entry.name} has ${entry.missing.toLocaleString()} missing values`,
      detail: `${share.toFixed(1)}% of the ${rows.length.toLocaleString()} rows in scope are blank. Review them in Data → Missing values or handle them in Clean data before drawing conclusions.`,
      score: 74,
    });
  }

  // Outliers and skew in the headline measure.
  if (measure) {
    const values = numericValues(rows, measure);
    const sorted = [...values].sort((a, b) => a - b);
    if (sorted.length >= 4) {
      const q1 = percentile(sorted, 25);
      const q3 = percentile(sorted, 75);
      const iqr = q3 - q1;
      if (iqr > 0) {
        const low = q1 - 1.5 * iqr;
        const high = q3 + 1.5 * iqr;
        const outliers = sorted.filter((value) => value < low || value > high).length;
        if (outliers > 0) {
          recommendations.push({
            id: `outliers-${measure}`,
            kind: 'pattern',
            title: `${outliers.toLocaleString()} outliers in ${measure}`,
            detail: `${((outliers / sorted.length) * 100).toFixed(1)}% of values fall outside 1.5×IQR (${format(
              low
            )} to ${format(high)}). Look at them before comparing averages, or flag them in Clean data.`,
            score: 62,
          });
        }
      }
      const skew = skewness(sorted);
      if (Math.abs(skew) >= 1) {
        recommendations.push({
          id: `skew-${measure}`,
          kind: 'pattern',
          title: `${measure} is strongly ${skew > 0 ? 'right' : 'left'}-skewed`,
          detail: `Skewness ${skew.toFixed(2)}. A median and IQR describe the typical value better than the mean, and a log axis can make the spread readable.`,
          score: 56,
        });
      }
    }
  }

  // A dominant category is worth knowing before comparing groups.
  if (category) {
    const total = Array.from(category.levels.values()).reduce((sum, count) => sum + count, 0);
    const top = Array.from(category.levels.entries()).sort((a, b) => b[1] - a[1])[0];
    if (top && total > 0 && top[1] / total >= 0.6) {
      recommendations.push({
        id: `dominant-${category.name}`,
        kind: 'pattern',
        title: `${top[0]} dominates ${category.name}`,
        detail: `${((top[1] / total) * 100).toFixed(1)}% of rows belong to ${top[0]}, so any comparison across ${category.name} is mostly a comparison with that group.`,
        score: 50,
      });
    }
  }

  // Columns with no variation cannot explain anything.
  for (const column of columns) {
    if (rows.length < 2) break;
    if (distinctCount(rows, column.name) === 1) {
      const value = rows.find((row) => row[column.name] !== '' && row[column.name] != null)?.[column.name];
      recommendations.push({
        id: `constant-${column.name}`,
        kind: 'quality',
        title: `${column.name} has a single value`,
        detail: `Every row has ${value === undefined ? 'the same value' : `"${String(value)}"`}, so the column adds no variation to a chart or a test.`,
        score: 60,
      });
    }
  }

  if (!recommendations.some((item) => item.viz)) {
    recommendations.push({
      id: 'table-rows',
      kind: 'visualization',
      title: 'Browse the rows in scope',
      detail: `A table shows all ${columns.length} columns for the ${rows.length.toLocaleString()} filtered rows and keeps every value auditable while you decide what to chart.`,
      score: 40,
      viz: { type: 'table', title: 'Rows in scope', width: 12, height: 320 },
    });
  }

  return recommendations.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
}

/** Human label for a recommendation kind, used by the Explore panel. */
export function recommendationKindLabel(kind: RecommendationKind): string {
  switch (kind) {
    case 'relationship':
      return 'Relationship';
    case 'pattern':
      return 'Pattern';
    case 'quality':
      return 'Data quality';
    default:
      return 'Visualization';
  }
}


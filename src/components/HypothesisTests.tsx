import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { numericColumns, numericValues } from '../lib/stats';
import {
  andersonDarling,
  categoryCounts,
  chiSquareGoodnessOfFit,
  chiSquareIndependence,
  completeBlocks,
  contingency,
  friedman,
  groupNumeric,
  independentT,
  jarqueBera,
  kruskalWallis,
  levene,
  mannWhitney,
  oneSampleT,
  oneWayAnova,
  oneWayManova,
  pairedT,
  pairedValues,
  twoWayAnova,
  twoWayPoints,
  varianceFTest,
  wilcoxonSignedRank,
  type TestOutcome,
} from '../lib/tests';

type Props = {
  rows: Row[];
  columns: Column[];
  activeColumn: string;
};

type TestId =
  | 'one-sample-t'
  | 'independent-t'
  | 'paired-t'
  | 'anova'
  | 'two-way-anova'
  | 'manova'
  | 'chi-square-gof'
  | 'chi-square-independence'
  | 'mann-whitney'
  | 'wilcoxon'
  | 'kruskal-wallis'
  | 'friedman'
  | 'normality-jb'
  | 'normality-ad'
  | 'levene'
  | 'variance-f';

type TestEntry = { id: TestId; label: string };

const TEST_GROUPS: { label: string; tests: TestEntry[] }[] = [
  {
    label: 'Compare means',
    tests: [
      { id: 'one-sample-t', label: 'One-sample t-test' },
      { id: 'independent-t', label: 'Independent-samples t-test' },
      { id: 'paired-t', label: 'Paired-samples t-test' },
      { id: 'anova', label: 'One-way ANOVA' },
      { id: 'two-way-anova', label: 'Two-way ANOVA' },
      { id: 'manova', label: 'MANOVA (Wilks’ Λ)' },
    ],
  },
  {
    label: 'Categories',
    tests: [
      { id: 'chi-square-gof', label: 'Chi-square goodness-of-fit' },
      { id: 'chi-square-independence', label: 'Chi-square independence' },
    ],
  },
  {
    label: 'Ranks',
    tests: [
      { id: 'mann-whitney', label: 'Mann-Whitney U' },
      { id: 'wilcoxon', label: 'Wilcoxon signed-rank' },
      { id: 'kruskal-wallis', label: 'Kruskal-Wallis H' },
      { id: 'friedman', label: 'Friedman test' },
    ],
  },
  {
    label: 'Assumptions',
    tests: [
      { id: 'normality-jb', label: 'Jarque-Bera normality' },
      { id: 'normality-ad', label: 'Anderson-Darling normality' },
      { id: 'levene', label: 'Levene variance homogeneity' },
      { id: 'variance-f', label: 'Variance F-test' },
    ],
  },
];

const MEASURE_FREE: TestId[] = [
  'chi-square-gof',
  'chi-square-independence',
  'friedman',
  'normality-jb',
  'normality-ad',
];
const FACTOR_TESTS: TestId[] = [
  'independent-t',
  'anova',
  'two-way-anova',
  'manova',
  'chi-square-gof',
  'chi-square-independence',
  'mann-whitney',
  'kruskal-wallis',
  'levene',
];
const TWO_FACTOR_TESTS: TestId[] = ['two-way-anova', 'chi-square-independence'];
const SECOND_NUMERIC_TESTS: TestId[] = ['paired-t', 'wilcoxon', 'variance-f'];
const PICKED_TESTS: TestId[] = ['manova', 'friedman'];

function format(value: number, digits = 3): string {
  if (Number.isNaN(value)) return '—';
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.0001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function pText(p: number): string {
  if (Number.isNaN(p)) return '—';
  return p < 0.0001 ? '< 0.0001' : p.toFixed(4);
}

function formatDf(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function manovaGroups(rows: Row[], factor: string, measures: string[]) {
  const map = new Map<string, number[][]>();
  for (const row of rows) {
    const key = row[factor];
    if (key === null || key === undefined || key === '') continue;
    const vector: number[] = [];
    let complete = true;
    for (const measure of measures) {
      const raw = row[measure];
      const value = Number(raw);
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(value)) {
        complete = false;
        break;
      }
      vector.push(value);
    }
    if (!complete) continue;
    const label = String(key);
    const vectors = map.get(label) ?? [];
    vectors.push(vector);
    map.set(label, vectors);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([name, vectors]) => ({ name, vectors }));
}

export default function HypothesisTests({ rows, columns, activeColumn }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const categorical = useMemo(
    () => columns.filter((column) => column.type !== 'number').map((column) => column.name),
    [columns]
  );
  const [test, setTest] = useState<TestId>('one-sample-t');
  const [measure, setMeasure] = useState('');
  const [factor, setFactor] = useState('');
  const [factorB, setFactorB] = useState('');
  const [second, setSecond] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [mu, setMu] = useState('0');
  const [pooled, setPooled] = useState(false);

  const activeMeasure = useMemo(() => {
    if (numeric.includes(measure)) return measure;
    if (numeric.includes(activeColumn)) return activeColumn;
    return numeric[0] ?? '';
  }, [measure, numeric, activeColumn]);
  /** Categorical columns with at most 12 levels, smallest first, for sensible defaults. */
  const factorCandidates = useMemo(() => {
    const entries = categorical.map((name) => {
      const levels = new Set<string>();
      for (const row of rows) {
        const raw = row[name];
        if (raw === null || raw === undefined || raw === '') continue;
        levels.add(String(raw));
        if (levels.size > 12) break;
      }
      return { name, count: levels.size };
    });
    return entries
      .filter((entry) => entry.count >= 2 && entry.count <= 12)
      .sort((a, b) => a.count - b.count);
  }, [categorical, rows]);
  const activeFactor = useMemo(() => {
    if (categorical.includes(factor)) return factor;
    return factorCandidates[0]?.name ?? categorical[0] ?? '';
  }, [factor, categorical, factorCandidates]);
  const activeFactorB = useMemo(() => {
    if (categorical.includes(factorB) && factorB !== activeFactor) return factorB;
    return (
      factorCandidates.find((entry) => entry.name !== activeFactor)?.name ??
      categorical.find((name) => name !== activeFactor) ??
      ''
    );
  }, [factorB, categorical, activeFactor, factorCandidates]);
  const activeSecond = useMemo(() => {
    if (numeric.includes(second) && second !== activeMeasure) return second;
    return numeric.find((name) => name !== activeMeasure) ?? '';
  }, [second, numeric, activeMeasure]);
  const selectedColumns = useMemo(
    () => (picked === null ? numeric.slice(0, 3) : picked.filter((name) => numeric.includes(name))),
    [picked, numeric]
  );

  const result = useMemo<{ outcome?: TestOutcome; error?: string }>(() => {
    try {
      if (!rows.length) return { error: 'No rows in the current scope to test.' };
      switch (test) {
        case 'one-sample-t': {
          if (!activeMeasure) throw new Error('Pick a numeric measure to test.');
          const target = Number(mu);
          return { outcome: oneSampleT(numericValues(rows, activeMeasure), Number.isFinite(target) ? target : 0) };
        }
        case 'independent-t': {
          if (!activeMeasure || !activeFactor) throw new Error('Pick a numeric measure and a two-level factor.');
          const groups = groupNumeric(rows, activeMeasure, activeFactor);
          if (groups.length !== 2) {
            throw new Error(
              `An independent-samples t-test compares exactly two groups; ${activeFactor} has ${groups.length}. Pick a two-level column or use a one-way ANOVA.`
            );
          }
          return { outcome: independentT(groups[0].values, groups[1].values, { pooled }) };
        }
        case 'paired-t': {
          if (!activeMeasure || !activeSecond) throw new Error('Pick two numeric columns to pair.');
          const pairs = pairedValues(rows, activeMeasure, activeSecond);
          if (pairs.first.length < 2) throw new Error('Too few rows have both values filled in.');
          return { outcome: pairedT(pairs.first, pairs.second) };
        }
        case 'anova': {
          if (!activeMeasure || !activeFactor) throw new Error('Pick a numeric measure and a factor.');
          return { outcome: oneWayAnova(groupNumeric(rows, activeMeasure, activeFactor)) };
        }
        case 'two-way-anova': {
          if (!activeMeasure || !activeFactor || !activeFactorB) {
            throw new Error('Pick a numeric measure and two different factors.');
          }
          return {
            outcome: twoWayAnova(twoWayPoints(rows, activeMeasure, activeFactor, activeFactorB), {
              factorA: activeFactor,
              factorB: activeFactorB,
            }),
          };
        }
        case 'manova': {
          if (selectedColumns.length < 2) throw new Error('Pick at least two dependent variables.');
          if (!activeFactor) throw new Error('Pick a factor with at least two groups.');
          return {
            outcome: oneWayManova(manovaGroups(rows, activeFactor, selectedColumns)),
          };
        }
        case 'chi-square-gof': {
          if (!activeFactor) throw new Error('Pick a categorical column.');
          return { outcome: chiSquareGoodnessOfFit(categoryCounts(rows, activeFactor)) };
        }
        case 'chi-square-independence': {
          if (!activeFactor || !activeFactorB) throw new Error('Pick two different categorical columns.');
          return { outcome: chiSquareIndependence(contingency(rows, activeFactor, activeFactorB)) };
        }
        case 'mann-whitney': {
          if (!activeMeasure || !activeFactor) throw new Error('Pick a numeric measure and a two-level factor.');
          const groups = groupNumeric(rows, activeMeasure, activeFactor);
          if (groups.length !== 2) {
            throw new Error(
              `The Mann-Whitney U test compares exactly two groups; ${activeFactor} has ${groups.length}. Use Kruskal-Wallis for more groups.`
            );
          }
          return { outcome: mannWhitney(groups[0].values, groups[1].values) };
        }
        case 'wilcoxon': {
          if (!activeMeasure || !activeSecond) throw new Error('Pick two numeric columns to pair.');
          const pairs = pairedValues(rows, activeMeasure, activeSecond);
          return { outcome: wilcoxonSignedRank(pairs.first, pairs.second) };
        }
        case 'kruskal-wallis': {
          if (!activeMeasure || !activeFactor) throw new Error('Pick a numeric measure and a factor.');
          return { outcome: kruskalWallis(groupNumeric(rows, activeMeasure, activeFactor)) };
        }
        case 'friedman': {
          if (selectedColumns.length < 3) throw new Error('Pick at least three treatment columns.');
          return { outcome: friedman(completeBlocks(rows, selectedColumns)) };
        }
        case 'normality-jb': {
          if (!activeMeasure) throw new Error('Pick a numeric column.');
          return { outcome: jarqueBera(numericValues(rows, activeMeasure)) };
        }
        case 'normality-ad': {
          if (!activeMeasure) throw new Error('Pick a numeric column.');
          return { outcome: andersonDarling(numericValues(rows, activeMeasure)) };
        }
        case 'levene': {
          if (!activeMeasure || !activeFactor) throw new Error('Pick a numeric measure and a factor.');
          return { outcome: levene(groupNumeric(rows, activeMeasure, activeFactor)) };
        }
        case 'variance-f': {
          if (!activeMeasure || !activeSecond) throw new Error('Pick two numeric columns.');
          return {
            outcome: varianceFTest(numericValues(rows, activeMeasure), numericValues(rows, activeSecond)),
          };
        }
        default:
          return { error: 'Pick a test.' };
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The test could not be computed.' };
    }
  }, [test, rows, activeMeasure, activeSecond, activeFactor, activeFactorB, selectedColumns, mu, pooled]);

  const showMeasure = !MEASURE_FREE.includes(test);
  const showFactor = FACTOR_TESTS.includes(test);
  const showSecondFactor = TWO_FACTOR_TESTS.includes(test);
  const showSecondNumeric = SECOND_NUMERIC_TESTS.includes(test);
  const showPicked = PICKED_TESTS.includes(test);
  const needsCategorical = showFactor && !categorical.length;
  const selectedTest = TEST_GROUPS.flatMap((group) => group.tests).find((entry) => entry.id === test);

  const togglePicked = (name: string) => {
    setPicked(
      selectedColumns.includes(name) ? selectedColumns.filter((entry) => entry !== name) : [...selectedColumns, name]
    );
  };

  return (
    <section className="stat-tests" aria-label="Hypothesis tests">
      <div className="stat-heading">Hypothesis tests</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Test</span>
          <select
            value={test}
            onChange={(event) => setTest(event.target.value as TestId)}
            aria-label="Statistical test"
          >
            {TEST_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.tests.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        {showMeasure && (
          <label className="stat-prob-field">
            <span>{test === 'paired-t' || test === 'wilcoxon' ? 'First column' : 'Measure'}</span>
            <select
              value={activeMeasure}
              onChange={(event) => setMeasure(event.target.value)}
              aria-label="Test measure"
            >
              {numeric.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}

        {showFactor && (
          <label className="stat-prob-field">
            <span>{test === 'chi-square-gof' ? 'Category column' : 'Factor (groups)'}</span>
            <select
              value={activeFactor}
              onChange={(event) => setFactor(event.target.value)}
              aria-label="Test factor"
            >
              {categorical.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}

        {showSecondFactor && (
          <label className="stat-prob-field">
            <span>{test === 'chi-square-independence' ? 'Second category' : 'Second factor'}</span>
            <select
              value={activeFactorB}
              onChange={(event) => setFactorB(event.target.value)}
              aria-label="Test factor B"
            >
              {categorical
                .filter((name) => name !== activeFactor)
                .map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
        )}

        {showSecondNumeric && (
          <label className="stat-prob-field">
            <span>{test === 'variance-f' ? 'Second column' : 'Paired with'}</span>
            <select
              value={activeSecond}
              onChange={(event) => setSecond(event.target.value)}
              aria-label="Second numeric column"
            >
              {numeric
                .filter((name) => name !== activeMeasure)
                .map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
        )}

        {test === 'one-sample-t' && (
          <label className="stat-prob-field">
            <span>Hypothesized mean</span>
            <input
              type="number"
              step="any"
              value={mu}
              onChange={(event) => setMu(event.target.value)}
              aria-label="Hypothesized mean"
            />
          </label>
        )}

        {test === 'independent-t' && (
          <label className="stat-prob-field stat-test-check">
            <span>Variance</span>
            <span className="stat-test-inline">
              <input
                type="checkbox"
                checked={pooled}
                onChange={(event) => setPooled(event.target.checked)}
                aria-label="Assume equal variances"
              />
              Assume equal variances (pooled)
            </span>
          </label>
        )}
      </div>

      {showPicked && (
        <div className="stat-test-checks" role="group" aria-label={test === 'manova' ? 'Dependent variables' : 'Treatments'}>
          <span className="stat-test-checks-label">
            {test === 'manova' ? 'Dependent variables' : 'Treatment columns'}
          </span>
          {numeric.map((name) => (
            <label key={name} className="stat-test-check-item">
              <input
                type="checkbox"
                checked={selectedColumns.includes(name)}
                onChange={() => togglePicked(name)}
              />
              {name}
            </label>
          ))}
        </div>
      )}

      {needsCategorical ? (
        <div className="stat-empty-note">
          {selectedTest?.label ?? 'This test'} needs a categorical column and the dataset has none.
        </div>
      ) : result.error ? (
        <div className="stat-empty-note stat-test-error">{result.error}</div>
      ) : result.outcome ? (
        <div className="stat-test-card" role="status" aria-live="polite">
          <div className={`stat-test-verdict ${result.outcome.significant ? 'significant' : 'quiet'}`}>
            {result.outcome.test} · {result.outcome.significant ? 'significant at 5%' : 'not significant at 5%'}
          </div>
          <div className="stat-grid stat-test-values">
            <div className="stat-cell">
              <span className="stat-label">{result.outcome.statisticLabel}</span>
              <span className="stat-value">{format(result.outcome.statistic)}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">{result.outcome.dfLabel ?? 'df'}</span>
              <span className="stat-value">
                {Array.isArray(result.outcome.df)
                  ? result.outcome.df.map((value) => formatDf(value)).join(', ')
                  : formatDf(result.outcome.df)}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">p-value</span>
              <span className="stat-value">{pText(result.outcome.p)}</span>
            </div>
            {result.outcome.effect && (
              <div className="stat-cell">
                <span className="stat-label">{result.outcome.effect.label}</span>
                <span className="stat-value">{format(result.outcome.effect.value, 4)}</span>
              </div>
            )}
          </div>
          {result.outcome.terms && (
            <table className="stat-test-table">
              <thead>
                <tr>
                  <th>Term</th>
                  <th>F</th>
                  <th>df</th>
                  <th>p</th>
                  <th>η²p</th>
                </tr>
              </thead>
              <tbody>
                {result.outcome.terms.map((term) => (
                  <tr key={term.label}>
                    <th title={term.label}>{term.label}</th>
                    <td>{format(term.statistic)}</td>
                    <td>
                      {term.df1}, {term.df2}
                    </td>
                    <td className={term.p < 0.05 ? 'stat-test-sig' : undefined}>{pText(term.p)}</td>
                    <td>{format(term.effect, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="stat-test-summary">{result.outcome.summary}</p>
          {result.outcome.notes.map((note) => (
            <p className="stat-test-note" key={note}>
              {note}
            </p>
          ))}
        </div>
      ) : null}
      <div className="fp-note">
        Every test runs on the current filtered scope with two-sided p-values and a 5% decision threshold. Rows with a
        missing value in a used column are dropped. Categorical columns are treated as groups; blank group labels are
        ignored. The t-tests default to Welch, the Mann-Whitney and Wilcoxon tests use exact null distributions for small
        untied samples and a continuity-corrected normal approximation otherwise, and the two-way ANOVA uses Type I sums
        of squares in the order A, B, A×B.
      </div>
    </section>
  );
}

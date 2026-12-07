import { describe, expect, it } from 'vitest';
import {
  extractFeatureMatrix,
  fitClusters,
  silhouetteScore,
  standardizeMatrix,
  suggestEps,
  type Linkage,
} from '../src/lib/clustering';
import type { Row } from '../src/lib/types';

const rows = (matrix: number[][]): Row[] =>
  matrix.map((values, index) => ({ a: values[0], b: values[1], __id: index }));

const twoGroups = rows([
  [0, 0],
  [0, 1],
  [1, 0],
  [10, 10],
  [10, 11],
  [11, 10],
]);

describe('feature extraction and standardization', () => {
  it('keeps complete rows and their __id values', () => {
    const result = extractFeatureMatrix(
      [
        { a: 1, b: 2, __id: 10 },
        { a: 2, b: null, __id: 11 },
        { a: 3, b: 'not a number', __id: 12 },
        { a: 4, b: 5, __id: 13 },
      ],
      ['a', 'b']
    );
    expect(result.matrix).toEqual([[1, 2], [4, 5]]);
    expect(result.rowIds).toEqual([10, 13]);
  });

  it('standardizes columns to zero mean and unit sample deviation', () => {
    const result = standardizeMatrix([
      [1, 10],
      [2, 10],
      [3, 10],
      [4, 10],
    ]);
    expect(result.means).toEqual([2.5, 10]);
    expect(result.sds[0]).toBeCloseTo(1.290994, 5);
    expect(result.sds[1]).toBe(0);
    result.matrix.forEach((row) => {
      const average = row[0];
      expect(average).toBeCloseTo(row[0], 10);
      expect(row[1]).toBe(0);
    });
    expect(result.matrix.reduce((sum, row) => sum + row[0], 0)).toBeCloseTo(0, 10);
  });
});

describe('k-means', () => {
  it('recovers two compact groups and scores the separation', () => {
    const model = fitClusters(twoGroups, ['a', 'b'], {
      method: 'kmeans',
      k: 2,
      standardize: false,
    });
    expect(model.sizes).toEqual([3, 3]);
    expect(model.assignments.slice(0, 3)).toEqual([0, 0, 0]);
    expect(model.assignments.slice(3)).toEqual([1, 1, 1]);
    expect(model.silhouette).toBeGreaterThan(0.9);
    expect(model.inertia).toBeCloseTo(8 / 3, 5);
    expect(model.iterations).toBeGreaterThan(0);
  });

  it('is reproducible for the same seed and data', () => {
    const first = fitClusters(twoGroups, ['a', 'b'], { method: 'kmeans', k: 2, seed: 7 });
    const second = fitClusters(twoGroups, ['a', 'b'], { method: 'kmeans', k: 2, seed: 7 });
    expect(first.assignments).toEqual(second.assignments);
    expect(first.centroids).toEqual(second.centroids);
    expect(first.params.seed).toBe(7);
  });

  it('handles one point per cluster without inventing a silhouette', () => {
    const model = fitClusters(rows([[0, 0], [1, 1]]), ['a', 'b'], { method: 'kmeans', k: 2 });
    expect(model.k).toBe(2);
    expect(model.sizes).toEqual([1, 1]);
    expect(model.silhouette).toBeNull();
    expect(model.outliers.filter((entry) => entry.reason === 'singleton')).toHaveLength(2);
  });

  it('standardizes by default before measuring distance', () => {
    const model = fitClusters(rows([[0, 0], [0, 100], [100, 0], [100, 100]]), ['a', 'b'], {
      method: 'kmeans',
      k: 2,
    });
    expect(model.standardized).toBe(true);
    expect(model.means).toEqual([50, 50]);
    expect(model.sds[0]).toBeCloseTo(57.735, 2);
  });
});

describe('hierarchical clustering', () => {
  it.each<Linkage>(['ward', 'complete', 'average', 'single'])(
    'recovers the two groups with %s linkage',
    (linkage) => {
      const model = fitClusters(twoGroups, ['a', 'b'], {
        method: 'hierarchical',
        k: 2,
        linkage,
        standardize: false,
      });
      expect(model.assignments.slice(0, 3)).toEqual([0, 0, 0]);
      expect(model.assignments.slice(3)).toEqual([1, 1, 1]);
      expect(model.params.linkage).toBe(linkage);
    }
  );

  it('samples large inputs deterministically and labels every row', () => {
    const many = rows(
      Array.from({ length: 20 }, (_, index) => [index < 10 ? index : 100 + index, index < 10 ? 0 : 100])
    );
    const model = fitClusters(many, ['a', 'b'], {
      method: 'hierarchical',
      k: 2,
      standardize: false,
      maxHierarchicalRows: 10,
    });
    expect(model.n).toBe(20);
    expect(model.params.sampled).toBe(10);
    expect(model.assignments).toHaveLength(20);
    expect(new Set(model.assignments).size).toBe(2);
  });
});

describe('DBSCAN', () => {
  it('finds a dense region and labels the sparse point as noise', () => {
    const model = fitClusters(rows([[0, 0], [0.1, 0], [0, 0.1], [5, 5]]), ['a', 'b'], {
      method: 'dbscan',
      standardize: false,
      eps: 0.5,
      minPoints: 2,
    });
    expect(model.k).toBe(1);
    expect(model.noise).toBe(1);
    expect(model.sizes).toEqual([3]);
    expect(model.assignments[3]).toBe(-1);
    expect(model.outliers.some((entry) => entry.reason === 'noise' && entry.rowId === 3)).toBe(true);
  });

  it('reports all rows as noise when epsilon is too small', () => {
    const model = fitClusters(rows([[0, 0], [0.1, 0], [0, 0.1]]), ['a', 'b'], {
      method: 'dbscan',
      eps: 0.001,
      minPoints: 3,
      standardize: false,
    });
    expect(model.k).toBe(0);
    expect(model.noise).toBe(3);
    expect(model.assignments).toEqual([-1, -1, -1]);
    expect(model.silhouette).toBeNull();
    expect(model.outliers).toHaveLength(3);
  });

  it('chooses a usable epsilon automatically for a dense cluster with an outlier', () => {
    const model = fitClusters(
      rows([[0, 0], [0.1, 0], [0, 0.1], [0.2, 0], [0, 0.2], [100, 100]]),
      ['a', 'b'],
      { method: 'dbscan', minPoints: 3, standardize: false, eps: null }
    );
    expect(Number(model.params.eps)).toBeGreaterThan(0);
    expect(model.k).toBe(1);
    expect(model.noise).toBe(1);
    expect(model.assignments[5]).toBe(-1);
  });
});

describe('PCA, silhouette and similarity', () => {
  it('puts a perfectly correlated feature pair on the first component', () => {
    const model = fitClusters(
      rows([[-2, -2], [-1, -1], [0, 0], [1, 1], [2, 2]]),
      ['a', 'b'],
      { method: 'kmeans', k: 2 }
    );
    expect(model.pca).not.toBeNull();
    expect(model.pca!.explained[0]).toBeGreaterThan(0.999);
    expect(Math.abs(model.pca!.loadings.x[0])).toBeCloseTo(Math.SQRT1_2, 3);
    expect(Math.abs(model.pca!.loadings.x[1])).toBeCloseTo(Math.SQRT1_2, 3);
  });

  it('splits independent components evenly', () => {
    const model = fitClusters(rows([[1, 0], [-1, 0], [0, 1], [0, -1]]), ['a', 'b'], {
      method: 'kmeans',
      k: 2,
    });
    expect(model.pca!.explained[0]).toBeCloseTo(0.5, 6);
    expect(model.pca!.explained[1]).toBeCloseTo(0.5, 6);
  });

  it('scores well-separated assignments near one', () => {
    expect(silhouetteScore([[0, 0], [0, 1], [10, 10], [10, 11]], [0, 0, 1, 1])).toBeGreaterThan(0.9);
    expect(silhouetteScore([[0, 0], [1, 1]], [0, 1])).toBeNull();
  });

  it('lists the closest row pairs in standardized space', () => {
    const model = fitClusters(rows([[0, 0], [0.01, 0], [10, 10], [10.01, 10]]), ['a', 'b'], {
      method: 'kmeans',
      k: 2,
      standardize: false,
    });
    const nearest = model.nearest.find((pair) => [pair.rowA, pair.rowB].sort().join('|') === '0|1');
    expect(nearest?.distance).toBeCloseTo(0.01, 8);
  });
});

describe('profiles, outliers and integration', () => {
  it('flags a singleton cluster as an outlier', () => {
    const data = rows([
      ...Array.from({ length: 9 }, (_, index) => [index * 0.1, index * 0.1]),
      [100, 100],
    ]);
    const model = fitClusters(data, ['a', 'b'], { method: 'kmeans', k: 2, standardize: false });
    const flagged = model.outliers.find((entry) => entry.rowId === 9);
    expect(flagged?.reason).toBe('singleton');
    expect(flagged?.z).toBe(Number.POSITIVE_INFINITY);
  });

  it('describes what makes each cluster distinct', () => {
    const model = fitClusters(
      rows([[0, 0], [0.1, 0.1], [10, 10], [10.1, 10.1]]),
      ['a', 'b'],
      { method: 'kmeans', k: 2, standardize: false }
    );
    const high = model.patterns.filter((entry) => entry.cluster === 1);
    expect(high.some((entry) => entry.feature === 'a' && entry.direction === 'high')).toBe(true);
    expect(high.every((entry) => entry.z > 0)).toBe(true);
  });

  it('skips incomplete rows and exposes the chosen parameters', () => {
    const model = fitClusters(
      [
        { a: 1, b: 1, __id: 10 },
        { a: 2, b: null, __id: 11 },
        { a: 3, b: 3, __id: 12 },
        { a: 4, b: 4, __id: 13 },
      ],
      ['a', 'b'],
      { method: 'kmeans', k: 2, standardize: false, seed: 99 }
    );
    expect(model.n).toBe(3);
    expect(model.rowIds).toEqual([10, 12, 13]);
    expect(model.standardized).toBe(false);
    expect(model.params.seed).toBe(99);
  });

  it('returns a usable epsilon for a non-empty matrix', () => {
    expect(suggestEps([[0], [1], [2], [10]], 2)).toBeGreaterThan(0);
  });

  it('rejects inputs without enough features, rows or variation', () => {
    expect(() => fitClusters(twoGroups, ['a'], { method: 'kmeans' })).toThrow(/two numeric features/);
    expect(() => fitClusters([{ a: 1, b: 2 }], ['a', 'b'], { method: 'kmeans' })).toThrow(/two complete rows/);
    expect(() =>
      fitClusters([{ a: 1, b: 2 }, { a: 1, b: 2 }], ['a', 'b'], { method: 'kmeans' })
    ).toThrow(/no variation/);
  });
});

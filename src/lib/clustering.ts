import type { Row } from './types';

/**
 * Unsupervised learning for the Statistics panel.
 *
 * Features are extracted as complete cases, optionally standardized, then
 * clustered with k-means, agglomerative hierarchical clustering or DBSCAN.
 * PCA, silhouette, distance-to-centroid outliers and nearest-neighbour pairs
 * are derived from the same working matrix. Everything is deterministic for a
 * given input, options and seed; no data leaves the workspace.
 */

export type ClusteringMethod = 'kmeans' | 'hierarchical' | 'dbscan';
export type Linkage = 'ward' | 'complete' | 'average' | 'single';

export type ClusterOptions = {
  method?: ClusteringMethod;
  k?: number;
  linkage?: Linkage;
  eps?: number | null;
  minPoints?: number;
  standardize?: boolean;
  seed?: number;
  maxHierarchicalRows?: number;
};

export type ClusterOutlier = {
  index: number;
  rowId: number;
  cluster: number;
  distance: number;
  z: number | null;
  reason: 'noise' | 'distance' | 'singleton';
};

export type SimilarPair = {
  a: number;
  b: number;
  rowA: number;
  rowB: number;
  distance: number;
  clusterA: number;
  clusterB: number;
};

export type ClusterPattern = {
  cluster: number;
  feature: string;
  mean: number;
  z: number;
  direction: 'high' | 'low';
};

export type ClusterPca = {
  scores: { x: number; y: number }[];
  explained: number[];
  loadings: { x: number[]; y: number[] };
};

export type ClusterModel = {
  method: ClusteringMethod;
  columns: string[];
  n: number;
  k: number;
  assignments: number[];
  sizes: number[];
  noise: number;
  centroids: number[][];
  originalCentroids: number[][];
  inertia: number;
  silhouette: number | null;
  iterations: number | null;
  params: Record<string, string | number>;
  pca: ClusterPca | null;
  outliers: ClusterOutlier[];
  nearest: SimilarPair[];
  patterns: ClusterPattern[];
  rowIds: number[];
  means: number[];
  sds: number[];
  standardized: boolean;
};

export const CLUSTER_METHODS: { id: ClusteringMethod; label: string; note: string }[] = [
  { id: 'kmeans', label: 'K-means', note: 'Partitions rows into k compact clusters around centroids.' },
  { id: 'hierarchical', label: 'Hierarchical', note: 'Agglomerative merging with the chosen linkage.' },
  { id: 'dbscan', label: 'DBSCAN', note: 'Finds dense regions and labels sparse rows as noise.' },
];

export const LINKAGES: { id: Linkage; label: string }[] = [
  { id: 'ward', label: 'Ward' },
  { id: 'complete', label: 'Complete' },
  { id: 'average', label: 'Average' },
  { id: 'single', label: 'Single' },
];

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function distance(a: number[], b: number[]): number {
  let sum = 0;
  for (let index = 0; index < a.length; index++) {
    const delta = a[index] - b[index];
    sum += delta * delta;
  }
  return Math.sqrt(sum);
}

function distanceSquared(a: number[], b: number[]): number {
  let sum = 0;
  for (let index = 0; index < a.length; index++) {
    const delta = a[index] - b[index];
    sum += delta * delta;
  }
  return sum;
}

function mean(values: number[]): number {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}

function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const centre = mean(values);
  return Math.sqrt(values.reduce((total, value) => total + (value - centre) ** 2, 0) / (values.length - 1));
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Keep complete rows for the chosen features, preserving __id when present. */
export function extractFeatureMatrix(
  rows: Row[],
  columns: string[]
): { matrix: number[][]; rowIds: number[] } {
  const matrix: number[][] = [];
  const rowIds: number[] = [];
  rows.forEach((row, index) => {
    const values: number[] = [];
    for (const column of columns) {
      const raw = row[column];
      if (raw === null || raw === undefined || raw === '') return;
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      values.push(value);
    }
    matrix.push(values);
    const id = Number(row.__id);
    rowIds.push(Number.isFinite(id) ? id : index);
  });
  return { matrix, rowIds };
}

/** Column means and sample standard deviations; constants keep a safe scale. */
export function standardizeMatrix(matrix: number[][]): {
  matrix: number[][];
  means: number[];
  sds: number[];
} {
  const width = matrix[0]?.length ?? 0;
  const means: number[] = [];
  const sds: number[] = [];
  for (let column = 0; column < width; column++) {
    const values = matrix.map((row) => row[column]);
    const centre = mean(values);
    const spread = standardDeviation(values);
    means.push(centre);
    sds.push(spread);
  }
  return {
    matrix: matrix.map((row) =>
      row.map((value, column) => (sds[column] > 1e-12 ? (value - means[column]) / sds[column] : 0))
    ),
    means,
    sds,
  };
}

function nearestCentroid(point: number[], centroids: number[][]): { index: number; distance: number } {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  centroids.forEach((centroid, index) => {
    const candidate = distance(point, centroid);
    if (candidate < bestDistance) {
      best = index;
      bestDistance = candidate;
    }
  });
  return { index: best, distance: bestDistance };
}

function relabelBySize(
  assignments: number[],
  centroids: number[][]
): { assignments: number[]; centroids: number[][]; sizes: number[] } {
  const groups = new Map<number, number[]>();
  assignments.forEach((cluster) => {
    if (cluster < 0) return;
    const members = groups.get(cluster) ?? [];
    members.push(cluster);
    groups.set(cluster, members);
  });
  const order = Array.from(groups.keys()).sort((a, b) => {
    const sizeDifference = (groups.get(b)?.length ?? 0) - (groups.get(a)?.length ?? 0);
    if (sizeDifference) return sizeDifference;
    for (let column = 0; column < (centroids[a]?.length ?? 0); column++) {
      const difference = (centroids[a]?.[column] ?? 0) - (centroids[b]?.[column] ?? 0);
      if (Math.abs(difference) > 1e-12) return difference;
    }
    return a - b;
  });
  const mapping = new Map<number, number>();
  order.forEach((old, index) => mapping.set(old, index));
  return {
    assignments: assignments.map((cluster) => (cluster < 0 ? -1 : mapping.get(cluster) ?? -1)),
    centroids: order.map((old) => centroids[old]),
    sizes: order.map((old) => groups.get(old)?.length ?? 0),
  };
}

function centroidsFor(matrix: number[][], assignments: number[], k: number): number[][] {
  const centroids: number[][] = Array.from({ length: k }, () => []);
  const counts = new Array(k).fill(0);
  assignments.forEach((cluster, index) => {
    if (cluster < 0 || cluster >= k) return;
    const centroid = centroids[cluster];
    matrix[index].forEach((value, column) => {
      centroid[column] = (centroid[column] ?? 0) + value;
    });
    counts[cluster]++;
  });
  return centroids.map((centroid, cluster) =>
    centroid.map((value) => (counts[cluster] ? value / counts[cluster] : 0))
  );
}

function inertiaFor(matrix: number[][], assignments: number[], centroids: number[][]): number {
  return matrix.reduce((total, point, index) => {
    const cluster = assignments[index];
    if (cluster < 0 || !centroids[cluster]) return total;
    return total + distanceSquared(point, centroids[cluster]);
  }, 0);
}

/** Deterministic k-means++ initialization followed by Lloyd iterations. */
function kmeans(matrix: number[][], requested: number, seed: number): {
  assignments: number[];
  centroids: number[][];
  iterations: number;
} {
  const n = matrix.length;
  const k = clamp(Math.round(requested), 1, n);
  const random = mulberry32(seed);
  const centroids: number[][] = [matrix[Math.floor(random() * n)].slice()];
  while (centroids.length < k) {
    const weights = matrix.map((point) => {
      let best = Number.POSITIVE_INFINITY;
      for (const centroid of centroids) best = Math.min(best, distanceSquared(point, centroid));
      return best;
    });
    const total = weights.reduce((sum, value) => sum + value, 0);
    let pick = 0;
    if (total > 0) {
      let target = random() * total;
      for (let index = 0; index < n; index++) {
        target -= weights[index];
        if (target <= 0) {
          pick = index;
          break;
        }
      }
    } else {
      pick = centroids.length % n;
    }
    centroids.push(matrix[pick].slice());
  }

  let assignments = new Array(n).fill(-1);
  let iterations = 0;
  for (let round = 0; round < 100; round++) {
    iterations = round + 1;
    const next = matrix.map((point) => nearestCentroid(point, centroids).index);
    const changed = next.some((cluster, index) => cluster !== assignments[index]);
    assignments = next;

    const counts = new Array(k).fill(0);
    assignments.forEach((cluster) => counts[cluster]++);
    const updated = centroidsFor(matrix, assignments, k);
    // Re-seed an empty cluster with the point farthest from its current centre.
    for (let cluster = 0; cluster < k; cluster++) {
      if (counts[cluster] > 0) continue;
      let candidate = -1;
      let farthest = -1;
      for (let index = 0; index < n; index++) {
        const owner = assignments[index];
        if (owner < 0 || counts[owner] <= 1) continue;
        const spread = distanceSquared(matrix[index], updated[owner]);
        if (spread > farthest) {
          farthest = spread;
          candidate = index;
        }
      }
      if (candidate < 0) break;
      counts[assignments[candidate]]--;
      assignments[candidate] = cluster;
      counts[cluster] = 1;
      updated[cluster] = matrix[candidate].slice();
    }
    for (let column = 0; column < (updated[0]?.length ?? 0); column++) {
      centroids.forEach((centroid, cluster) => {
        centroid[column] = updated[cluster][column];
      });
    }
    if (!changed) break;
  }

  const labels = relabelBySize(assignments, centroidsFor(matrix, assignments, k));
  return { assignments: labels.assignments, centroids: labels.centroids, iterations };
}

function clusterDistance(
  a: { members: number[]; centroid: number[]; size: number },
  b: { members: number[]; centroid: number[]; size: number },
  linkage: Linkage,
  pointDistances: number[][]
): number {
  if (linkage === 'ward') {
    return (a.size * b.size / (a.size + b.size)) * distanceSquared(a.centroid, b.centroid);
  }
  let value = linkage === 'complete' ? -Infinity : Infinity;
  let sum = 0;
  for (const first of a.members) {
    for (const second of b.members) {
      const candidate = pointDistances[first][second];
      if (linkage === 'complete') value = Math.max(value, candidate);
      else if (linkage === 'single') value = Math.min(value, candidate);
      else sum += candidate;
    }
  }
  return linkage === 'average' ? sum / (a.size * b.size) : value;
}

/** Agglomerative clustering on a deterministic even sample of large inputs. */
function hierarchical(
  matrix: number[][],
  requested: number,
  linkage: Linkage,
  maxRows: number
): { assignments: number[]; centroids: number[][]; sampled: number } {
  const n = matrix.length;
  const k = clamp(Math.round(requested), 1, n);
  const limit = Math.max(k, Math.round(maxRows));
  const sampleIndices =
    n <= limit
      ? Array.from({ length: n }, (_, index) => index)
      : Array.from({ length: limit }, (_, index) => Math.round((index * (n - 1)) / (limit - 1)));
  const sample = sampleIndices.map((index) => matrix[index]);
  const pointDistances = sample.map((point) => sample.map((other) => distance(point, other)));
  let clusters = sample.map((point, index) => ({
    members: [index],
    centroid: point.slice(),
    size: 1,
    id: index,
  }));

  while (clusters.length > k) {
    let bestA = 0;
    let bestB = 1;
    let best = Number.POSITIVE_INFINITY;
    for (let first = 0; first < clusters.length; first++) {
      for (let second = first + 1; second < clusters.length; second++) {
        const candidate = clusterDistance(clusters[first], clusters[second], linkage, pointDistances);
        if (
          candidate < best - 1e-12 ||
          (Math.abs(candidate - best) <= 1e-12 &&
            (clusters[first].id < clusters[bestA].id ||
              (clusters[first].id === clusters[bestA].id && clusters[second].id < clusters[bestB].id)))
        ) {
          best = candidate;
          bestA = first;
          bestB = second;
        }
      }
    }
    const first = clusters[bestA];
    const second = clusters[bestB];
    const size = first.size + second.size;
    const centroid = first.centroid.map(
      (value, column) => (value * first.size + second.centroid[column] * second.size) / size
    );
    clusters = clusters.filter((_, index) => index !== bestB);
    clusters[bestA] = {
      members: [...first.members, ...second.members],
      centroid,
      size,
      id: Math.min(first.id, second.id),
    };
  }

  const finalCentroids = clusters.map((cluster) => cluster.centroid);
  const sampleAssignments = sample.map((point) => nearestCentroid(point, finalCentroids).index);
  const labels = relabelBySize(sampleAssignments, finalCentroids);
  const relabelledCentroids = labels.centroids;
  const assignments = matrix.map((point) => nearestCentroid(point, relabelledCentroids).index);
  return {
    assignments,
    centroids: relabelledCentroids,
    sampled: sample.length,
  };
}

/** 85th percentile of the minPoints-th neighbour distance, a dense starting eps. */
export function suggestEps(matrix: number[][], minPoints = 5): number {
  if (matrix.length < 3) return 1;
  const k = clamp(Math.round(minPoints), 2, matrix.length);
  const kth: number[] = [];
  for (const point of matrix) {
    const distances = matrix
      .map((other) => distance(point, other))
      .sort((a, b) => a - b);
    kth.push(distances[Math.min(k - 1, distances.length - 1)] || 0);
  }
  kth.sort((a, b) => a - b);
  return Math.max(0.1, kth[Math.floor(0.85 * (kth.length - 1))] ?? median(kth));
}

function dbscan(
  matrix: number[][],
  eps: number,
  minPoints: number
): { assignments: number[]; centroids: number[][]; k: number } {
  const n = matrix.length;
  const threshold = Math.max(1, Math.round(minPoints));
  const radius = eps > 0 ? eps : 1;
  const pointDistances = matrix.map((point) => matrix.map((other) => distance(point, other)));
  const neighbors = (index: number): number[] => {
    const out: number[] = [];
    for (let other = 0; other < n; other++) {
      if (pointDistances[index][other] <= radius) out.push(other);
    }
    return out;
  };

  const labels = new Array(n).fill(-2);
  let cluster = 0;
  for (let index = 0; index < n; index++) {
    if (labels[index] !== -2) continue;
    const region = neighbors(index);
    if (region.length < threshold) {
      labels[index] = -1;
      continue;
    }
    labels[index] = cluster;
    const queue = region.filter((other) => other !== index);
    const queued = new Set(queue);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const point = queue[cursor];
      if (labels[point] === -1) labels[point] = cluster;
      if (labels[point] !== -2) continue;
      labels[point] = cluster;
      const extended = neighbors(point);
      if (extended.length >= threshold) {
        for (const other of extended) {
          if (labels[other] === -2 || labels[other] === -1) {
            if (!queued.has(other)) {
              queue.push(other);
              queued.add(other);
            }
          }
        }
      }
    }
    cluster++;
  }

  if (!cluster) return { assignments: labels.map(() => -1), centroids: [], k: 0 };
  const centroids = centroidsFor(matrix, labels, cluster);
  const labelsBySize = relabelBySize(labels, centroids);
  return { assignments: labelsBySize.assignments, centroids: labelsBySize.centroids, k: labelsBySize.centroids.length };
}

function jacobiEigen(matrix: number[][]): { values: number[]; vectors: number[][] } {
  const size = matrix.length;
  const a = matrix.map((row) => row.slice());
  const vectors: number[][] = Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => (row === column ? 1 : 0))
  );
  for (let sweep = 0; sweep < 60; sweep++) {
    let offDiagonal = 0;
    for (let row = 0; row < size; row++) {
      for (let column = row + 1; column < size; column++) offDiagonal += a[row][column] ** 2;
    }
    if (offDiagonal < 1e-14) break;
    for (let p = 0; p < size; p++) {
      for (let q = p + 1; q < size; q++) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        const app = a[p][p];
        const aqq = a[q][q];
        const apq = a[p][q];
        for (let index = 0; index < size; index++) {
          if (index !== p && index !== q) {
            const aip = a[index][p];
            const aiq = a[index][q];
            a[index][p] = c * aip - s * aiq;
            a[p][index] = a[index][p];
            a[index][q] = s * aip + c * aiq;
            a[q][index] = a[index][q];
          }
        }
        a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
        a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
        a[p][q] = 0;
        a[q][p] = 0;
        for (let index = 0; index < size; index++) {
          const vip = vectors[index][p];
          const viq = vectors[index][q];
          vectors[index][p] = c * vip - s * viq;
          vectors[index][q] = s * vip + c * viq;
        }
      }
    }
  }
  const order = Array.from({ length: size }, (_, index) => index).sort((aIndex, bIndex) => a[bIndex][bIndex] - a[aIndex][aIndex]);
  return {
    values: order.map((index) => Math.max(0, a[index][index])),
    vectors: Array.from({ length: size }, (_, row) => order.map((column) => vectors[row][column])),
  };
}

function pcaFor(matrix: number[][]): ClusterPca | null {
  const n = matrix.length;
  const width = matrix[0]?.length ?? 0;
  if (n < 2 || width < 1) return null;
  const centres = Array.from({ length: width }, (_, column) => mean(matrix.map((row) => row[column])));
  const covariance = Array.from({ length: width }, () => new Array(width).fill(0));
  for (const row of matrix) {
    for (let first = 0; first < width; first++) {
      for (let second = first; second < width; second++) {
        covariance[first][second] +=
          (row[first] - centres[first]) * (row[second] - centres[second]) / Math.max(1, n - 1);
      }
    }
  }
  for (let first = 0; first < width; first++) {
    for (let second = 0; second < first; second++) covariance[first][second] = covariance[second][first];
  }
  const eigen = jacobiEigen(covariance);
  const total = eigen.values.reduce((sum, value) => sum + value, 0);
  if (!(total > 1e-12)) return null;
  const loadings = {
    x: eigen.vectors.map((row) => row[0] ?? 0),
    y: eigen.vectors.map((row) => row[1] ?? 0),
  };
  return {
    scores: matrix.map((row) => ({
      x: row.reduce((sum, value, column) => sum + (value - centres[column]) * loadings.x[column], 0),
      y: row.reduce((sum, value, column) => sum + (value - centres[column]) * loadings.y[column], 0),
    })),
    explained: eigen.values.slice(0, 2).map((value) => value / total),
    loadings,
  };
}

/** Mean silhouette over clustered points; noise is excluded. */
export function silhouetteScore(matrix: number[][], assignments: number[]): number | null {
  const groups = new Map<number, number[]>();
  assignments.forEach((cluster, index) => {
    if (cluster < 0) return;
    const members = groups.get(cluster) ?? [];
    members.push(index);
    groups.set(cluster, members);
  });
  if (groups.size < 2) return null;
  let total = 0;
  let counted = 0;
  for (let index = 0; index < matrix.length; index++) {
    const cluster = assignments[index];
    if (cluster < 0) continue;
    const own = groups.get(cluster) ?? [];
    if (own.length < 2) continue;
    const ownDistance =
      own.filter((other) => other !== index).reduce((sum, other) => sum + distance(matrix[index], matrix[other]), 0) /
      (own.length - 1);
    let nearestOther = Number.POSITIVE_INFINITY;
    for (const [otherCluster, members] of groups) {
      if (otherCluster === cluster || !members.length) continue;
      const otherDistance =
        members.reduce((sum, other) => sum + distance(matrix[index], matrix[other]), 0) / members.length;
      nearestOther = Math.min(nearestOther, otherDistance);
    }
    if (!Number.isFinite(nearestOther)) continue;
    const denominator = Math.max(ownDistance, nearestOther);
    total += denominator > 0 ? (nearestOther - ownDistance) / denominator : 0;
    counted++;
  }
  return counted ? total / counted : null;
}

function outlierScores(
  matrix: number[][],
  assignments: number[],
  centroids: number[][],
  rowIds: number[],
  sizes: number[]
): ClusterOutlier[] {
  if (!centroids.length) {
    return matrix.map((_, index) => ({
      index,
      rowId: rowIds[index],
      cluster: -1,
      distance: 0,
      z: null,
      reason: 'noise' as const,
    }));
  }
  const distances = matrix.map((point, index) => {
    const cluster = assignments[index];
    if (cluster >= 0 && centroids[cluster]) return distance(point, centroids[cluster]);
    return nearestCentroid(point, centroids).distance;
  });
  const isolate = (point: number[], cluster: number) => {
    let nearest = Number.POSITIVE_INFINITY;
    centroids.forEach((centroid, other) => {
      if (other !== cluster) nearest = Math.min(nearest, distance(point, centroid));
    });
    return Number.isFinite(nearest) ? nearest : 0;
  };
  const clustered = distances.filter((_, index) => assignments[index] >= 0);
  const centre = median(clustered);
  const mad = median(clustered.map((value) => Math.abs(value - centre)));
  const spread = standardDeviation(clustered);
  return distances
    .map((value, index) => {
      const cluster = assignments[index];
      const singleton = cluster >= 0 && (sizes[cluster] ?? 0) <= 1;
      const z =
        cluster < 0
          ? null
          : singleton
            ? Number.POSITIVE_INFINITY
            : mad > 1e-12
              ? (0.6745 * (value - centre)) / mad
              : spread > 1e-12
                ? (value - centre) / spread
                : 0;
      return {
        index,
        rowId: rowIds[index],
        cluster,
        distance: singleton ? isolate(matrix[index], cluster) : value,
        z,
        reason: cluster < 0 ? ('noise' as const) : singleton ? ('singleton' as const) : ('distance' as const),
      };
    })
    .filter(
      (entry) =>
        entry.reason === 'noise' ||
        entry.reason === 'singleton' ||
        (entry.z !== null && entry.z >= 5)
    )
    .sort((a, b) => (b.z ?? 1e9) - (a.z ?? 1e9));
}

function nearestPairs(matrix: number[][], assignments: number[], rowIds: number[]): SimilarPair[] {
  if (matrix.length < 2) return [];
  const pairs: SimilarPair[] = [];
  const seen = new Set<string>();
  for (let first = 0; first < matrix.length; first++) {
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let second = 0; second < matrix.length; second++) {
      if (first === second) continue;
      const candidate = distance(matrix[first], matrix[second]);
      if (candidate < bestDistance) {
        bestDistance = candidate;
        best = second;
      }
    }
    if (best < 0) continue;
    const low = Math.min(first, best);
    const high = Math.max(first, best);
    const key = `${low}|${high}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push({
      a: low,
      b: high,
      rowA: rowIds[low],
      rowB: rowIds[high],
      distance: bestDistance,
      clusterA: assignments[low],
      clusterB: assignments[high],
    });
  }
  return pairs.sort((a, b) => a.distance - b.distance).slice(0, 8);
}

function patternsFor(
  centroidRows: number[][],
  columns: string[],
  means: number[],
  sds: number[]
): ClusterPattern[] {
  const out: ClusterPattern[] = [];
  centroidRows.forEach((centroid, cluster) => {
    const ranked = centroid
      .map((value, index) => ({
        cluster,
        feature: columns[index],
        mean: value,
        z: sds[index] > 1e-12 ? (value - means[index]) / sds[index] : 0,
        direction: value >= means[index] ? ('high' as const) : ('low' as const),
      }))
      .sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    out.push(...ranked.slice(0, 2));
  });
  return out;
}

/**
 * Fit an unsupervised model. Throws with a user-facing message when there are
 * fewer than two complete rows or no variation to separate.
 */
export function fitClusters(rows: Row[], columns: string[], options: ClusterOptions = {}): ClusterModel {
  const uniqueColumns = Array.from(new Set(columns.filter(Boolean)));
  if (uniqueColumns.length < 2) throw new Error('Choose at least two numeric features.');
  const extracted = extractFeatureMatrix(rows, uniqueColumns);
  if (extracted.matrix.length < 2) throw new Error('Need at least two complete rows for these features.');
  const method = options.method ?? 'kmeans';
  const standardize = options.standardize ?? true;
  const k = clamp(Math.round(options.k ?? 3), 2, extracted.matrix.length);
  const minPoints = clamp(Math.round(options.minPoints ?? 5), 1, extracted.matrix.length);
  const seed = Math.round(options.seed ?? 42);
  const rawMeans = uniqueColumns.map((_, column) => mean(extracted.matrix.map((row) => row[column])));
  const rawSds = uniqueColumns.map((_, column) => standardDeviation(extracted.matrix.map((row) => row[column])));
  const standardized = standardizeMatrix(extracted.matrix);
  const working = standardize ? standardized.matrix : extracted.matrix;
  const means = standardize ? standardized.means : rawMeans;
  const sds = rawSds;

  const hasSpread = working.some((row) => row.some((value) => Math.abs(value) > 1e-12));
  if (!hasSpread || !rawSds.some((value) => value > 1e-12)) {
    throw new Error('The selected features have no variation to cluster.');
  }

  let assignments: number[] = [];
  let centroids: number[][] = [];
  let iterations: number | null = null;
  let sampled = extracted.matrix.length;
  const params: Record<string, string | number> = {
    standardize: standardize ? 'yes' : 'no',
    seed,
  };

  if (method === 'kmeans') {
    const result = kmeans(working, k, seed);
    assignments = result.assignments;
    centroids = result.centroids;
    iterations = result.iterations;
    params.k = k;
  } else if (method === 'hierarchical') {
    const result = hierarchical(working, k, options.linkage ?? 'ward', options.maxHierarchicalRows ?? 300);
    assignments = result.assignments;
    centroids = result.centroids;
    sampled = result.sampled;
    params.k = k;
    params.linkage = options.linkage ?? 'ward';
    params.sampled = sampled;
  } else {
    const eps = options.eps && Number.isFinite(options.eps) && options.eps > 0
      ? options.eps
      : suggestEps(working, minPoints);
    const result = dbscan(working, eps, minPoints);
    assignments = result.assignments;
    centroids = result.centroids;
    params.eps = Number(eps.toFixed(4));
    params.minPoints = minPoints;
  }

  const sizes = centroids.map((_, cluster) => assignments.filter((entry) => entry === cluster).length);
  // A DBSCAN run with no dense region has k = 0 and every row is noise.
  const noise = assignments.filter((entry) => entry < 0).length;
  const originalCentroids = centroids.map((centroid, cluster) => {
    if (!standardize) return centroid.slice();
    const members = assignments
      .map((entry, index) => (entry === cluster ? extracted.matrix[index] : null))
      .filter((entry): entry is number[] => entry !== null);
    return uniqueColumns.map((_, column) => mean(members.map((row) => row[column])));
  });
  const pca = pcaFor(working);
  return {
    method,
    columns: uniqueColumns,
    n: extracted.matrix.length,
    k: centroids.length,
    assignments,
    sizes,
    noise,
    centroids,
    originalCentroids,
    inertia: inertiaFor(working, assignments, centroids),
    silhouette: silhouetteScore(working, assignments),
    iterations,
    params,
    pca,
    outliers: outlierScores(working, assignments, centroids, extracted.rowIds, sizes),
    nearest: nearestPairs(working, assignments, extracted.rowIds),
    patterns: patternsFor(originalCentroids, uniqueColumns, rawMeans, rawSds),
    rowIds: extracted.rowIds,
    means: rawMeans,
    sds: rawSds,
    standardized: standardize,
  };
}

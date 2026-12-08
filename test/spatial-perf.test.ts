import { expect, it } from 'vitest';
import {
  compareSpatialGroups,
  distanceBands,
  gridCells,
  hotspotClusters,
  layerPointSummary,
  moransI,
  nearestPoints,
  quadrantPattern,
  spatialSummary,
  type SpatialPoint,
} from '../src/lib/spatial';

it('runs the spatial workspace calculations on a city-scale dataset quickly', () => {
  const points: SpatialPoint[] = [];
  for (let index = 0; index < 950; index++) {
    const city = index % 14;
    points.push({
      id: index + 1,
      lat: 25 + city * 1.8,
      lon: -125 + city * 4.1,
      value: index % 31,
      category: ['Technology', 'Furniture', 'Office Supplies'][index % 3],
    });
  }
  const started = performance.now();
  const summary = spatialSummary(points);
  const bands = distanceBands(points, summary!.centroid);
  const cells = gridCells(points, 25);
  const hotspots = hotspotClusters(points, 50, 4);
  const groups = compareSpatialGroups(points, 'Category');
  const quadrants = quadrantPattern(points);
  const moran = moransI(points);
  const nearest = nearestPoints(points, summary!.centroid);
  const layers = layerPointSummary(points, []);
  const elapsed = performance.now() - started;
  console.log({ elapsed, unique: summary!.uniqueLocations, bands: bands.length, cells: cells.length, hotspots: hotspots.clusters.length, groups: groups.length, quadrants: !!quadrants, moran: !!moran, nearest: nearest.length, layers: layers.length });
  expect(elapsed).toBeLessThan(2000);
});

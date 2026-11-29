import type { ComponentType } from 'react';
import type { ChartProps, VizType } from '../lib/types';
import Scatter from './Scatter';
import Scatter3D from './Scatter3D';
import Bar from './Bar';
import Pareto from './Pareto';
import Beeswarm from './Beeswarm';
import Gantt from './Gantt';
import LineChart from './LineChart';
import Pie from './Pie';
import Treemap from './Treemap';
import Heatmap from './Heatmap';
import CrossTable from './CrossTable';
import Table from './Table';
import BoxPlot from './BoxPlot';
import Waterfall from './Waterfall';
import Parallel from './Parallel';
import MapChart from './MapChart';
import Kpi from './Kpi';
import Gauge from './Gauge';
import Combo from './Combo';
import Network from './Network';
import Bullet from './Bullet';
import Trellis from './Trellis';
import Bar3D from './Bar3D';
import Pie3D from './Pie3D';
import GraphicalTable from './GraphicalTable';
import SummaryTable from './SummaryTable';

export const CHART_COMPONENTS: Record<VizType, ComponentType<ChartProps>> = {
  scatter: Scatter,
  scatter3d: Scatter3D,
  bubble: Scatter,
  bar: Bar,
  pareto: Pareto,
  donut: Pie,
  beeswarm: Beeswarm,
  gantt: Gantt,
  combo: Combo,
  line: LineChart,
  area: LineChart,
  pie: Pie,
  treemap: Treemap,
  heatmap: Heatmap,
  crosstable: CrossTable,
  table: Table,
  box: BoxPlot,
  waterfall: Waterfall,
  parallel: Parallel,
  map: MapChart,
  kpi: Kpi,
  gauge: Gauge,
  network: Network,
  bullet: Bullet,
  trellis: Trellis,
  bar3d: Bar3D,
  pie3d: Pie3D,
  graphicaltable: GraphicalTable,
  summarytable: SummaryTable,
};

export type VizMeta = {
  type: VizType;
  label: string;
  group: 'Comparison' | 'Trend' | 'Distribution' | 'Part-to-whole' | 'Relationship' | 'Table' | 'Geo' | 'Indicator' | 'Timeline';
  roles: ('x' | 'y' | 'start' | 'end' | 'colorBy' | 'sizeBy' | 'panelBy')[];
  xKind?: 'number' | 'string' | 'date' | 'any';
  yKind?: 'number' | 'any';
};

export const VIZ_CATALOG: VizMeta[] = [
  { type: 'bar', label: 'Bar / column', group: 'Comparison', roles: ['x', 'y', 'colorBy'] },
  { type: 'pareto', label: 'Pareto', group: 'Comparison', roles: ['x', 'y'] },
  { type: 'beeswarm', label: 'Beeswarm', group: 'Distribution', roles: ['x', 'y', 'colorBy'] },
  { type: 'crosstable', label: 'Cross table', group: 'Table', roles: ['x', 'y', 'colorBy'] },
  { type: 'table', label: 'Table', group: 'Table', roles: [] },
  { type: 'line', label: 'Line', group: 'Trend', roles: ['x', 'y', 'colorBy'] },
  { type: 'area', label: 'Area', group: 'Trend', roles: ['x', 'y', 'colorBy'] },
  { type: 'combo', label: 'Combination', group: 'Trend', roles: ['x', 'y', 'sizeBy'] },
  { type: 'scatter', label: 'Scatter', group: 'Relationship', roles: ['x', 'y', 'colorBy'] },
  { type: 'scatter3d', label: '3D scatter', group: 'Relationship', roles: ['x', 'y', 'sizeBy', 'colorBy'] },
  { type: 'bubble', label: 'Bubble', group: 'Relationship', roles: ['x', 'y', 'colorBy', 'sizeBy'] },
  { type: 'network', label: 'Network', group: 'Relationship', roles: ['x', 'y', 'sizeBy'] },
  { type: 'bullet', label: 'Bullet', group: 'Comparison', roles: ['x', 'y', 'sizeBy'] },
  { type: 'trellis', label: 'Trellis', group: 'Distribution', roles: ['x', 'y', 'colorBy', 'panelBy'] },
  { type: 'pie', label: 'Pie', group: 'Part-to-whole', roles: ['x', 'y'] },
  { type: 'donut', label: 'Donut', group: 'Part-to-whole', roles: ['x', 'y'] },
  { type: 'gantt', label: 'Gantt', group: 'Timeline', roles: ['x', 'start', 'end', 'colorBy'] },
  { type: 'pie3d', label: '3D pie', group: 'Part-to-whole', roles: ['x', 'y'] },
  { type: 'bar3d', label: '3D bar', group: 'Comparison', roles: ['x', 'y'] },
  { type: 'graphicaltable', label: 'Graphical table', group: 'Table', roles: ['x', 'y'] },
  { type: 'summarytable', label: 'Summary table', group: 'Table', roles: ['x', 'y'] },
  { type: 'treemap', label: 'Treemap', group: 'Part-to-whole', roles: ['x', 'y', 'colorBy'] },
  { type: 'heatmap', label: 'Heat map', group: 'Distribution', roles: ['x', 'y', 'colorBy'] },
  { type: 'box', label: 'Box plot', group: 'Distribution', roles: ['x', 'y'] },
  { type: 'waterfall', label: 'Waterfall', group: 'Comparison', roles: ['x', 'y'] },
  { type: 'parallel', label: 'Parallel coordinates', group: 'Distribution', roles: ['colorBy'] },
  { type: 'map', label: 'Map', group: 'Geo', roles: ['x', 'y', 'colorBy', 'sizeBy'] },
  { type: 'kpi', label: 'KPI', group: 'Indicator', roles: ['y', 'colorBy'] },
  { type: 'gauge', label: 'Gauge', group: 'Indicator', roles: ['y'] },
];

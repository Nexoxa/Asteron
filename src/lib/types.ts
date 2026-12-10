import type { MapLayer } from './geo';

export type Row = Record<string, any>;

export type ColType = 'number' | 'string' | 'date';

export type Column = { name: string; type: ColType; calculated?: boolean; formula?: string };

export type JoinRecord = {
  source: string;
  type: 'inner' | 'left' | 'right' | 'full';
  leftKey: string;
  rightKey: string;
  leftRows: number;
  rightRows: number;
  resultRows: number;
};

export type Dataset = { name: string; columns: Column[]; rows: Row[]; joins?: JoinRecord[]; cleansing?: CleanOp[]; transforms?: TransformOp[] };

/** A recorded transformation step; parameters travel with the table lineage. */
export type TransformOp =
  | { op: 'rename'; column: string; name: string }
  | { op: 'split'; column: string; separator: string; names: string[] }
  | { op: 'combine'; columns: string[]; separator: string; name: string }
  | {
      op: 'conditional';
      name: string;
      column: string;
      operator: 'contains' | 'equals' | 'gt' | 'lt' | 'missing';
      value: string;
      then: string;
      else: string;
    }
  | {
      op: 'math';
      column: string;
      formula: 'round' | 'abs' | 'floor' | 'ceil' | 'add' | 'subtract' | 'multiply' | 'divide';
      value: string;
      name?: string;
    }
  | {
      op: 'string';
      column: string;
      formula: 'upper' | 'lower' | 'proper' | 'trim' | 'replace' | 'substring';
      value?: string;
      then?: string;
      start?: number;
      length?: number;
      name?: string;
    }
  | { op: 'date'; column: string; unit: 'years' | 'months' | 'days' | 'hours'; amount: number; name?: string }
  | { op: 'group'; by: string[]; aggregations: { column: string; agg: Agg; name?: string }[] }
  | { op: 'sort'; column: string; direction: 'asc' | 'desc' }
  | { op: 'pivot'; index: string[]; column: string; value: string; agg: Agg }
  | { op: 'unpivot'; columns: string[]; name: string; valueName: string }
  | { op: 'append'; table: string };

/** A recorded cleansing step; parameters travel with the table lineage. */
export type CleanOp =
  | { op: 'dedupe'; columns?: string[] }
  | { op: 'drop-missing'; columns?: string[] }
  | { op: 'fill-missing'; column: string; value: string }
  | { op: 'filter-invalid'; column: string; type: 'number' | 'date' }
  | { op: 'change-type'; column: string; type: ColType }
  | { op: 'trim'; column: string }
  | { op: 'replace'; column: string; find: string; replace: string }
  | { op: 'drop-columns'; columns: string[] }
  | { op: 'drop-rows'; column: string; values: string }
  | { op: 'harmonize'; column: string; values: string }
  | { op: 'clean-text'; columns: string[] }
  | { op: 'date-part'; column: string; part: 'year' | 'month' | 'day' }
  | { op: 'outliers'; column: string; method: 'iqr' | 'zscore'; flag: string };

export type Agg = 'sum' | 'avg' | 'count' | 'min' | 'max' | 'median' | 'distinct' | 'stdev' | 'var';

export type FitKind = 'linear' | 'quadratic' | 'exponential';
export type ErrorBars = 'se' | 'sd' | 'ci';

export type VizType =
  | 'scatter'
  | 'scatter3d'
  | 'bubble'
  | 'bar'
  | 'pareto'
  | 'donut'
  | 'beeswarm'
  | 'gantt'
  | 'combo'
  | 'line'
  | 'area'
  | 'pie'
  | 'treemap'
  | 'heatmap'
  | 'crosstable'
  | 'table'
  | 'box'
  | 'waterfall'
  | 'parallel'
  | 'network'
  | 'bullet'
  | 'trellis'
  | 'bar3d'
  | 'pie3d'
  | 'graphicaltable'
  | 'summarytable'
  | 'map'
  | 'kpi'
  | 'gauge';

export type ReferenceLine = {
  id: string;
  axis: 'x' | 'y';
  value: number;
  label?: string;
  color?: string;
};

export type ReferenceBand = {
  id: string;
  axis: 'x' | 'y';
  from: number;
  to: number;
  label?: string;
  color?: string;
};

export type ReferenceMarker = {
  id: string;
  x: number;
  y: number;
  label?: string;
  color?: string;
};

export type VizSpec = {
  id: string;
  type: VizType;
  title: string;
  x?: string;
  y?: string;
  start?: string;
  end?: string;
  colorBy?: string;
  sizeBy?: string;
  panelBy?: string;
  refLines?: ReferenceLine[];
  refBands?: ReferenceBand[];
  refMarkers?: ReferenceMarker[];
  agg?: Agg;
  stacked?: boolean;
  horizontal?: boolean;
  logX?: boolean;
  logY?: boolean;
  trend?: boolean;
  fit?: FitKind;
  errorBars?: ErrorBars;
  bins?: number;
  showLabels?: boolean;
  mapMode?: 'markers' | 'heat' | 'choropleth';
  drillPath?: string[];
  clickAction?: 'mark' | 'drill' | 'drillthrough';
  width?: number; // grid columns out of 12
  height?: number; // px
};

export type AlertOp = 'above' | 'below';

// A threshold rule over the filtered rows. A rule without a measure watches the
// row count; the aggregate is otherwise applied to the measure column.
export type AlertRule = {
  id: string;
  measure?: string;
  agg?: Agg;
  op: AlertOp;
  threshold: number;
  enabled?: boolean;
};

export type SideTab = 'filters' | 'data' | 'details' | 'stats' | 'explore' | 'process' | 'whatif' | 'alerts';

export type DashboardAction =
  | { kind: 'go-to-page'; pageId: string }
  | { kind: 'page-step'; delta: 1 | -1 }
  | { kind: 'show-panel'; panel: SideTab }
  | { kind: 'clear-marking' }
  | { kind: 'reset-filters' }
  | { kind: 'set-parameter'; name: string; value: string };

// One dashboard component per card. The shape is flat so older documents can be
// read without a migration, and validateComponent() enforces what each type needs.
export type PageComponent = {
  id: string;
  type: 'image' | 'link' | 'button' | 'embed';
  title: string;
  src?: string;
  href?: string;
  text?: string;
  action?: DashboardAction;
  primary?: boolean;
  width?: number; // grid columns out of 12
  height?: number; // px; component cards need an explicit height for the page grid
};

export type DocumentParameter = { name: string; value: string };

export type Page = { id: string; title: string; text: string; vizzes: VizSpec[]; components?: PageComponent[] };

export type Filter =
  // includeNull / includeEmpty keep rows whose value is missing; an explicitly
  // narrowed filter sets them to false so the narrowing also drops blanks.
  | { kind: 'range'; min: number; max: number; includeNull?: boolean }
  | { kind: 'values'; values: string[] }
  | { kind: 'date'; from: string; to: string; includeEmpty?: boolean }
  // Expression filters live under EXPRESSION_FILTER_KEY rather than a column name;
  // the expression must evaluate truthy for a row to pass.
  | { kind: 'expression'; expr: string };

export type FilterMap = Record<string, Filter>;

export type Bookmark = {
  id: string;
  name: string;
  createdAt: string;
  pageId: string;
  pages: Page[];
  filters: FilterMap;
  marked: number[];
  parameters?: DocumentParameter[];
};

export type ChartProps = {
  rows: Row[];
  columns: Column[];
  spec: VizSpec;
  mapLayer?: MapLayer | null;
  mapLayers?: MapLayer[];
  showBasemap?: boolean;
  marked: Set<number>;
  onMark: (ids: number[], additive: boolean) => void;
  width: number;
  height: number;
};

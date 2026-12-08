import { useMemo } from 'react';
import { CHART_COMPONENTS } from '../charts/registry';
import type { Column, Row, VizSpec } from '../lib/types';
import type { MapLayer } from '../lib/geo';
import { applyDrill, drillLabel, drillState, drilledValue, type DrillLevel } from '../lib/drill';
import { useSize } from '../lib/useSize';

type Props = {
  spec: VizSpec;
  rows: Row[];
  columns: Column[];
  marked: Set<number>;
  mapLayer?: MapLayer | null;
  mapLayers?: MapLayer[];
  showBasemap?: boolean;
  drillLevels?: DrillLevel[];
  onMark: (ids: number[], additive: boolean) => void;
  onDrill?: (level: DrillLevel) => void;
  onDrillPop?: (index: number) => void;
  onDrillReset?: () => void;
  onDrillThrough?: () => void;
  onEdit: () => void;
  onRemove: () => void;
  editing: boolean;
};

export default function VizFrame({
  spec,
  rows,
  columns,
  marked,
  mapLayer,
  mapLayers,
  showBasemap,
  drillLevels = [],
  onMark,
  onDrill,
  onDrillPop,
  onDrillReset,
  onDrillThrough,
  onEdit,
  onRemove,
  editing,
}: Props) {
  const { ref, width, height } = useSize<HTMLDivElement>();
  const Chart = CHART_COMPONENTS[spec.type];
  const state = drillState(spec.drillPath ?? [], drillLevels, spec.x);
  const action = spec.clickAction ?? 'mark';
  const drilledRows = useMemo(() => applyDrill(rows, drillLevels), [rows, drillLevels]);
  const effectiveSpec = state.depth > 0 && state.x ? { ...spec, x: state.x } : spec;

  const handleMark = (ids: number[], additive: boolean) => {
    if (!additive && action === 'drill' && state.canDrill && state.activeColumn) {
      const value = drilledValue(rows, ids, state.activeColumn);
      if (value !== null) {
        onDrill?.({ column: state.activeColumn, value });
        return;
      }
    }
    if (!additive && action === 'drillthrough' && ids.length) {
      onMark(ids, false);
      onDrillThrough?.();
      return;
    }
    onMark(ids, additive);
  };

  const crumbTitle = (index: number) =>
    index === drillLevels.length - 1 ? 'Current level — reset to here' : 'Go back to this level';

  return (
    <section
      id={spec.id}
      data-viz-id={spec.id}
      className="viz-card"
      style={{ gridColumn: `span ${spec.width ?? 6}`, height: spec.height ?? 300 }}
    >
      <header className="viz-head">
        {editing && <span className="viz-grip" aria-hidden>⠿</span>}
        <span className="viz-title" title={spec.title}>{spec.title}</span>
        {editing && <button className="icon-btn" onClick={onEdit} title="Visualization properties">✎</button>}
        {editing && <button className="icon-btn" onClick={onRemove} title="Close visualization">✕</button>}
      </header>
      {state.depth > 0 && (
        <nav className="viz-drill" aria-label="Drill path">
          <button className="drill-root" onClick={onDrillReset} title="Clear the drill path">All</button>
          {drillLevels.map((level, index) => (
            <span className="drill-crumb" key={`${level.column}:${level.value}`}>
              <span className="drill-sep" aria-hidden>›</span>
              <button
                className={index === drillLevels.length - 1 ? 'current' : ''}
                onClick={() => onDrillPop?.(index)}
                title={crumbTitle(index)}
              >
                {drillLabel(level)}
              </button>
            </span>
          ))}
          {!state.canDrill && <span className="drill-end">deepest level</span>}
        </nav>
      )}
      <div className="viz-body" ref={ref}>
        {width > 20 && height > 20 && (
          <Chart
            rows={drilledRows}
            columns={columns}
            spec={effectiveSpec}
            mapLayer={mapLayer}
            mapLayers={mapLayers}
            showBasemap={showBasemap}
            marked={marked}
            onMark={handleMark}
            width={width}
            height={height}
          />
        )}
      </div>
    </section>
  );
}

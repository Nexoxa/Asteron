import { CHART_COMPONENTS } from '../charts/registry';
import type { Column, Row, VizSpec } from '../lib/types';
import type { MapLayer } from '../lib/geo';
import { useSize } from '../lib/useSize';

type Props = {
  spec: VizSpec;
  rows: Row[];
  columns: Column[];
  marked: Set<number>;
  mapLayer?: MapLayer | null;
  onMark: (ids: number[], additive: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
  editing: boolean;
};

export default function VizFrame({ spec, rows, columns, marked, mapLayer, onMark, onEdit, onRemove, editing }: Props) {
  const { ref, width, height } = useSize<HTMLDivElement>();
  const Chart = CHART_COMPONENTS[spec.type];

  return (
    <section id={spec.id} data-viz-id={spec.id} className="viz-card" style={{ gridColumn: `span ${spec.width ?? 6}`, height: spec.height ?? 300 }}>
      <header className="viz-head">
        {editing && <span className="viz-grip" aria-hidden>⠿</span>}
        <span className="viz-title" title={spec.title}>{spec.title}</span>
        {editing && <button className="icon-btn" onClick={onEdit} title="Visualization properties">✎</button>}
        {editing && <button className="icon-btn" onClick={onRemove} title="Close visualization">✕</button>}
      </header>
      <div className="viz-body" ref={ref}>
        {width > 20 && height > 20 && (
          <Chart rows={rows} columns={columns} spec={spec} mapLayer={mapLayer} marked={marked} onMark={onMark} width={width} height={height} />
        )}
      </div>
    </section>
  );
}

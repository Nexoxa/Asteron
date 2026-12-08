import type { MapLayer } from '../lib/geo';

type Props = {
  layers: MapLayer[];
  showBasemap: boolean;
  onChange: (layers: MapLayer[]) => void;
  onBasemap: (visible: boolean) => void;
  onAdd: () => void;
  onClose: () => void;
};

function patchLayer(layers: MapLayer[], id: string, patch: Partial<MapLayer>): MapLayer[] {
  return layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer));
}

export default function MapLayersDialog({ layers, showBasemap, onChange, onBasemap, onAdd, onClose }: Props) {
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= layers.length) return;
    const next = [...layers];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal map-layers-dialog" role="dialog" aria-label="Map layers">
        <div className="modal-head">
          <span>Map layers</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close map layers">✕</button>
        </div>
        <div className="modal-body">
          <div className="stat-fit-note">
            The bundled reference basemap and every visible feature layer are drawn offline. Reference layers sit
            beneath feature layers, and order controls stacking within each role; feature layers carry their attributes
            for region matching.
          </div>

          <label className="map-layer-basemap">
            <input
              type="checkbox"
              checked={showBasemap}
              onChange={(event) => onBasemap(event.target.checked)}
              aria-label="Show bundled reference basemap"
            />
            <span>
              <strong>Reference basemap</strong>
              <em>Bundled US states and world countries · Natural Earth / PublicaMundi (public domain)</em>
            </span>
          </label>

          {layers.length === 0 ? (
            <div className="stat-empty-note">
              No feature layers. Add a local GeoJSON or ESRI Shapefile layer; polygon layers become map features, line
              layers draw as polylines for pipelines and routes, and point layers become data with latitude and
              longitude.
            </div>
          ) : (
            <div className="map-layer-list">
              {layers.map((layer, index) => (
                <div className={`map-layer-row ${layer.visible ? '' : 'is-hidden'}`} key={layer.id}>
                  <div className="map-layer-row-head">
                    <label className="map-layer-visible">
                      <input
                        type="checkbox"
                        checked={layer.visible}
                        onChange={(event) => onChange(patchLayer(layers, layer.id, { visible: event.target.checked }))}
                        aria-label={`Show ${layer.name}`}
                      />
                      <span>{layer.name}</span>
                    </label>
                    <span className="map-layer-kind">{layer.kind === 'reference' ? 'reference' : 'feature'}</span>
                    <span className="map-layer-source">{layer.source ?? 'local'}</span>
                    <span className="map-layer-order">
                      <button type="button" className="icon-btn" onClick={() => move(index, -1)} disabled={index === 0} title="Move layer up">↑</button>
                      <button type="button" className="icon-btn" onClick={() => move(index, 1)} disabled={index === layers.length - 1} title="Move layer down">↓</button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onChange(layers.filter((entry) => entry.id !== layer.id))}
                        title={`Remove ${layer.name}`}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                  <div className="map-layer-style">
                    <label className="field">
                      <span>Fill</span>
                      <input
                        type="color"
                        value={layer.color}
                        onChange={(event) => onChange(patchLayer(layers, layer.id, { color: event.target.value }))}
                        aria-label={`${layer.name} fill color`}
                      />
                    </label>
                    <label className="field">
                      <span>Stroke</span>
                      <input
                        type="color"
                        value={layer.stroke}
                        onChange={(event) => onChange(patchLayer(layers, layer.id, { stroke: event.target.value }))}
                        aria-label={`${layer.name} stroke color`}
                      />
                    </label>
                    <label className="field map-layer-opacity">
                      <span>Opacity {Math.round(layer.opacity * 100)}%</span>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={layer.opacity}
                        onChange={(event) => onChange(patchLayer(layers, layer.id, { opacity: Number(event.target.value) }))}
                        aria-label={`${layer.name} opacity`}
                      />
                    </label>
                    <label className="field">
                      <span>Role</span>
                      <select
                        value={layer.kind}
                        onChange={(event) => onChange(patchLayer(layers, layer.id, { kind: event.target.value === 'reference' ? 'reference' : 'feature' }))}
                        aria-label={`${layer.name} layer role`}
                      >
                        <option value="feature">Feature</option>
                        <option value="reference">Reference</option>
                      </select>
                    </label>
                  </div>
                  <div className="map-layer-attribution">
                    {layer.attribution ?? 'Local layer'}
                    {layer.kind === 'reference' && ' · reference layers are drawn beneath feature layers and markers'}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="map-layer-notes">
            <strong>Data layers</strong>
            <span>
              Markers, heat and choropleth layers are configured per visualization in its properties. A marker layer can
              sit over these feature layers; choropleths join regions from every visible feature layer.
            </span>
            <strong>Image and WMS layers</strong>
            <span>
              These need an external, georeferenced service. Asteron does not fetch them automatically; see
              <code>docs/map-layers.md</code> for the integration boundary and attribution requirements.
            </span>
          </div>
        </div>
        <div className="modal-foot">
          <span className="muted">{layers.filter((layer) => layer.visible).length} of {layers.length} feature layers visible</span>
          <button type="button" className="tbtn" onClick={onAdd}>Add GeoJSON or shapefile…</button>
          <button type="button" className="tbtn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

import type { SideTab } from '../lib/types';

type Props = {
  active: SideTab;
  onTab: (tab: SideTab) => void;
  detailCount?: number;
  alertCount?: number;
  onReset?: () => void;
  onClose: () => void;
};

export default function SideTabs({ active, onTab, detailCount = 0, alertCount = 0, onReset, onClose }: Props) {
  return (
    <div className="fp-head">
      <button className={`fp-tab ${active === 'filters' ? 'active' : ''}`} onClick={() => onTab('filters')}>Filters</button>
      <button className={`fp-tab ${active === 'data' ? 'active' : ''}`} onClick={() => onTab('data')}>Data</button>
      <button className={`fp-tab ${active === 'details' ? 'active' : ''}`} onClick={() => onTab('details')}>
        Details{detailCount ? ` (${detailCount.toLocaleString()})` : ''}
      </button>
      <button className={`fp-tab ${active === 'stats' ? 'active' : ''}`} onClick={() => onTab('stats')}>
        Stats
      </button>
      <button className={`fp-tab ${active === 'explore' ? 'active' : ''}`} onClick={() => onTab('explore')} title="Local recommendations for exploring this data">
        Explore
      </button>
      <button className={`fp-tab ${active === 'process' ? 'active' : ''}`} onClick={() => onTab('process')}>
        Process
      </button>
      <button className={`fp-tab ${active === 'whatif' ? 'active' : ''}`} onClick={() => onTab('whatif')}>
        What-if
      </button>
      <button
        className={`fp-tab ${active === 'alerts' ? 'active' : ''}`}
        onClick={() => onTab('alerts')}
        title="Threshold alerts evaluated over the filtered rows"
      >
        Alerts{alertCount ? ` (${alertCount})` : ''}
      </button>
      <span className="spacer" />
      {onReset && <button className="icon-btn" onClick={onReset} title="Reset all filters">⟲</button>}
      <button className="icon-btn" onClick={onClose} title="Hide panel">✕</button>
    </div>
  );
}

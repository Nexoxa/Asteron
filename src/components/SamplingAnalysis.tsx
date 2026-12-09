import { useMemo, useState } from 'react';
import { frequency } from '../lib/stats';
import { bootstrapMeans, meanConfidenceInterval, requiredSampleSize } from '../lib/sampling';

type Props = {
  values: number[];
  column: string;
};

const LEVELS = [
  { value: 0.9, label: '90%' },
  { value: 0.95, label: '95%' },
  { value: 0.99, label: '99%' },
];

function format(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

export default function SamplingAnalysis({ values, column }: Props) {
  const [level, setLevel] = useState(0.95);
  const [target, setTarget] = useState('1');
  const [seed, setSeed] = useState(1);

  const interval = useMemo(() => {
    try {
      return meanConfidenceInterval(values, level);
    } catch {
      return null;
    }
  }, [values, level]);

  const bootstrap = useMemo(() => {
    try {
      return bootstrapMeans(values, { level, seed, resamples: 1000 });
    } catch {
      return null;
    }
  }, [values, level, seed]);

  const requirement = useMemo<{ value?: number; error?: string }>(() => {
    if (!interval) return { error: 'Add at least two values to plan a sample.' };
    const margin = Number(target);
    if (!(margin > 0)) return { error: 'Enter a target margin of error above zero.' };
    try {
      return { value: requiredSampleSize(interval.sd, margin, level) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The sample size could not be estimated.' };
    }
  }, [interval, target, level]);

  const plot = useMemo(() => {
    if (!bootstrap) return null;
    const bins = frequency(bootstrap.means, 16);
    if (!bins.length) return null;
    const width = 300;
    const height = 122;
    const pad = 16;
    const bottom = height - 20;
    const top = Math.max(1, ...bins.map((bin) => bin.count));
    const lo = bins[0].lo;
    const hi = bins[bins.length - 1].hi;
    const px = (x: number) => pad + ((x - lo) / (hi - lo || 1)) * (width - pad * 2);
    const py = (count: number) => bottom - (count / top) * (height - 38);
    return { bins, width, height, pad, bottom, px, py, lo, hi };
  }, [bootstrap]);

  if (!interval || !bootstrap || !plot) {
    return (
      <section className="stat-sampling" aria-label="Sampling analysis">
        <div className="stat-heading">Sampling</div>
        <div className="stat-empty-note">
          The sampling analysis needs at least two numeric values of {column || 'the active column'}.
        </div>
      </section>
    );
  }

  return (
    <section className="stat-sampling" aria-label="Sampling analysis">
      <div className="stat-heading">Sampling</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Confidence level</span>
          <select
            value={level}
            onChange={(event) => setLevel(Number(event.target.value))}
            aria-label="Sampling confidence level"
          >
            {LEVELS.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Target margin (±)</span>
          <input
            type="number"
            min={0}
            step="any"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            aria-label="Target margin of error"
          />
        </label>
      </div>
      <div className="stat-grid">
        <div className="stat-cell">
          <span className="stat-label">Mean</span>
          <span className="stat-value">{format(interval.mean)}</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Margin of error</span>
          <span className="stat-value">{format(interval.margin)}</span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">{LEVELS.find((entry) => entry.value === level)?.label} interval</span>
          <span className="stat-value">
            {format(interval.low)} – {format(interval.high)}
          </span>
        </div>
        <div className="stat-cell">
          <span className="stat-label">Rows needed for ±{target || '?'}</span>
          <span className="stat-value">{requirement.value?.toLocaleString() ?? '—'}</span>
        </div>
      </div>
      {requirement.error && <div className="stat-fit-note">{requirement.error}</div>}
      <div className="stat-fit-note">
        n = {interval.n.toLocaleString()} · sd {format(interval.sd)} · t* {format(interval.critical, 3)}
      </div>

      <figure className="stat-chart stat-sampling-chart">
        <figcaption>
          Bootstrap distribution of the mean · {bootstrap.resamples.toLocaleString()} resamples · seed {bootstrap.seed}
        </figcaption>
        <svg
          viewBox={`0 0 ${plot.width} ${plot.height}`}
          role="img"
          aria-label={`Bootstrap distribution of the ${column} mean with its ${format(bootstrap.level * 100, 0)}% interval`}
        >
          <rect
            x={plot.px(bootstrap.low)}
            y={plot.pad}
            width={Math.max(1, plot.px(bootstrap.high) - plot.px(bootstrap.low))}
            height={plot.bottom - plot.pad}
            fill="rgba(43, 163, 174, 0.09)"
          />
          {plot.bins.map((bin, index) => (
            <rect
              key={`${bin.label}-${index}`}
              x={plot.px(bin.lo) + 0.5}
              y={plot.py(bin.count)}
              width={Math.max(0.5, plot.px(bin.hi) - plot.px(bin.lo) - 1)}
              height={Math.max(1, plot.bottom - plot.py(bin.count))}
              fill="#c9d8dd"
            />
          ))}
          <line
            x1={plot.px(bootstrap.low)}
            x2={plot.px(bootstrap.low)}
            y1={plot.pad}
            y2={plot.bottom}
            stroke="#b03a2e"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <line
            x1={plot.px(bootstrap.high)}
            x2={plot.px(bootstrap.high)}
            y1={plot.pad}
            y2={plot.bottom}
            stroke="#b03a2e"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <line x1={plot.pad} x2={plot.width - plot.pad} y1={plot.bottom} y2={plot.bottom} stroke="#d5dbe1" />
          <text x={plot.pad} y={plot.height - 6} fontSize={8.5} fill="#7a838f">
            {format(plot.lo)}
          </text>
          <text x={plot.width - plot.pad} y={plot.height - 6} fontSize={8.5} fill="#7a838f" textAnchor="end">
            {format(plot.hi)}
          </text>
        </svg>
      </figure>
      <div className="stat-compare">
        <span>
          Bootstrap {format(bootstrap.level * 100, 0)}% interval · {format(bootstrap.low)} to {format(bootstrap.high)}
        </span>
        <span className="muted">Percentile interval over the resampled means.</span>
      </div>
      <div className="stat-test-inline">
        <button type="button" className="scope-btn" onClick={() => setSeed((current) => current + 1)}>
          Resample
        </button>
        <span className="muted">seed {bootstrap.seed}</span>
      </div>
      <div className="fp-note">
        The interval uses the t distribution with n − 1 degrees of freedom. The sample-size estimate holds the current
        standard deviation fixed and refines the normal approximation with t. The bootstrap draws rows with replacement
        from the active scope with a seeded generator, so the same seed reproduces the distribution; percentile bounds
        use linear interpolation between resampled means.
      </div>
    </section>
  );
}

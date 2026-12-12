import { useEffect, useRef, useState } from 'react';
import {
  ADMIN_CAPABILITIES,
  ADMIN_STATUS_LABELS,
  fetchAdminReport,
  formatBytes,
  formatDuration,
  formatPercent,
  type AdminReport,
} from '../lib/deploymentAdmin';

type Props = {
  onClose: () => void;
};

const STATE_LABELS: Record<AdminReport['status'], string> = {
  ready: 'Ready',
  'not-ready': 'Not ready',
  unavailable: 'Unavailable',
};

/**
 * A read-only view of the deployment host that served this page. It shows
 * health, performance and an honest map of the administration scope. It never
 * sends a change: server configuration, users, licences and platform resources
 * stay with their owning service.
 */
export default function DeploymentStatusDialog({ onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [report, setReport] = useState<AdminReport | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let active = true;
    setBusy(true);
    void fetchAdminReport()
      .then((next) => {
        if (active) setReport(next);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refresh = () => {
    setBusy(true);
    void fetchAdminReport().then(setReport).finally(() => setBusy(false));
  };

  const performance = report?.performance;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="modal admin deployment-admin"
        role="dialog"
        aria-modal="true"
        aria-labelledby="deployment-status-title"
        aria-busy={busy}
      >
        <div className="modal-head">
          <span id="deployment-status-title">Deployment status</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close deployment status">
            ✕
          </button>
        </div>
        <div className="modal-body">
          <p className="muted">
            Read-only view of the host that served this page. It checks the public endpoints and shows what this
            deployment does not manage.
          </p>

          {!report && busy && <p className="admin-loading">Checking health, readiness and metrics…</p>}

          {report && (
            <>
              <div className="admin-summary">
                <div>
                  <span>Environment</span>
                  <strong>{report.environment}</strong>
                </div>
                <div>
                  <span>Version</span>
                  <strong>{report.version}</strong>
                </div>
                <div>
                  <span>Uptime</span>
                  <strong>{formatDuration(report.uptimeSeconds)}</strong>
                </div>
                <div>
                  <span>Status</span>
                  <strong className={`admin-state ${report.status}`}>{STATE_LABELS[report.status]}</strong>
                </div>
              </div>

              {report.error && <div className="dialog-note">{report.error}</div>}

              <div>
                <h4>Service checks</h4>
                <ul className="admin-checks">
                  {report.checks.map((check) => (
                    <li key={check.id} className={check.ok ? 'ok' : 'bad'}>
                      <span className="admin-dot" aria-hidden="true" />
                      <strong>{check.label}</strong>
                      <span>{check.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4>System performance</h4>
                {performance ? (
                  <div className="admin-metrics">
                    <div>
                      <span>Requests</span>
                      <strong>{performance.totalRequests.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span>Errors</span>
                      <strong>
                        {performance.errorRequests.toLocaleString()} · {formatPercent(performance.errorRate)}
                      </strong>
                    </div>
                    <div>
                      <span>p95 latency</span>
                      <strong>{performance.p95Seconds === null ? '—' : formatDuration(performance.p95Seconds)}</strong>
                    </div>
                    <div>
                      <span>In flight</span>
                      <strong>{performance.inFlight.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span>Memory</span>
                      <strong>{formatBytes(performance.memoryBytes)}</strong>
                    </div>
                    <div>
                      <span>Event-loop lag</span>
                      <strong>{formatDuration(performance.eventLoopLagSeconds)}</strong>
                    </div>
                    <div>
                      <span>CPU time</span>
                      <strong>{formatDuration(performance.cpuSeconds)}</strong>
                    </div>
                  </div>
                ) : (
                  <p className="muted small">No metrics data. The host may be blocked, stopped or behind a proxy.</p>
                )}
              </div>

              <div>
                <h4>Administration map</h4>
                <ul className="about-capabilities">
                  {ADMIN_CAPABILITIES.map((entry) => (
                    <li key={entry.name}>
                      <span className="about-cap-name">{entry.name}</span>
                      <span className={`about-status ${entry.status}`}>{ADMIN_STATUS_LABELS[entry.status]}</span>
                      <span className="about-cap-detail">{entry.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="muted small">
                This view has no write action. User accounts, groups, licences, resource allocation, routing and
                scheduled tasks need an external service. See docs/limitations-prd.md for the full register.
              </p>
            </>
          )}
        </div>
        <div className="modal-foot">
          <span className="muted">Read-only · data stays in this browser</span>
          <button className="tbtn" onClick={refresh} disabled={busy}>
            {busy ? 'Checking…' : 'Refresh'}
          </button>
          <button className="tbtn primary" onClick={onClose} ref={closeRef}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

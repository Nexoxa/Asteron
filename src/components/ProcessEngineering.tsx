import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import {
  compareParameterByGroup,
  detectDeviations,
  detectShifts,
  operatingConditions,
  optimizeProcess,
  parameterKind,
  processProfiles,
  type ParameterKind,
} from '../lib/process';

type Props = {
  rows: Row[];
  columns: Column[];
};

const KIND_LABEL: Record<ParameterKind, string> = {
  temperature: 'Temperature',
  pressure: 'Pressure',
  flow: 'Flow',
  speed: 'Speed',
  other: 'Other',
};

function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function signed(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${fmt(value, digits)}`;
}

function pText(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  return p < 0.001 ? 'p < 0.001' : `p ${p.toFixed(3)}`;
}

const RECOMMENDATION_LABEL = { increase: 'Increase', decrease: 'Decrease', hold: 'Hold' };

export default function ProcessEngineering({ rows, columns }: Props) {
  const numericNames = useMemo(() => columns.filter((column) => column.type === 'number').map((column) => column.name), [columns]);
  const categoricalNames = useMemo(() => columns.filter((column) => column.type !== 'number').map((column) => column.name), [columns]);
  const profiles = useMemo(() => processProfiles(rows, columns), [rows, columns]);

  const [groupOverride, setGroupOverride] = useState<string | null>(null);
  const [parameterOverride, setParameterOverride] = useState<string | null>(null);
  const [responseOverride, setResponseOverride] = useState<string | null>(null);
  const [goal, setGoal] = useState<'maximize' | 'minimize'>('maximize');

  const guessedGroup =
    categoricalNames.find((name) => /machine|line|reactor|compressor|asset|unit|cell|station|shift|grade|batch/i.test(name)) ??
    categoricalNames[0] ??
    '';
  const groupColumn = groupOverride && categoricalNames.includes(groupOverride) ? groupOverride : guessedGroup;
  const parameter =
    parameterOverride && numericNames.includes(parameterOverride)
      ? parameterOverride
      : numericNames.find((name) => /temperature/i.test(name)) ?? numericNames[0] ?? '';
  const response =
    responseOverride && numericNames.includes(responseOverride) && responseOverride !== parameter
      ? responseOverride
      : numericNames.find((name) => /output|yield|throughput|production|efficiency|quality/i.test(name)) ??
        numericNames.find((name) => name !== parameter) ??
        numericNames[0] ??
        '';

  const comparison = useMemo(
    () => compareParameterByGroup(rows, parameter, groupColumn),
    [rows, parameter, groupColumn]
  );
  const conditionParameters = useMemo(() => {
    const known = profiles.filter((profile) => profile.kind !== 'other').map((profile) => profile.name);
    const list = known.length >= 2 ? known : numericNames;
    return list.slice(0, 4);
  }, [profiles, numericNames]);
  const conditions = useMemo(
    () => operatingConditions(rows, conditionParameters, groupColumn),
    [rows, conditionParameters, groupColumn]
  );
  const deviations = useMemo(
    () => detectDeviations(rows, parameter, groupColumn),
    [rows, parameter, groupColumn]
  );
  const shifts = useMemo(
    () => detectShifts(rows, parameter, groupColumn),
    [rows, parameter, groupColumn]
  );
  const numericKey = numericNames.join('|');
  const optimization = useMemo(
    () => optimizeProcess(rows, response, numericKey ? numericKey.split('|') : [], goal),
    [rows, response, numericKey, goal]
  );

  const cellMap = useMemo(() => {
    const map = new Map<string, (typeof conditions.cells)[number]>();
    for (const cell of conditions.cells) map.set(`${cell.group}|${cell.parameter}`, cell);
    return map;
  }, [conditions]);

  const shifted = shifts.filter((entry) => entry.direction !== 'stable');
  const recognized = profiles.filter((profile) => profile.kind !== 'other').length;
  const gain = optimization && optimization.overallResponse !== 0
    ? (optimization.bestResponse - optimization.overallResponse) / Math.abs(optimization.overallResponse)
    : null;

  return (
    <section className="process-engineering" aria-label="Process engineering">
      <div className="stat-heading">Process engineering</div>
      <div className="stat-empty-note">
        Parameter profiles, machine comparisons, operating conditions, deviation and shift detection, and an observed
        operating window for the current scope. Temperature, pressure and flow are ordinary numeric columns; all figures
        are computed locally and no DCS or historian is called.
      </div>

      {!profiles.length ? (
        <div className="data-empty">This dataset has no numeric process parameters to analyse.</div>
      ) : (
        <>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>Group by</span>
              <select
                value={groupColumn}
                onChange={(event) => setGroupOverride(event.target.value)}
                aria-label="Process grouping column"
              >
                {!categoricalNames.length && <option value="">No grouping column</option>}
                {categoricalNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="stat-prob-field">
              <span>Parameter</span>
              <select
                value={parameter}
                onChange={(event) => setParameterOverride(event.target.value)}
                aria-label="Process parameter column"
              >
                {numericNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="stat-prob-field">
              <span>Optimise for</span>
              <select
                value={response}
                onChange={(event) => setResponseOverride(event.target.value)}
                aria-label="Process response column"
              >
                {numericNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="stat-prob-field">
              <span>Goal</span>
              <select
                value={goal}
                onChange={(event) => setGoal(event.target.value === 'minimize' ? 'minimize' : 'maximize')}
                aria-label="Process optimisation goal"
              >
                <option value="maximize">Maximise</option>
                <option value="minimize">Minimise</option>
              </select>
            </label>
          </div>

          <div className="stat-grid process-summary">
            <div className="stat-cell"><span className="stat-label">Parameters</span><span className="stat-value">{profiles.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Physical parameters</span><span className="stat-value">{recognized.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Rows</span><span className="stat-value">{rows.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Deviations</span><span className="stat-value">{deviations.deviations.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Shifted groups</span><span className="stat-value">{shifted.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Best vs fleet</span><span className="stat-value">{gain === null ? '—' : `${gain > 0 ? '+' : ''}${(gain * 100).toFixed(1)}%`}</span></div>
          </div>

          <div className="stat-heading">Process parameter analysis</div>
          <div className="spatial-table-wrap">
            <table className="stat-test-table spatial-table" aria-label="Process parameter profiles">
              <thead>
                <tr><th>Parameter</th><th>Kind</th><th>N</th><th>Mean</th><th>SD</th><th>CV</th><th>p5–p95</th><th>Drift</th><th>Lag-1</th><th>Outliers</th></tr>
              </thead>
              <tbody>
                {profiles.slice(0, 10).map((profile) => (
                  <tr key={profile.name}>
                    <td title={profile.name}>{profile.name}</td>
                    <td><span className={`process-kind process-kind-${profile.kind}`}>{KIND_LABEL[profile.kind]}</span></td>
                    <td>{profile.count.toLocaleString()}</td>
                    <td>{fmt(profile.mean)}</td>
                    <td>{fmt(profile.sd)}</td>
                    <td>{profile.cv === null ? '—' : `${(profile.cv * 100).toFixed(1)}%`}</td>
                    <td>{fmt(profile.p05)}–{fmt(profile.p95)}</td>
                    <td>{signed(profile.drift)}</td>
                    <td>{fmt(profile.autocorrelation, 2)}</td>
                    <td>{profile.deviations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {profiles.length > 10 && (
            <div className="stat-empty-note">Showing the first 10 of {profiles.length} numeric parameters.</div>
          )}

          <div className="stat-heading">Production parameter comparison</div>
          {!groupColumn ? (
            <div className="stat-empty-note">Choose a grouping column to compare parameters across machines or shifts.</div>
          ) : !comparison ? (
            <div className="stat-empty-note">
              At least two groups with values are needed to compare {parameter || 'this parameter'}.
            </div>
          ) : (
            <>
              <div className="spatial-pattern-line">
                {comparison.parameter} by {comparison.groupColumn}: overall mean {fmt(comparison.overallMean)} · spread{' '}
                {fmt(comparison.spread)} · {comparison.anova ? `F ${fmt(comparison.anova.f)} · ${pText(comparison.anova.p)} · η² ${fmt(comparison.anova.etaSquared, 2)}` : 'ANOVA not available'}.
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Parameter comparison by group">
                  <thead>
                    <tr><th>Group</th><th>N</th><th>Mean</th><th>Delta</th><th>z offset</th><th>Offset</th></tr>
                  </thead>
                  <tbody>
                    {comparison.groups.slice(0, 12).map((group) => (
                      <tr key={group.name}>
                        <td title={group.name}>{group.name}</td>
                        <td>{group.count}</td>
                        <td>{fmt(group.mean)}</td>
                        <td>{signed(group.delta)}</td>
                        <td>{signed(group.z)}</td>
                        <td>
                          <span className="process-offset-track">
                            <span
                              className={`process-offset-fill ${(group.z ?? 0) >= 0 ? 'high' : 'low'}`}
                              style={{ width: `${Math.min(100, Math.abs(group.z ?? 0) * 40)}%` }}
                            />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="stat-heading">Machine operating conditions</div>
          {!groupColumn || !conditions.groups.length ? (
            <div className="stat-empty-note">Choose a grouping column to map operating conditions.</div>
          ) : (
            <>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table process-condition-table" aria-label="Operating condition matrix">
                  <thead>
                    <tr>
                      <th>Group</th>
                      {conditions.parameters.map((name) => <th key={name}>{name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {conditions.groups.slice(0, 10).map((group) => (
                      <tr key={group}>
                        <td title={group}>{group}</td>
                        {conditions.parameters.map((name) => {
                          const cell = cellMap.get(`${group}|${name}`);
                          return (
                            <td
                              key={name}
                              className={cell ? `process-condition process-condition-${cell.direction}` : ''}
                              title={cell?.z === null || cell === undefined ? undefined : `${group} · ${name}: z ${signed(cell.z)}`}
                            >
                              {cell ? <><span>{fmt(cell.mean)}</span><em>{signed(cell.z, 1)}</em></> : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="spatial-pattern-line">
                Offsets at or beyond 1 SD from the fleet mean:
                {' '}
                {conditions.cells.filter((cell) => cell.direction !== 'typical').length
                  ? conditions.cells
                      .filter((cell) => cell.direction !== 'typical')
                      .slice(0, 4)
                      .map((cell) => `${cell.group} ${cell.direction} ${cell.parameter} (${signed(cell.z, 1)} SD)`)
                      .join(' · ')
                  : 'none in this scope.'}
              </div>
            </>
          )}

          <div className="stat-heading">Process deviation detection</div>
          {!deviations.deviations.length ? (
            <div className="stat-empty-note">
              No {parameter || 'parameter'} reading is beyond 3.2 robust standard deviations inside its group, or a group
              has fewer than five readings.
            </div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Detected process deviations">
                <thead>
                  <tr><th>Group</th><th>Row</th><th>Value</th><th>Robust z</th><th>Direction</th></tr>
                </thead>
                <tbody>
                  {deviations.deviations.slice(0, 8).map((entry) => (
                    <tr key={`${entry.group}-${entry.rowIndex}`} className="degradation-flag">
                      <td title={entry.group}>{entry.group}</td>
                      <td>{entry.rowIndex + 1}</td>
                      <td>{fmt(entry.value)}</td>
                      <td>{signed(entry.z, 1)}</td>
                      <td>{entry.direction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="spatial-pattern-line">
            {deviations.analyzed.toLocaleString()} readings in {deviations.groups} group{deviations.groups === 1 ? '' : 's'} scanned
            · baselines are inside each group, so a machine offset is not a deviation.
          </div>

          <div className="stat-heading">Process stability</div>
          {!shifts.length ? (
            <div className="stat-empty-note">At least six readings in a group are needed for a half-split shift scan.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Process shift scan">
                <thead>
                  <tr><th>Group</th><th>N</th><th>First half</th><th>Second half</th><th>Change</th><th>Shift (SD)</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {shifts.slice(0, 8).map((entry) => (
                    <tr key={entry.group} className={entry.direction === 'stable' ? '' : 'degradation-flag'}>
                      <td title={entry.group}>{entry.group}</td>
                      <td>{entry.count}</td>
                      <td>{fmt(entry.firstMean)}</td>
                      <td>{fmt(entry.secondMean)}</td>
                      <td>{signed(entry.change)}</td>
                      <td>{fmt(entry.shiftSd, 2)}</td>
                      <td>{entry.direction === 'stable' ? 'Stable' : entry.direction === 'up' ? 'Shifted up' : 'Shifted down'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {shifts.length > 0 && (
            <div className="spatial-pattern-line">
              The half-split scan follows table row order; use a time-ordered table so the two halves are comparable.
            </div>
          )}

          <div className="stat-heading">Process optimisation · observed window</div>
          {!optimization ? (
            <div className="stat-empty-note">
              At least eight rows with a numeric response and one other numeric factor are needed for an observed window.
            </div>
          ) : (
            <>
              <div className="spatial-pattern-line">
                Best {optimization.bestCount} of {optimization.rowsUsed} rows by {optimization.goal} {optimization.response}:
                mean {fmt(optimization.bestResponse)} vs fleet {fmt(optimization.overallResponse)}.
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Observed operating window">
                  <thead>
                    <tr><th>Factor</th><th>Recommendation</th><th>Fleet mean</th><th>Best-window mean</th><th>Effect (SD)</th><th>Window p10–p90</th></tr>
                  </thead>
                  <tbody>
                    {optimization.factors.slice(0, 8).map((factor) => (
                      <tr key={factor.name}>
                        <td title={factor.name}>{factor.name}</td>
                        <td>
                          <span className={`process-recommendation process-recommendation-${factor.recommendation}`}>
                            {RECOMMENDATION_LABEL[factor.recommendation]}
                          </span>
                        </td>
                        <td>{fmt(factor.overallMean)}</td>
                        <td>{fmt(factor.bestMean)}</td>
                        <td>{signed(factor.effectSd, 2)}</td>
                        <td>{fmt(factor.windowLow)}–{fmt(factor.windowHigh)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="spatial-pattern-line">{optimization.note}</div>
            </>
          )}

          <div className="fp-note">
            Parameter profiles use all readings in scope; drift is the least-squares change over the row order, lag-1 is
            the adjacent-value correlation, and profile outliers are beyond 3.2 fleet-wide median/MAD deviations (the
            deviation scan below baselines inside each group instead). Group comparisons show the
            offset from the fleet mean in overall standard deviations, with a one-way ANOVA when the groups allow it.
            Operating conditions use the same offsets. Deviation scans baseline inside each group, and the stability scan
            compares the second half of each group with the first in standard deviations. The optimisation window compares
            the best-performing quarter with the fleet mean; factors move together, so treat it as a starting point for a
            controlled trial, not a cause. Live DCS, OPC-UA and historian feeds remain integration-backed.
          </div>
        </>
      )}
    </section>
  );
}

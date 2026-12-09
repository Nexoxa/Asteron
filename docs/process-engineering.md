# Process engineering

The **Statistics → Process engineering** workspace profiles physical parameters,
compares machines, maps operating conditions, finds deviations and shifts, and
builds an observed operating window for optimisation. It reads the rows in the
current Statistics scope (all rows, the marked selection or the unmarked
remainder), so filters apply first. Everything is computed locally; no DCS,
OPC-UA server or historian is called, and no row is sent anywhere.

The existing **Process** panel remains the place for control charts and
capability: individuals (I-MR), X-bar/R, p/c/u charts, Nelson rules 1–8,
phase limits and Cp/Cpk/Pp/Ppk. This workspace adds the parameter and
machine-level analysis around them.

## Inputs

- **Group by** — a categorical column such as `Machine`, `Line`, `Shift` or
  `Grade`. It drives the comparison, operating-condition matrix, deviation
  baselines and shift scan.
- **Parameter** — the numeric column to compare and scan, by default the first
  temperature-like column.
- **Optimise for** — the numeric response, by default an output, yield or
  throughput column.
- **Goal** — maximise or minimise the response.

Every numeric column is profiled. Names containing temperature, pressure, flow
or speed are tagged as those physical kinds; other numeric columns are still
profiled and usable.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Process parameter analysis | **Process parameter analysis** table: count, mean, SD, coefficient of variation, p5–p95, drift over the row order, lag-1 autocorrelation and robust outlier count per numeric parameter. |
| Process optimization | **Process optimisation · observed window**: the best-performing quarter of rows by the chosen response, with the factor means, effect in SD units, recommended direction and p10–p90 window. An association, not a designed experiment. |
| Process stability monitoring | **Process stability** half-split scan per group, plus the Nelson-rule signals in the **Process** panel. |
| Process capability analysis | **Process panel**: Cp/Cpk from within-subgroup sigma and Pp/Ppk from overall deviation, with optional LSL/USL and an in-specification count. |
| Statistical process control | **Process panel**: I-MR, X-bar/R and p/c/u charts, subgroup sizes, phase limits and selectable Nelson rules 1–8. |
| Production parameter comparisons | **Production parameter comparison** table: group means, delta from the fleet mean, standardised offset and a one-way ANOVA with eta squared. |
| Temperature analysis | Temperature columns get their own kind tag; the profile, comparison, condition and deviation sections apply unchanged. |
| Pressure analysis | Same workflow for pressure columns. |
| Flow-rate analysis | Same workflow for flow, throughput and rate columns. |
| Machine operating-condition analysis | **Machine operating conditions** matrix: each machine's mean and standardised offset per physical parameter, with high/low cells and a plain-language offset list. |
| Process deviation detection | **Process deviation detection**: robust median/MAD outliers per group, so a machine offset is not a spike; the **Process** panel adds rule-based signals. |

## Workflow

1. Open **Stats** and scroll to **Process engineering**.
2. Confirm the grouping column, parameter, response and goal.
3. Read the parameter table for spread, drift and autocorrelation.
4. Compare the selected parameter across groups and read the ANOVA.
5. Scan the operating-condition matrix for machines that run high or low.
6. Check the deviation table for spikes and the stability table for shifts.
7. Read the observed window, then test the recommended settings in a
   controlled trial.

## Methods and limits

- **Profiles.** Counts use non-missing numeric readings. Drift is the
  least-squares change over the row order (not time); lag-1 is the Pearson
  correlation of adjacent rows; CV is SD over the absolute mean. Profile
  outliers use a fleet-wide median/MAD threshold of 3.2.
- **Comparisons.** The standardised offset is the group mean minus the fleet
  mean, divided by the fleet standard deviation. A one-way ANOVA runs when the
  groups allow it; eta squared is the between-group share of total variation.
  These are descriptive unless the data come from a controlled design.
- **Operating conditions.** A cell is high or low at or beyond 1 SD from the
  fleet mean. This finds machine offsets; it does not prove a cause.
- **Deviations.** The baseline is the median and MAD inside each group, so a
  machine that always runs hot is not flagged reading by reading. Fewer than
  five readings in a group are not scanned.
- **Stability.** The scan splits each group's rows in half and expresses the
  change in overall SD units; 1 SD or more is labelled shifted up or down. It
  follows table row order, so use a time-ordered table. It is not a CUSUM or a
  change-point model.
- **Optimisation window.** The best quarter of rows is selected by the response;
  factor means are compared with the fleet mean in overall SD units. A direction
  needs at least 0.2 SD to move off hold. Factors usually move together, so the
  window is a starting point for a controlled trial, not a causal recipe. There
  is no closed-loop setpoint write.
- **Units.** Temperature, pressure and flow are ordinary numeric columns; the
  workspace reports the units in the column name and does no conversion.

## Reproducible manual verification

1. Open the **Process Line** sample and select **Stats**.
2. Scroll to **Process engineering**. Confirm `Machine`, `Temperature C`,
   `Output kg/h` and `Maximise` are selected, and the summary reports 6
   parameters, 4 physical parameters, 480 rows, 3 deviations, 1 shifted group
   and +2.8% best versus fleet.
3. Confirm the parameter table shows temperature mean 181.99, SD 3.19, p5–p95
   178.85–187.08, lag-1 0.74 and 9 profile outliers.
4. Check the comparison: Reactor B 186.59, delta +4.6, z +1.44, with
   `F 412.1 · p < 0.001 · η² 0.72`.
5. Check the condition matrix: Reactor B is high in temperature (+1.4 SD) and
   Compressor D is high in pressure (+1.6 SD).
6. Confirm three deviations in Reactor B (rows 151, 181 and 211, values about
   203–204, robust z 13.9–15.2) and a Reactor C shift from 180.66 to 182.00
   (+1.35, 1.09 SD).
7. Read the observed window: best 120 of 480 rows, output 518.95 vs 504.99;
   increase temperature (effect +0.46 SD, window 179.25–187.07), increase
   pressure and flow, hold speed.
8. Set **Group by** to `Shift` and **Optimise for** `Output kg/h` with
   **Minimise**; confirm the comparison, deviations and optimisation table
   update and the minimised window lowers flow and pressure.
9. Open the **Process** panel; confirm the individuals chart for
   `Temperature C` reports centre 181.99, UCL 185.35 and LCL 178.63, with rule
   signals listed.
10. Paste a text-only table (for example `Machine,Status`); confirm the
    workspace shows its no-numeric empty state.
11. Tab through the four selects; confirm each has a visible focus ring and a
    screen-reader label.

Automated coverage is in `test/process.test.ts`: parameter-name kinds, profiles,
missing values and outliers, group comparisons and ANOVA, the operating matrix,
within-group deviations, half-split shifts, optimisation direction and windows,
small-sample guards and the deterministic process fixture.

## Offline and privacy

Readings stay in the renderer. The workspace calls no DCS, OPC-UA server,
historian or LIMS, and saving an analysis stores only the data the document
already contains. Live tags, setpoint writes, alarm acknowledgement and
laboratory results are opt-in integration boundaries with an operator-supplied
endpoint.

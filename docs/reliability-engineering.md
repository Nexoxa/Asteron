# Reliability engineering

The **Statistics → Reliability engineering** workspace turns failure history into
lifetime and risk figures. It reads the rows in the current Statistics scope (all
rows, the marked selection or the unmarked remainder), so filters apply first.
Every figure is computed locally; no CMMS, historian or telemetry service is
called, and no row is sent anywhere.

## Inputs

- **Equipment** — the machine, unit or component identifier. `Unit`, `Machine`,
  `Equipment`, `Asset`, `Pump`, `Compressor`, `Tool` and `Component` are preferred;
  a production `Line` column is used only when no unit column exists.
- **Date** — the event date, used to build inter-failure intervals.
- **Failure flag** — `1`/`0`, `true`/`false`, `yes`/`no` and worded values such as
  `Failure`, `Breakdown` or `Fault` all work. With a time-to-failure column the
  flag marks failed and censored spells; without one, every dated failure becomes
  an interval.
- **Time to failure** — an optional numeric column with the observed time of each
  spell (run hours, cycles or days). It is the preferred input for a true
  time-to-failure analysis. Without it, intervals between dated failures are used.
- **Downtime / consequence** — mean minutes lost per failure, used to weight risk.
- **Criticality** — an optional severity class that travels with each unit.

## Capability map

| Backlog capability | Where it is available |
| --- | --- |
| Reliability analysis | Fleet reliability `R(t)`, MTBF, observed exposure and a right-censored Weibull fit over the current scope. |
| Failure-rate analysis | **Failure-rate analysis** per equipment: spells, failures, exposure, failures per 1,000 time units, MTBF and share of failures. |
| Failure distribution modelling | Weibull and exponential maximum-likelihood fits, compared by AIC; the better-fitting distribution is stated. |
| Weibull analysis | Shape and scale, profile-likelihood 95% interval for the shape, mean/median/B10 life, survival and hazard at a horizon, and a Weibull probability plot with median ranks. |
| Time-to-failure analysis | Recorded time-to-failure spells, or inter-failure intervals from dated events, with failed and right-censored spells counted separately. |
| Survival analysis through supported statistical functionality | **Kaplan–Meier** survival steps with at-risk counts, Greenwood standard errors, 95% intervals and median survival. |
| Equipment lifetime analysis | B10, median and mean life per fleet, and MTBF and exposure per equipment. |
| Reliability prediction | `R(horizon)`, expected failures in the horizon and the probability of no failure, from observed exposure and the fitted Weibull. |
| Failure pattern identification | Shape and its interval classify the pattern as wear-out (β above 1), infant mortality (β below 1), random (consistent with 1) or mixed. |
| Risk-based maintenance analysis | **Risk-based maintenance** ranking: chance of failure in the horizon times mean downtime per failure, with a 0–100 score, band and recommended action. |

## Workflow

1. Open **Stats** and scroll to **Reliability engineering**.
2. Confirm the equipment, date, failure, time-to-failure, downtime and criticality
   columns. Use a time-to-failure column when the raw spells exist; otherwise let
   dated failures build intervals.
3. Read the summary: spells, failures, censored spells, MTBF, shape, scale, B10,
   median life, reliability at the horizon, expected failures and pattern.
4. Check the Weibull card: shape interval, pattern text and the AIC comparison.
5. Review the probability plot and the Kaplan–Meier table for the survival shape.
6. Set the **Horizon** to your maintenance interval; the survival note, summary
   and risk ranking follow it.
7. Work down the risk table and use the action text to plan the next intervention.

## Methods and limits

- **Spells.** With a time-to-failure column each row is one spell. Without one,
  dated failures become intervals between consecutive failures per asset, and the
  time from the last failure to the reference date is a right-censored spell.
  Zero-length intervals (same-day failures) and non-positive times are dropped and
  counted as skipped. The interval mode needs a date column; the duration mode
  does not.
- **Censoring.** A censored unit contributes the time it is known to have run, not
  its unknown failure time. The last event per asset is usually the censored one.
- **Weibull fit.** Shape and scale are maximum-likelihood estimates over failed and
  censored spells. The shape interval is a profile-likelihood interval at 95%.
  At least two failures and three spells with different times are needed; flat
  samples return no fit rather than a degenerate shape.
- **Exponential fit.** A single-parameter MLE over the same exposure, used only for
  the AIC comparison. A lower AIC is better; the difference is reported, and a
  small difference is called equal.
- **Lifetime figures.** B10 is the time at 10% expected failures,
  `η × (−ln 0.9)^(1/β)`; the median is `η × (ln 2)^(1/β)`; the mean uses the gamma
  function `η × Γ(1 + 1/β)`.
- **Survival.** Kaplan–Meier steps at failure times, with Greenwood standard errors
  and normal-approximation intervals clipped to 0–100%. Median survival is the
  first step at or below 50%.
- **Failure rate.** Failures divided by observed exposure (failed plus censored
  time), reported per 1,000 time units. MTBF is exposure over failures. These are
  observed figures, not nameplate rates.
- **Risk.** Probability of at least one failure in the horizon is
  `1 − exp(−horizon / MTBF)` per asset, falling back to the fleet Weibull
  `1 − R(horizon)` when an asset has no interval. It is multiplied by mean downtime
  per failure and rescaled to a 0–100 ranking score. The score is an ordering aid,
  not a probability or a work-order system.
- **Pattern.** The classification uses the shape interval, so a wide interval can
  read mixed or random. It describes the observed spells; it does not prove a
  physical failure mechanism.

## Reproducible manual verification

1. Open the **Pump Fleet Reliability** sample and select **Stats**.
2. Scroll to **Reliability engineering**. Confirm `Unit`, `Date`, `Failure`,
   `Run Hours`, `Downtime Min` and `Criticality` are selected, and the summary
   reports 132 spells, 120 failures, 12 censored, MTBF 788.7 h, shape 1.92,
   scale 864.7 h, B10 268.1 h, median 714.5 h, 90.0% reliability at 268 h,
   4.08 expected failures and **Wear-out**.
3. Confirm the Weibull card shows shape 1.922 with a 95% interval of 1.67–2.19 and
   that AIC prefers Weibull (1,779 vs 1,842.9).
4. Set **Horizon** to `200`; confirm reliability rises to 94.2% and expected
   failures fall to 3.04.
5. Read the Kaplan–Meier table (first step 68 h, 132 at risk, survival 99.2%) and
   the median-survival note (709 h).
6. Confirm the failure-rate table ranks `Pump P-109` first at 2.23 per 1,000 h and
   the risk table ranks `Pump P-104` first (score 100, High, 142 min consequence).
7. Load the **Production Line** sample, open Stats and confirm the workspace
   switches to inter-failure intervals in days: 258 spells, 256 failures,
   2 censored, shape 1.47 and 1.6 d MTBF-ish rates.
8. Load **Retail Sales**; confirm the empty-state notes explain that two failures
   are needed for a Weibull fit and that no survival steps exist.
9. Tab through the six column selects, the date input and the horizon input;
   confirm every control has a visible focus ring and a screen-reader label.

Automated coverage is in `test/reliability.test.ts`: column guessing, recorded and
interval spell building, censored Weibull recovery, lifetime identities, shape
intervals and patterns, exponential fit and AIC comparison, Kaplan–Meier steps and
median, failure rates and MTBF, fleet prediction, risk ranking and the probability
plot.

## Offline and privacy

Failure rows stay in the renderer. The workspace calls no CMMS, EAM, historian or
telemetry service, and saving an analysis stores only the data the document
already contains. Live condition and vibration feeds, oil-analysis labs, CMMS
failure codes and scheduled scoring are opt-in integration boundaries with an
operator-supplied endpoint.

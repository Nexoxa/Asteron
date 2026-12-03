# ADR 0001 — One expression language for calculated columns and filters

- Status: accepted
- Date: 2026-12-03
- Related: issue #118 (Calculated expressions), `src/lib/formula.ts`, `src/lib/data.ts`

## Context

Asteron needs user-authored expressions in several places: calculated columns, expression filters, reference-line values and the quick-check formulas in the preparation panel. Each surface could grow its own mini language, but that would mean several parsers, several error vocabularies and several answers to "what does `[Sales] > 100` return here?".

The platform is local-first and must stay inspectable: documents are plain JSON, there is no server-side engine, and every evaluation happens in the browser or the Electron renderer.

## Decision

There is exactly **one** expression implementation: `src/lib/formula.ts`.

1. **Grammar.** A hand-written recursive-descent parser produces a typed AST. Columns are written `[Column name]`, function names are upper case, operators are the familiar comparison, arithmetic and boolean set, and `AND`/`OR` are also available as `&&`/`||`.
2. **Evaluation is row-oriented.** `computeFormula(rows, columns, formula, type)` evaluates the AST once per row against a row object, with a per-call memo of expensive sub-expressions. Window functions (`RUNNINGSUM`, `RUNNINGAVG`, `MOVINGAVG`, `RANK`, `PCTOFTOTAL`, `LAG`, `LEAD`) receive the whole column series and the current row index, so "over" and cumulative calculations are expressed without a separate window syntax.
3. **Validation and evaluation share the code path.** A formula is validated by parsing it and checking the referenced fields against the current columns; an invalid formula returns `{ error }` and is surfaced verbatim in the dialog or the filter panel instead of throwing.
4. **Consumers do not re-implement semantics.**
   - Calculated columns store `{ name, type, calculated: true, formula }` on the column and materialise values into the document rows, so charts, aggregation, marking and export treat them like any other column.
   - Expression filters store the formula under `EXPRESSION_FILTER_KEY` and use a per-row truthiness rule (`true`, non-zero numbers, non-empty text) over the same evaluator.
5. **Failure never destroys the workspace.** A broken expression filter filters nothing (rather than everything), and a broken calculated column cannot be saved.

## Alternatives considered

- **A SQL/`WHERE` fragment evaluated by a library.** Adds a dependency and a second type system, and conflicts with the local-first, dependency-light constraint.
- **Per-visualization expressions.** Would let a chart and a filter disagree about the same formula, and duplicates parsing and error messages.
- **A separate window/`OVER` clause grammar.** The series-based window functions already cover running totals, moving averages, rank, percent of total and lag/lead without new syntax.

## Consequences

- One evaluator, one error vocabulary, one set of tests (`test/filters.test.ts`, slice of `test/formula.test.ts`), and consistent behaviour between columns, filters and the preparation panel.
- Row-oriented evaluation is correct for per-row formulas and the current window functions. True grouped aggregation within an expression (for example "share of the segment total") is not expressible yet; it belongs to the planned preparation graph, which will keep the same evaluator and add group keys around it.
- The document schema stays readable: formulas are strings on the column, so an older document without them keeps loading.

## Migration path

The planned preparation graph (see `docs/architecture.md`, Extension roadmap) will represent each step as a node that references this same evaluator. Calculated columns become one kind of node, with lineage recorded per step; existing `{ calculated, formula }` columns migrate to a single-column node with no behaviour change.

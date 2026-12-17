# PDS Insight — metrics specification

**Status (2026-12-16):** Partially implemented. The application displays
as-published values and implements the reconciliation checks and the
offtake-to-allocation ratio described below. It does not publish a merged
historical series, a distribution series, trends, or rankings. Definitions for
“Distribution” remain unresolved.

## Measure definitions

- **Allocation:** Foodgrains allocated from the Central Pool to State
  governments for further distribution (bulletin glossary, printed page 2 /
  PDF page 5). It is an administrative quantity, not proof of lifting or
  beneficiary receipt.
- **Offtake/lifting:** The quantity lifted by State governments from the Central
  Pool for further distribution (same glossary). It is not beneficiary
  distribution.
- **Distribution:** The State/UT tables report a separate “Distribution”
  measure with AAY and PHH columns, but the inspected glossary does not define
  its operational meaning. Treat it as a source-labelled quantity only. Do not
  assume household receipt, consumption, or equivalence with IMPDS
  transactions.

These measures keep their source, geography, scheme, commodity, unit, and exact
reporting period. They are not equated, and no same-period balance is forced.

## Implemented

### Offtake-to-allocation ratio

- Formula: `100 × offtake / allocation`, matched on geography, edition, window,
  measure category, and the displayed monthly table.
- Implementation: `src/lib/ratio.ts`, used by the compare view.
- Output: one decimal place, e.g. `97.4%`.
- A missing input or a zero allocation returns “not available”; it is never
  shown as zero or infinity.
- Interpretation: reported offtake relative to reported allocation for that
  grouping. It does not establish utilization, entitlement fulfilment, leakage,
  or beneficiary receipt. A ratio above 100% is a prompt to check carryover,
  period alignment, and definitions, not an accusation.

### Reconciliation checks

All comparisons use integer thousandths and preserve the printed decimal
strings. A difference is `rounding` when
`2 × |difference| ≤ rounded quantity count`; otherwise it is `material`. The
boundaries are inclusive.

| Check | Comparison | Rounded quantities | Inclusive threshold |
|---|---|---|---|
| (a) | Printed Total vs the sum of the 36 State/UT rows | 37 | ±0.0185 thousand tons |
| (b) | Printed row components vs the printed row Total | 4 (fixed count used by the importer) | ±0.002 thousand tons |
| (c) | Cumulative(N) − cumulative(N−1) vs monthly(N) | 3 | ±0.0015 thousand tons |

Implemented in `scripts/extract_may_2026_state_table.py`,
`scripts/import_data.mjs`, and `scripts/import_logic.mjs`.

Status effects:

- Material within-edition differences and missing cells make the affected
  observation `provisional`.
- Rounding differences do not change validation status.
- Cross-edition check (c) is recorded but is status-neutral.
- May 2026 has no prior cumulative edition, so check (c) is recorded as
  `not_applicable_no_previous_edition`.

### Distribution reconciliation flag

For each geography, category, and column, printed distribution values are
compared across editions. The API reports matches, mismatches, and
not-comparable cells. The current result is 117 matches, 325 mismatches, and 2
not-comparable comparisons out of 444. Because the measure does not reconcile,
the UI does not present a distribution series or chart.

### Missing cells

A blank source cell is stored as `NULL` and displayed as an em dash with the
tooltip “not reported in source”. It is never zero. Missing cells are listed in
the data-quality view and make the affected observation provisional.

## Proposed, not implemented

These metrics remain proposals. They are not computed or displayed by the
current application.

| Metric | Formula | Why it is not shown |
|---|---|---|
| Allocation quantity sum | Sum `allocation_qty` for a selected grouping and period | Values are displayed as published; no aggregation is published. |
| Offtake quantity sum | Sum `offtake_qty` for the same grouping and period | Same as above. |
| Allocation–offtake gap | `allocation_qty − offtake_qty` | Requires verified period alignment and would invite a loss interpretation the data cannot support. |
| Distribution per covered person | `1000 × distribution_MT / beneficiary_count` | Distribution is undefined and beneficiary counts are not imported. |
| Regional share | `100 × state_metric / India_metric` | The source totals are not treated as a complete, non-overlapping national total. |
| Comparable-period change | `100 × (x_t − x_prev) / x_prev` | No verified comparable series exists; the app deliberately shows no trend. |
| Expected-cell completeness | `100 × valid cells / expected cells` | The expected applicable set is not defined. |
| State-to-national reconciliation difference | `sum(state) − reported_India` | Check (a) implements the absolute difference; the percent variant is not published. |
| Unusual-change review flag | `0.6745 × (x_t − median(B)) / MAD(B)` | No baseline length or flag threshold has been approved. |

For any future formula, `x` is a verified quantity and `t` is an explicit
reporting period, not a retrieval date. A missing input makes a derived metric
unavailable; zero is not substituted.

## Period, update, and missing-data rules

1. **Align before comparing.** Compare calendar month with calendar month, and
   year-to-date with the same start and end months. Do not infer “up to” from a
   table title alone. Source-reported historical summaries are shown as printed,
   not as a comparable series.
2. **Preserve publication updates.** Keep edition, retrieval date, hash, and
   revision status. Never add duplicate original and updated records together.
3. **Distinguish zero from missing.** A printed zero is a value. Blank,
   suppressed, unavailable, and not-applicable are separate states.
4. **Guard denominators.** A zero denominator yields not applicable, never
   infinity or an invented zero rate.
5. **Normalize only verified units.** The imported unit is thousand tons.
   Preserve source quantities; do not silently convert to metric tonnes.
6. **Keep levels distinct.** Do not treat State/UT, district, FPS,
   transaction, and person-level measures as interchangeable.
7. **Interpret flags cautiously.** Reconciliation gaps prompt source and period
   checks. They do not establish cause or intent, and the app does not claim
   fraud or food leakage.

## Decisions still required

DFPD has not confirmed the reporting periods, the operational definition of
“Distribution”, publication-update conventions, or reuse terms. Until then,
only the implemented checks above are published; the proposed metrics remain
definitions for review.

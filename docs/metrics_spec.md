# PDS Insight — metrics specification

**Review status:** Phase 0 proposal. Metrics are conditional on source
definitions, fields, periods and units being verified. Field names below are
conceptual labels, not a database schema. No findings or numeric results are
reported.

## Measure definitions

- **Allocation:** The DFPD May 2026 Foodgrains Bulletin defines this as
  foodgrains allocated from the Central Pool to State governments for further
  distribution (glossary, printed page 2 / PDF page 5). It is an
  administrative quantity, not proof that grain was lifted or reached a
  beneficiary.
- **Offtake/lifting:** The same glossary defines this as the quantity of
  foodgrains lifted by State governments from the Central Pool for further
  distribution (printed page 2 / PDF page 5). Do not treat it as beneficiary
  distribution. Recheck this definition against any other source before
  combining measures.
- **Distribution:** The May 2026 bulletin reports a separate “Distribution”
  measure with AAY and PHH subcolumns in its State/UT tables (printed pages
  15–16 / PDF pages 18–19), but the inspected glossary does not define its
  operational meaning. Until clarified, treat it only as a source-labelled
  quantity; do not assume it means household receipt, consumption or the same
  transaction measure as IMPDS.

These measures must retain their source, geography, scheme, commodity, unit
and exact reporting period. Do not equate allocation, offtake and distribution
or force a same-period balance: timing, stocks, carry-forward, later updates and
different reporting coverage can separate them.

## Proposed metrics

| Metric | Formula and required inputs | Unit | Interpretation and limitations |
|---|---|---|---|
| **Allocation quantity** | Sum `allocation_qty` for one State/UT (or India total), scheme, commodity and exact period. | Source unit; normalize to metric tonnes (MT) only after verifying conversion. | Authorized amount for that grouping. A sum is valid only when records are mutually exclusive and not duplicate or superseding orders. It does not measure delivery or need. |
| **Offtake quantity** | Sum `offtake_qty` for the same geography, scheme, commodity and period. | Source unit; normalize to MT only after verification. | Reported quantity lifted under the source definition. A period may not align with the allocation authorization or consumer distribution period. |
| **Offtake-to-allocation ratio** | `100 × offtake_qty / allocation_qty`. Inputs must match geography, scheme, commodity, unit and reporting period. | Percent (%) | Describes reported offtake relative to allocation. It does not claim utilization, entitlement fulfillment or leakage. If allocation is zero, return not applicable; do not divide or report zero. A ratio above 100% requires checks for carryover, period mismatch, later updates and definitions, not an accusation. |
| **Allocation–offtake gap** | `allocation_qty − offtake_qty` for aligned inputs. | MT (after verified normalization) | Positive values mean reported allocation exceeds reported offtake for the selected grouping and periods. The difference is not necessarily unlifted stock or a loss; timing and source coverage may explain it. |
| **Distribution per covered person** | `1000 × distribution_qty_MT / beneficiary_person_count`, using a beneficiary count valid for the same geography, scheme and period. | kg per covered person per period | Supports cautious regional comparison. Requires MT and person-count definitions to be verified and time-aligned. Do not substitute ration-card counts for people; distributions may reflect entitlement, household composition, eligibility and reporting coverage. |
| **Regional share** | `100 × state_metric / India_metric`, calculated separately for allocation, offtake or distribution with the same scheme, commodity and period. | Percent (%) | Shows a region's share of the reported national total, not per-capita fairness or adequacy. If the national denominator is zero or missing, return not applicable. Check that State/UT records form a complete, non-overlapping national total. |
| **Comparable-period change** | `100 × (x_t − x_prev) / x_prev`, where `x` is one selected quantity and `prev` is the directly comparable prior period. Compare the same geography, scheme, commodity and measure. | Percent (%) | Describes change, not its cause. Compare like calendar months or like fiscal-year-to-date windows; do not compare a full period with a partial one. If the prior value is zero, report the absolute difference and mark percentage change undefined. |
| **Expected-cell completeness** | `100 × observed valid cells / expected applicable cells`, for a declared geography × scheme × commodity × period set. | Percent (%) | Measures reporting completeness only after the expected set and applicability rules are defined. A blank, suppressed, unavailable or not-applicable cell is not zero. Publish the missing-cell count and reason categories alongside the percentage. |
| **State-to-national reconciliation difference** | `sum(state_metric) − reported_India_metric`; optionally divide the absolute difference by the reported India metric and multiply by 100 when that denominator is nonzero. | MT and, optionally, percent | Flags disagreement between reported aggregate and component totals. Requires identical coverage, period, unit and definitions. It is a data-quality check, not evidence of wrongdoing; no tolerance is set until source conventions are verified. |
| **Unusual-change review flag** | For comparable observations, compute robust score `0.6745 × (x_t − median(B)) / MAD(B)`, where `B` is a predeclared baseline of the same geography, scheme, commodity, measure and seasonal period, and `MAD(B) = median(|x − median(B)|)`. | Robust-score units (dimensionless) | Prioritizes records for review, not conclusions. Set baseline length and flag threshold before analysis. If the baseline is insufficient or MAD is zero, mark the score unavailable and review the absolute change and source data instead. A flag never establishes fraud, diversion or food leakage; we do not claim any of them. |

For all formulas, `x` is a verified quantity and `t` is an explicit reporting
period, not a retrieval date. A missing input makes the derived metric
unavailable; do not substitute zero or impute silently.

## Period, publication-update and missing-data rules

1. **Align before comparing.** Establish whether a source reports calendar
   month, fiscal year, year-to-date, allocation order validity, or another
   period. Compare only matching coverage. For year-to-date comparisons, compare
   identical start and end months. Do not infer the meaning of “up to” from a
   table title alone. A source-reported historical summary may be displayed
   verbatim for review, but it is not a comparable series until its period
   labels, coverage and later updates are verified.
2. **Preserve publication updates.** Retain publication/edition date, retrieval date and
   provisional/final or updated status when available. Keep as-published
   versions distinct; select one explicit version for each analysis and
   recompute affected metrics after an update. Never add duplicate original
   and updated records together.
3. **Distinguish zero from missing.** A reported numeric zero is a value.
   Blank, suppressed, unavailable, not reported and not applicable are
   separate states. Do not turn any of them into zero. Publish coverage and
   missingness with results.
4. **Guard denominators.** A zero denominator yields not applicable/undefined,
   never infinity or an invented zero rate. Keep absolute differences when a
   percentage is undefined.
5. **Normalize only verified units and categories.** Preserve source
   quantities and units; convert only with a documented, dimensionally valid
   conversion. Do not merge rice, fortified rice, coarse grains or other
   categories unless the source definitions establish equivalence.
6. **Keep levels and populations distinct.** Do not aggregate State/UT, district,
   FPS, transaction, ration-card and person-level measures as if they were
   interchangeable. For regional comparisons, state denominator, geography
   boundary/version and beneficiary-count reference date.
7. **Interpret flags cautiously.** Unusual changes and reconciliation gaps
   prompt source and period checks. They do not establish cause or intent, and
   we do not claim fraud or food leakage.

## Decisions required before implementation

Verify official definitions for allocation, offtake and distribution; select
authoritative source fields and versions; determine compatible grain,
scheme and geographic categories; define period alignment and completeness
rules; and approve the baseline and review threshold for anomaly flags. Until
then, these are metric definitions for review, not computed measures.

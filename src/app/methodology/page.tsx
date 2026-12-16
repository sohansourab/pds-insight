import type { Metadata } from "next";
import { PageHeading } from "@/components/page-heading";
import { demoDataset } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";

export const metadata: Metadata = { title: "Methodology" };

export const dynamic = "force-dynamic";

export default function MethodologyPage() {
  let mode: ReturnType<typeof getDataMode> | null = null;
  try {
    mode = getDataMode();
  } catch {
    mode = null;
  }

  return (
    <>
      <PageHeading
        eyebrow="Definitions and method"
        title="Do not compare what the source does not define."
        description="Metrics are gated on verified definitions, compatible periods, and units. Every value keeps its source edition, window, unit, and validation status."
      />

      <section className="definition-grid">
        <article className="definition-card">
          <span className="definition-mark">01</span>
          <h2>Allocation</h2>
          <p>
            Foodgrains allocated from the Central Pool to State governments for
            further distribution, per the bulletin glossary. It is an
            administrative quantity, not proof of lifting or beneficiary receipt.
          </p>
          <span className="status-chip status-chip-verified">Glossary defined</span>
        </article>
        <article className="definition-card">
          <span className="definition-mark">02</span>
          <h2>Offtake / lifting</h2>
          <p>
            Foodgrains lifted by State governments from the Central Pool for
            further distribution, per the same glossary. It is not beneficiary
            distribution.
          </p>
          <span className="status-chip status-chip-verified">Glossary defined</span>
        </article>
        <article className="definition-card">
          <span className="definition-mark">03</span>
          <h2>Distribution</h2>
          <p>
            A separate source-labelled quantity whose operational meaning is
            unresolved. It does not reconcile across editions, so no distribution
            series or derived distribution metric is presented.
          </p>
          <span className="status-chip status-chip-warning">Measure-level flag</span>
        </article>
      </section>

      <section className="panel methodology-panel">
        <p className="eyebrow">Severity rule</p>
        <h2>Integer thousandths, inclusive thresholds</h2>
        <p>
          Differences are compared in integer thousandths of the source unit.
          A check is rounding when its absolute difference is at or below half of
          the compared component count:
        </p>
        <ul className="plain-list">
          <li>Aggregate printed total versus State/UT sum: 0.0185 thousand tons.</li>
          <li>Printed row total versus its component sum: 0.002 thousand tons.</li>
          <li>Cumulative difference versus monthly value: 0.0015 thousand tons.</li>
        </ul>
        <p>
          A difference above the threshold is material. A blank, suppressed, or
          unavailable cell is missing, never zero. Not-comparable inputs are
          informational. No comparison changes a stored source value.
        </p>
      </section>

      <section className="panel methodology-panel">
        <p className="eyebrow">Status rule</p>
        <h2>What makes an observation provisional</h2>
        <ul className="plain-list">
          <li>A material within-edition difference makes the observation provisional.</li>
          <li>A missing cell makes the observation provisional.</li>
          <li>A rounding difference does not change the observation status.</li>
          <li>
            Cross-edition checks are status-neutral at every severity. They are
            stored as category “cross_edition”, shown on Data quality, and marked
            in Compare editions with a badge.
          </li>
        </ul>
        <p>
          For a material cross-edition case the only statement made is:
          cumulative(N) minus cumulative(N-1) does not equal monthly(N).
        </p>
      </section>

      <section className="panel methodology-panel">
        <p className="eyebrow">Metric policy</p>
        <h2>What is deliberately not computed</h2>
        <ul className="plain-list">
          <li>No distribution series is presented; the measure fails cross-edition reconciliation.</li>
          <li>No cross-edition series is merged into a single time axis; editions stay as published.</li>
          <li>No values are normalized from thousand tons to another unit.</li>
          <li>Missing, unavailable, and zero are distinct; no silent imputation.</li>
          <li>A flagged difference prompts source review and never establishes intent or outcome.</li>
        </ul>
        <p>
          The only derived display is the offtake-to-allocation ratio for a single
          edition and monthly window. It is 100 × reported offtake ÷ reported
          allocation for the same geography, category, unit, and period. It does
          not measure utilization or entitlement fulfillment; a zero allocation
          returns not applicable.
        </p>
      </section>

      <section className="notice-card">
        <strong>Reuse status: permission requested</strong>
        <p>
          Source attribution is shown in the footer. Reuse permission has been
          requested from DFPD; exports remain disabled until applicable terms are
          confirmed by an authorized human.
        </p>
      </section>

      <p className="source-line">
        Source basis: {demoDataset.source.title}, glossary printed page 2 / PDF
        page 5; State/UT tables printed pages 15–16 / PDF pages 18–19 across the
        May–September 2026 editions. Current mode: {mode ?? "configuration error"}.
      </p>
    </>
  );
}

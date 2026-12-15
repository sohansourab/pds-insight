import type { Metadata } from "next";
import { PageHeading } from "@/components/page-heading";
import { demoDataset } from "@/lib/demo-data";

export const metadata: Metadata = { title: "Methodology" };

export const dynamic = "force-dynamic";

export default function MethodologyPage() {
  return (
    <>
      <PageHeading
        eyebrow="Definitions and method"
        title="Do not compare what the source does not define."
        description="Metrics are gated on verified definitions, compatible periods, and units."
      />

      <section className="definition-grid">
        <article className="definition-card">
          <span className="definition-mark">01</span>
          <h2>Allocation</h2>
          <p>
            The May 2026 bulletin glossary defines allocation as foodgrains
            allocated from the Central Pool to State governments for further
            distribution.
          </p>
          <span className="status-chip status-chip-verified">Glossary defined</span>
        </article>
        <article className="definition-card">
          <span className="definition-mark">02</span>
          <h2>Offtake / lifting</h2>
          <p>
            The same glossary defines offtake as foodgrains lifted by State
            governments from the Central Pool for further distribution.
          </p>
          <span className="status-chip status-chip-verified">Glossary defined</span>
        </article>
        <article className="definition-card">
          <span className="definition-mark">03</span>
          <h2>Distribution</h2>
          <p>
            The State/UT table reports a separate source-labelled quantity,
            but its operational meaning is unresolved. No downstream event is
            inferred.
          </p>
          <span className="status-chip status-chip-warning">Do not derive ratios</span>
        </article>
      </section>

      <section className="panel methodology-panel">
        <p className="eyebrow">Metric policy</p>
        <h2>Calculations currently withheld</h2>
        <ul className="plain-list">
          <li>No allocation/offtake ratio while the table&apos;s reporting period is disputed.</li>
          <li>No distribution ratio until the measure&apos;s definition is confirmed.</li>
          <li>No historical trend until multiple comparable editions are verified.</li>
          <li>A local chart of the bulletin&apos;s earlier-year summary is source-reported only, not a comparable trend.</li>
          <li>No values are normalized from thousand tons to another unit in this demo.</li>
          <li>Missing, unavailable, and zero are distinct; no silent imputation.</li>
          <li>An anomaly flag can prompt review, never prove fraud or food leakage.</li>
        </ul>
        <p className="source-line">
          Source basis: {demoDataset.source.title}, glossary printed page 2 /
          PDF page 5; State/UT table printed page 15 / PDF page 18.
        </p>
      </section>

      <section className="notice-card">
        <strong>Reuse status: unverified</strong>
        <p>
          This demo contains a small, attributed source excerpt for review.
          Bulk download and redistribution remain disabled pending confirmation
          of applicable terms.
        </p>
      </section>
    </>
  );
}

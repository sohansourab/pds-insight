import Link from "next/link";
import { describeDataError } from "@/lib/data-errors";

export function DataErrorState({ error }: { error: unknown }) {
  const description = describeDataError(error);

  return (
    <section
      className="status-panel data-error-state"
      role="alert"
      data-error-kind={description.kind}
    >
      <div>
        <p className="eyebrow">Data unavailable</p>
        <h2>{description.title}</h2>
        <p>
          {description.message} {description.hint}
        </p>
      </div>
      <Link className="button button-dark" href="/data-quality">
        Review data limitations
      </Link>
    </section>
  );
}

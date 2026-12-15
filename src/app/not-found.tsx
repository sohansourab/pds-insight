import Link from "next/link";
import { PageHeading } from "@/components/page-heading";

export default function NotFound() {
  return (
    <>
      <PageHeading
        eyebrow="Error 404"
        title="Page not found."
        description="The requested address does not match a reviewed view in PDS Insight."
      />
      <section className="status-panel" role="status">
        <div>
          <p className="eyebrow">Not found</p>
          <h2>This page is not available</h2>
          <p>
            Check the address or return to the overview to use the reviewed
            data views.
          </p>
        </div>
        <Link className="button button-dark" href="/">
          Return to overview
        </Link>
      </section>
    </>
  );
}

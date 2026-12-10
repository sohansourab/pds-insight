import { NextResponse } from "next/server";
import { getValidatedObservationsForExport } from "@/lib/repository";
import { toCsv } from "@/lib/csv";

export async function GET() {
  if (
    process.env.PDS_ALLOW_EXPORT !== "true"
    || process.env.PDS_REUSE_PERMISSION_CONFIRMED !== "true"
  ) {
    return NextResponse.json(
      { error: "Exports are disabled until reuse permission is confirmed." },
      { status: 403 },
    );
  }

  if ((process.env.PDS_DATA_MODE ?? "demo") !== "postgres") {
    return NextResponse.json(
      { error: "Demo-only observations are not exportable." },
      { status: 403 },
    );
  }

  try {
    const exportable = await getValidatedObservationsForExport();
    const csv = toCsv(
      [
        "state",
        "scheme",
        "measure",
        "beneficiary_category",
        "original_quantity",
        "original_unit",
        "reporting_period_label",
        "reporting_period_status",
        "measure_definition_status",
        "source_edition",
        "revision_status",
        "validation_status",
        "source_url",
        "printed_page",
        "pdf_page",
      ],
      exportable.map((item) => [
        item.stateLabel,
        item.scheme,
        item.measure,
        item.beneficiaryCategory,
        item.originalQuantity,
        item.originalUnit,
        item.reportingPeriodLabel,
        item.reportingPeriodStatus,
        item.measureDefinitionStatus,
        item.sourceEdition,
        item.revisionStatus,
        item.validationStatus,
        item.sourceUrl,
        String(item.printedPage),
        String(item.pdfPage),
      ]),
    );

    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="pds-insight-observations.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("CSV export failed.", error);
    if (error instanceof RangeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    return NextResponse.json(
      { error: "Unable to export validated observations." },
      { status: 500 },
    );
  }
}

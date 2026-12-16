import { apiErrorFromUnknown, apiErrorResponse } from "@/lib/api-errors";
import { getDataMode } from "@/lib/data-mode";
import { getValidatedObservationsForExport } from "@/lib/repository";
import { toCsv } from "@/lib/csv";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;
  if (
    process.env.PDS_ALLOW_EXPORT !== "true"
    || process.env.PDS_REUSE_PERMISSION_CONFIRMED !== "true"
  ) {
    return apiErrorResponse(
      403,
      "EXPORT_DISABLED",
      "Exports are disabled until reuse permission is confirmed.",
    );
  }

  try {
    const mode = getDataMode();
    if (mode !== "postgres") {
      return apiErrorResponse(
        403,
        "EXPORT_NOT_ALLOWED",
        mode === "demo"
          ? "Demo-only observations are not exportable."
          : "Local-review observations are not exportable.",
      );
    }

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
    if (error instanceof RangeError) {
      return apiErrorResponse(413, "EXPORT_TOO_LARGE", error.message);
    }
    return apiErrorFromUnknown(
      error,
      "CSV export",
      "Unable to export validated observations.",
    );
  }
}

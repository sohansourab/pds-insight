import { NextResponse } from "next/server";
import { apiErrorFromUnknown, apiErrorResponse } from "@/lib/api-errors";
import { getDataMode } from "@/lib/data-mode";
import { observationFilterSchema } from "@/lib/types";
import { getObservations } from "@/lib/repository";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const parsed = observationFilterSchema.safeParse({
    state: search.get("state") ?? undefined,
    measure: search.get("measure") ?? undefined,
    category: search.get("category") ?? undefined,
    period: search.get("period") ?? undefined,
    sourceEdition: search.get("sourceEdition") ?? undefined,
    scheme: search.get("scheme") ?? undefined,
    limit: search.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return apiErrorResponse(
      400,
      "INVALID_FILTERS",
      "Invalid observation filters.",
      parsed.error.issues,
    );
  }

  try {
    const mode = getDataMode();
    if (mode === "local-review") {
      return apiErrorResponse(
        403,
        "MODE_FORBIDDEN",
        "Observation API reads are disabled in local-review mode.",
      );
    }
    const observations = await getObservations(parsed.data);
    return NextResponse.json({
      mode,
      count: observations.length,
      observations,
    });
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Observation query",
      "Unable to read the configured dataset.",
    );
  }
}

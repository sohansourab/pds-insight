import { NextResponse } from "next/server";
import { apiErrorFromUnknown, apiErrorResponse } from "@/lib/api-errors";
import { observationPageSchema } from "@/lib/api-schemas";
import { observationFilterSchema } from "@/lib/types";
import { getPostgresObservationPage } from "@/lib/postgres-api";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;
  const search = new URL(request.url).searchParams;
  const parsed = observationFilterSchema.safeParse({
    edition: search.get("edition") ?? undefined,
    windowType: search.get("window") ?? undefined,
    state: search.get("state") ?? undefined,
    measure: search.get("measure") ?? undefined,
    category: search.get("category") ?? undefined,
    scheme: search.get("scheme") ?? undefined,
    sort: search.get("sort") ?? undefined,
    order: search.get("order") ?? undefined,
    limit: search.get("limit") ?? undefined,
    offset: search.get("offset") ?? undefined,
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
    return NextResponse.json(
      observationPageSchema.parse(await getPostgresObservationPage(parsed.data)),
    );
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Observation query",
      "Unable to read the configured dataset.",
    );
  }
}

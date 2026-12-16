import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { summaryApiSchema } from "@/lib/api-schemas";
import { getPostgresApiSummary } from "@/lib/postgres-api";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;
  try {
    return NextResponse.json(summaryApiSchema.parse(await getPostgresApiSummary()));
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Dataset summary query",
      "Unable to read the configured dataset summary.",
    );
  }
}

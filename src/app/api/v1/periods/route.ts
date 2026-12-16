import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { periodsApiSchema } from "@/lib/api-schemas";
import { getPostgresApiPeriods } from "@/lib/postgres-api";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;
  try {
    return NextResponse.json(periodsApiSchema.parse(await getPostgresApiPeriods()));
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Reporting period query",
      "Unable to read reporting periods from the configured dataset.",
    );
  }
}

import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { qualityApiSchema } from "@/lib/api-schemas";
import { getPostgresApiQuality } from "@/lib/postgres-api";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;
  try {
    return NextResponse.json(qualityApiSchema.parse(await getPostgresApiQuality()));
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Data quality query",
      "Unable to read data quality information.",
    );
  }
}

import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { qualityApiSchema } from "@/lib/api-schemas";
import { getPostgresApiQuality } from "@/lib/postgres-api";

export async function GET() {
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

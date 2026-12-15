import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { periodsApiSchema } from "@/lib/api-schemas";
import { getPostgresApiPeriods } from "@/lib/postgres-api";

export async function GET() {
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

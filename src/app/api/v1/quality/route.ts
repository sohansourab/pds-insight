import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { getDataQualitySummary } from "@/lib/repository";

export async function GET() {
  try {
    return NextResponse.json(await getDataQualitySummary());
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Data quality query",
      "Unable to read data quality information.",
    );
  }
}

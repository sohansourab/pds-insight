import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { getAvailablePeriods } from "@/lib/repository";

export async function GET() {
  try {
    const periods = await getAvailablePeriods();
    return NextResponse.json({ count: periods.length, periods });
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Reporting period query",
      "Unable to read reporting periods from the configured dataset.",
    );
  }
}

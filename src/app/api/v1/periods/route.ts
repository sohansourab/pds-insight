import { NextResponse } from "next/server";
import { getAvailablePeriods } from "@/lib/repository";

export async function GET() {
  try {
    const periods = await getAvailablePeriods();
    return NextResponse.json({ count: periods.length, periods });
  } catch (error) {
    console.error("Reporting period query failed.", error);
    return NextResponse.json(
      { error: "Unable to read reporting periods from the configured dataset." },
      { status: 500 },
    );
  }
}

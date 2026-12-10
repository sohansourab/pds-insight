import { NextResponse } from "next/server";
import { getDataQualitySummary } from "@/lib/repository";

export async function GET() {
  try {
    return NextResponse.json(await getDataQualitySummary());
  } catch (error) {
    console.error("Data quality query failed.", error);
    return NextResponse.json(
      { error: "Unable to read data quality information." },
      { status: 500 },
    );
  }
}

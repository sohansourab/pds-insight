import { NextResponse } from "next/server";
import { getDatasetSummary } from "@/lib/repository";

export async function GET() {
  try {
    return NextResponse.json(await getDatasetSummary());
  } catch (error) {
    console.error("Dataset summary query failed.", error);
    return NextResponse.json(
      { error: "Unable to read the configured dataset summary." },
      { status: 500 },
    );
  }
}

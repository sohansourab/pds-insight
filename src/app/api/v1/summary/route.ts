import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { getDatasetSummary } from "@/lib/repository";

export async function GET() {
  try {
    return NextResponse.json(await getDatasetSummary());
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Dataset summary query",
      "Unable to read the configured dataset summary.",
    );
  }
}

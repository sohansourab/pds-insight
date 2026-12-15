import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { summaryApiSchema } from "@/lib/api-schemas";
import { getPostgresApiSummary } from "@/lib/postgres-api";

export async function GET() {
  try {
    return NextResponse.json(summaryApiSchema.parse(await getPostgresApiSummary()));
  } catch (error) {
    return apiErrorFromUnknown(
      error,
      "Dataset summary query",
      "Unable to read the configured dataset summary.",
    );
  }
}

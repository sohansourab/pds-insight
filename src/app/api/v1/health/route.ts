import { NextResponse } from "next/server";
import { apiErrorFromUnknown } from "@/lib/api-errors";
import { healthApiSchema } from "@/lib/api-schemas";
import { DataModeError, isDataSourceNotReadyError } from "@/lib/data-errors";
import { checkReadiness } from "@/lib/repository";
import { getPostgresApiSummary } from "@/lib/postgres-api";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;
  try {
    await checkReadiness();
    const summary = await getPostgresApiSummary();
    return NextResponse.json(healthApiSchema.parse({
      status: "ready",
      mode: "postgres",
      counts: {
        editions: summary.editionCount,
        observations: summary.observationCountsByStatus.total,
      },
    }));
  } catch (error) {
    if (error instanceof DataModeError) {
      return NextResponse.json(
        { status: "not-ready", error: error.message, code: "MODE_FORBIDDEN" },
        { status: 403 },
      );
    }
    if (isDataSourceNotReadyError(error)) {
      return NextResponse.json(
        { status: "not-ready", error: "The configured dataset is not ready.", code: "NOT_READY" },
        { status: 503 },
      );
    }
    const response = apiErrorFromUnknown(error, "Readiness check", "The configured dataset is not ready.");
    const body = await response.json() as { error: string; code: string };
    return NextResponse.json({ status: "not-ready", ...body }, { status: response.status });
  }
}

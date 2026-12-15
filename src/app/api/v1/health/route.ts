import { NextResponse } from "next/server";
import type { ApiErrorBody } from "@/lib/api-errors";
import { DataModeError } from "@/lib/data-errors";
import type { DataMode } from "@/lib/data-mode";
import { checkReadiness } from "@/lib/repository";

interface HealthReadyBody {
  status: "ready";
  mode: DataMode;
}

type HealthNotReadyBody = ApiErrorBody & { status: "not-ready" };

export async function GET() {
  try {
    const mode = await checkReadiness();
    return NextResponse.json<HealthReadyBody>({ status: "ready", mode });
  } catch (error) {
    console.error("Readiness check failed.", error);
    if (error instanceof DataModeError) {
      return NextResponse.json<HealthNotReadyBody>(
        {
          status: "not-ready",
          error: error.message,
          code: "MODE_FORBIDDEN",
        },
        { status: 403 },
      );
    }
    return NextResponse.json<HealthNotReadyBody>(
      {
        status: "not-ready",
        error: "The configured dataset is not ready.",
        code: "NOT_READY",
      },
      { status: 503 },
    );
  }
}

import { NextResponse } from "next/server";
import {
  DataModeError,
  isDataSourceNotReadyError,
} from "@/lib/data-errors";

export type ApiErrorCode =
  | "INVALID_FILTERS"
  | "MODE_FORBIDDEN"
  | "NOT_READY"
  | "EXPORT_DISABLED"
  | "EXPORT_NOT_ALLOWED"
  | "EXPORT_TOO_LARGE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
  issues?: unknown;
}

export function apiErrorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  issues?: unknown,
  headers?: HeadersInit,
) {
  const body: ApiErrorBody = issues === undefined
    ? { error: message, code }
    : { error: message, code, issues };
  return NextResponse.json<ApiErrorBody>(body, { status, headers });
}

export function apiErrorFromUnknown(
  error: unknown,
  context: string,
  fallbackMessage = "Unable to read the configured dataset.",
) {
  console.error(`${context} failed.`, error);
  if (error instanceof DataModeError) {
    return apiErrorResponse(403, "MODE_FORBIDDEN", error.message);
  }
  if (isDataSourceNotReadyError(error)) {
    return apiErrorResponse(
      503,
      "NOT_READY",
      "The configured dataset is not ready. Check the server's data configuration.",
    );
  }
  return apiErrorResponse(500, "INTERNAL_ERROR", fallbackMessage);
}

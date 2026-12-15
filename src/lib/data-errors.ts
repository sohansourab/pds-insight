export class DataModeError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DataModeError";
  }
}

export class DataSourceNotReadyError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DataSourceNotReadyError";
  }
}

const NOT_READY_PG_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ECONNRESET",
  "28P01",
  "28000",
  "3D000",
  "42P01",
  "57P03",
  "53300",
]);

export function isDataSourceNotReadyError(error: unknown): boolean {
  if (error instanceof DataSourceNotReadyError) return true;
  if (error instanceof DataModeError) return false;
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" && NOT_READY_PG_CODES.has(code);
  }
  return false;
}

export type DataErrorKind = "mode" | "not-ready" | "unexpected";

export interface DataErrorDescription {
  kind: DataErrorKind;
  title: string;
  message: string;
  hint: string;
}

export function describeDataError(error: unknown): DataErrorDescription {
  if (error instanceof DataModeError) {
    return {
      kind: "mode",
      title: "Data mode is not available",
      message: error.message,
      hint: "Set PDS_DATA_MODE to a supported mode for this environment and restart the server.",
    };
  }
  if (isDataSourceNotReadyError(error)) {
    return {
      kind: "not-ready",
      title: "The dataset is not ready",
      message: error instanceof DataSourceNotReadyError
        ? error.message
        : "The configured data source could not be reached.",
      hint: "Confirm the database connection, schema migration, and source data are available, then try again.",
    };
  }
  return {
    kind: "unexpected",
    title: "Unable to load this page",
    message: "An unexpected error occurred while reading the configured dataset.",
    hint: "Try again. If the problem continues, review the server logs and data configuration.",
  };
}

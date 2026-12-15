import { z } from "zod";
import { DataModeError } from "@/lib/data-errors";

const dataModeSchema = z.enum(["demo", "local-review", "postgres"]);

export type DataMode = z.infer<typeof dataModeSchema>;

export function getDataMode(): DataMode {
  const parsed = dataModeSchema.safeParse(process.env.PDS_DATA_MODE ?? "postgres");
  if (!parsed.success) {
    throw new DataModeError(
      "PDS_DATA_MODE must be one of: demo, local-review, postgres.",
      { cause: parsed.error },
    );
  }
  if (parsed.data === "local-review" && process.env.NODE_ENV === "production") {
    throw new DataModeError("PDS_DATA_MODE=local-review is unavailable in production.");
  }
  return parsed.data;
}

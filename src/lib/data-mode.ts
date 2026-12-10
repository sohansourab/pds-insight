import { z } from "zod";

const dataModeSchema = z.enum(["demo", "local-review", "postgres"]);

export type DataMode = z.infer<typeof dataModeSchema>;

export function getDataMode(): DataMode {
  const mode = dataModeSchema.parse(process.env.PDS_DATA_MODE ?? "demo");
  if (mode === "local-review" && process.env.NODE_ENV === "production") {
    throw new Error("PDS_DATA_MODE=local-review is unavailable in production.");
  }
  return mode;
}

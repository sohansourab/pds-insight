import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getDataMode } from "@/lib/data-mode";
import { observationFilterSchema } from "@/lib/types";
import { getObservations } from "@/lib/repository";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const parsed = observationFilterSchema.safeParse({
    state: search.get("state") ?? undefined,
    measure: search.get("measure") ?? undefined,
    category: search.get("category") ?? undefined,
    period: search.get("period") ?? undefined,
    sourceEdition: search.get("sourceEdition") ?? undefined,
    scheme: search.get("scheme") ?? undefined,
    limit: search.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid observation filters.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const mode = getDataMode();
    if (mode === "local-review") {
      return NextResponse.json(
        { error: "Observation API reads are disabled in local-review mode." },
        { status: 403 },
      );
    }
    const observations = await getObservations(parsed.data);
    return NextResponse.json({
      mode,
      count: observations.length,
      observations,
    });
  } catch (error) {
    const message = error instanceof ZodError
      ? "Configured data mode is invalid."
      : "Unable to read the configured dataset.";
    console.error("Observation query failed.", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

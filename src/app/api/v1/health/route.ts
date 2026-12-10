import { NextResponse } from "next/server";
import { checkReadiness } from "@/lib/repository";

export async function GET() {
  try {
    const mode = await checkReadiness();
    return NextResponse.json({ status: "ready", mode });
  } catch (error) {
    console.error("Readiness check failed.", error);
    return NextResponse.json(
      { status: "not-ready" },
      { status: 503 },
    );
  }
}

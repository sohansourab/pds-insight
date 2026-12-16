import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "@/lib/env";

describe("environment schema", () => {
  it("accepts a complete postgres configuration", () => {
    expect(parseEnv({
      DATABASE_URL: "postgresql://user:pass@example.test/db?sslmode=verify-full",
      PDS_DATA_MODE: "postgres",
      PDS_ALLOW_EXPORT: "true",
      PDS_REUSE_PERMISSION_CONFIRMED: "false",
    })).toEqual({
      DATABASE_URL: "postgresql://user:pass@example.test/db?sslmode=verify-full",
      DATABASE_URL_POOLED: undefined,
      PDS_DATA_MODE: "postgres",
      PDS_ALLOW_EXPORT: "true",
      PDS_REUSE_PERMISSION_CONFIRMED: "false",
    });
  });

  it("allows demo mode without database URLs", () => {
    expect(parseEnv({ PDS_DATA_MODE: "demo", DATABASE_URL: "" })).toMatchObject({
      PDS_DATA_MODE: "demo",
      DATABASE_URL: undefined,
    });
  });

  it("requires a database URL in postgres mode", () => {
    expect(() => parseEnv({ PDS_DATA_MODE: "postgres" })).toThrow(
      "DATABASE_URL or DATABASE_URL_POOLED is required when PDS_DATA_MODE=postgres.",
    );
  });

  it("rejects invalid flags and modes without echoing values", () => {
    let error: unknown;
    try {
      parseEnv({
        PDS_DATA_MODE: "staging-secret-value",
        PDS_ALLOW_EXPORT: "maybe-secret",
        PDS_REUSE_PERMISSION_CONFIRMED: "yes-secret",
        DATABASE_URL: "mysql://secret-token@example.test/db",
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    const message = (error as Error).message;
    expect(message).toContain("PDS_DATA_MODE must be one of: demo, local-review, postgres.");
    expect(message).toContain("PDS_ALLOW_EXPORT must be true or false.");
    expect(message).toContain("PDS_REUSE_PERMISSION_CONFIRMED must be true or false.");
    expect(message).not.toContain("secret");
  });
});

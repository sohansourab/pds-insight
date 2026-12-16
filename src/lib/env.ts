import { z } from "zod";

const postgresUrlSchema = z.string().regex(
  /^postgres(?:ql)?:\/\//,
  "Must be a PostgreSQL connection string beginning with postgres:// or postgresql://.",
);

const optionalPostgresUrlSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  postgresUrlSchema.optional(),
);

const envSchema = z.object({
  DATABASE_URL: optionalPostgresUrlSchema,
  DATABASE_URL_POOLED: optionalPostgresUrlSchema,
  PDS_DATA_MODE: z.enum(["demo", "local-review", "postgres"], {
    error: "PDS_DATA_MODE must be one of: demo, local-review, postgres.",
  }).default("postgres"),
  PDS_ALLOW_EXPORT: z.enum(["true", "false"], {
    error: "PDS_ALLOW_EXPORT must be true or false.",
  }).default("false"),
  PDS_REUSE_PERMISSION_CONFIRMED: z.enum(["true", "false"], {
    error: "PDS_REUSE_PERMISSION_CONFIRMED must be true or false.",
  }).default("false"),
}).superRefine((env, context) => {
  if (
    env.PDS_DATA_MODE === "postgres"
    && !env.DATABASE_URL
    && !env.DATABASE_URL_POOLED
  ) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message: "DATABASE_URL or DATABASE_URL_POOLED is required when PDS_DATA_MODE=postgres.",
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid environment configuration: ${issues.join("; ")}`);
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

export function parseEnv(
  source: Record<string, string | undefined> = process.env,
): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "environment";
      return `${path}: ${issue.message}`;
    });
    throw new EnvValidationError(issues);
  }
  return parsed.data;
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}

export function validateStartupEnv(): Env {
  cachedEnv = parseEnv(process.env);
  return cachedEnv;
}

export function resetEnvForTests() {
  cachedEnv = null;
}

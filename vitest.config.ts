import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts"],
      exclude: ["src/lib/**/*.test.ts"],
      reporter: ["text", "html"],
      reportsDirectory: "coverage",
      // Measured on the current suite: 53.51% statements, 50.16% branches,
      // 55.43% functions, 54.12% lines. Thresholds are set slightly below
      // those numbers so regressions fail without freezing incremental gains.
      thresholds: {
        statements: 52,
        branches: 49,
        functions: 54,
        lines: 53,
      },
    },
  },
});

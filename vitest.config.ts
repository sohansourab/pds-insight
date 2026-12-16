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
      // Measured on a clean checkout without generated data/: 54.22%
      // statements, 52.24% branches, 55.91% functions, 54.88% lines.
      // Thresholds are set slightly below those numbers so regressions fail
      // without freezing incremental gains.
      thresholds: {
        statements: 52,
        branches: 49,
        functions: 54,
        lines: 53,
      },
    },
  },
});

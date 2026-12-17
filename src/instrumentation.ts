export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateStartupEnv } = await import("./lib/env");
    try {
      validateStartupEnv();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await new Promise<void>((resolve) => {
        process.stderr.write(`${message}\n`, () => resolve());
      });
      process.exit(1);
    }
  }
}

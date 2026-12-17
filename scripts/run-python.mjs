#!/usr/bin/env node
/**
 * Run a Python script or module with the first working interpreter:
 * PYTHON (if set), python3, python, then `py -3`.
 */
import { spawnSync } from "node:child_process";
import { findPython } from "./python_command.mjs";

let resolved;
try {
  resolved = findPython();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const result = spawnSync(
  resolved.command,
  [...resolved.args, ...process.argv.slice(2)],
  { stdio: "inherit", env: process.env },
);

if (result.error) {
  console.error(`Failed to start ${resolved.source}: ${result.error.message}`);
  process.exit(1);
}
if (result.signal) {
  process.kill(process.pid, result.signal);
}
process.exit(result.status ?? 1);

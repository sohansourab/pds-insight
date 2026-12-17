/**
 * Resolve a Python 3 interpreter across platforms.
 *
 * Windows installs often provide only `python` or the `py` launcher, not the
 * `python3` command used on Linux and macOS. Set `PYTHON` to force a specific
 * command (for example `PYTHON=py -3`).
 */
import { spawnSync } from "node:child_process";

export const DEFAULT_CANDIDATES = [
  { command: "python3", args: [] },
  { command: "python", args: [] },
  { command: "py", args: ["-3"] },
];

export function pythonCandidates(env = process.env) {
  const configured = (env.PYTHON ?? "").trim();
  if (configured) {
    const parts = configured.split(/\s+/).filter(Boolean);
    return [{ command: parts[0], args: parts.slice(1), source: "PYTHON" }];
  }
  return DEFAULT_CANDIDATES.map((candidate) => ({
    ...candidate,
    source: [candidate.command, ...candidate.args].join(" "),
  }));
}

function probeVersion(command, args) {
  const result = spawnSync(command, [...args, "--version"], {
    encoding: "utf8",
    timeout: 15_000,
  });
  if (result.error) {
    return { ok: false, reason: result.error.code ?? result.error.message };
  }
  if (result.status !== 0) {
    return { ok: false, reason: `exit status ${result.status ?? "unknown"}` };
  }
  const version = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  return { ok: true, version };
}

/**
 * Return the first candidate that reports a Python version.
 * Throws an Error listing every attempted command when none works.
 */
export function findPython({ env = process.env, probe = probeVersion } = {}) {
  const attempted = [];
  for (const candidate of pythonCandidates(env)) {
    const result = probe(candidate.command, candidate.args);
    if (result.ok) {
      return {
        command: candidate.command,
        args: candidate.args,
        source: candidate.source,
        version: result.version,
        attempted,
      };
    }
    attempted.push(`${candidate.source} (${result.reason})`);
  }
  const hint = attempted.some((entry) => entry.startsWith("PYTHON"))
    ? "Fix the PYTHON environment variable."
    : "Install Python 3.12+ or set PYTHON to the interpreter command.";
  throw new Error(
    `No working Python 3 interpreter found. Tried: ${attempted.join(", ")}. ${hint}`,
  );
}

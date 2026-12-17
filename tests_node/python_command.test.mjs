import test from "node:test";
import assert from "node:assert/strict";
import { findPython, pythonCandidates } from "../scripts/python_command.mjs";

test("candidates default to python3, python, then py -3", () => {
  assert.deepEqual(
    pythonCandidates({}).map((candidate) => candidate.source),
    ["python3", "python", "py -3"],
  );
});

test("PYTHON overrides candidate order and keeps arguments", () => {
  const candidates = pythonCandidates({ PYTHON: "  py -3 " });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].command, "py");
  assert.deepEqual(candidates[0].args, ["-3"]);
});

test("findPython skips interpreters that fail the version probe", () => {
  const calls = [];
  const probe = (command, args) => {
    calls.push([command, ...args]);
    return command === "python"
      ? { ok: true, version: "Python 3.14.0" }
      : { ok: false, reason: "ENOENT" };
  };
  const resolved = findPython({ env: {}, probe });
  assert.equal(resolved.command, "python");
  assert.deepEqual(resolved.args, []);
  assert.equal(resolved.version, "Python 3.14.0");
  assert.deepEqual(calls, [["python3"], ["python"]]);
  assert.deepEqual(resolved.attempted, ["python3 (ENOENT)"]);
});

test("findPython reports every attempted command when none works", () => {
  const probe = () => ({ ok: false, reason: "ENOENT" });
  assert.throws(
    () => findPython({ env: {}, probe }),
    /python3 \(ENOENT\), python \(ENOENT\), py -3 \(ENOENT\)/,
  );
});

test("findPython reports a bad PYTHON setting", () => {
  const probe = () => ({ ok: false, reason: "ENOENT" });
  assert.throws(
    () => findPython({ env: { PYTHON: "/missing/python" }, probe }),
    /Fix the PYTHON environment variable/,
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  checkApiHeaders,
  checkPageHeaders,
  EXPECTED_API_CSP,
  EXPECTED_HSTS,
  extractNonce,
  findDemoMarkers,
  NEUTRAL_NOTICE,
  runSmokeCheck,
  validateApiPayload,
} from "../scripts/smoke_check.mjs";

const BASE = "https://pds.example.test";

function commonHeaders() {
  return {
    "strict-transport-security": EXPECTED_HSTS,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
  };
}

function pageHeaders(nonce) {
  return new Headers({
    ...commonHeaders(),
    "content-type": "text/html; charset=utf-8",
    "content-security-policy":
      `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
  });
}

function apiHeaders() {
  return new Headers({
    ...commonHeaders(),
    "content-type": "application/json",
    "content-security-policy": EXPECTED_API_CSP,
  });
}

function htmlPage() {
  return `<!doctype html><html><body><span>DATABASE MODE</span><footer>${NEUTRAL_NOTICE}</footer></body></html>`;
}

function createFakeFetch(overrides = {}) {
  let counter = 0;
  return async (url) => {
    const parsed = new URL(url);
    const key = `${parsed.pathname}${parsed.search}`;
    if (overrides[key]) {
      return overrides[key](() => `nonce-${(counter += 1)}`);
    }
    const nonce = `nonce-${(counter += 1)}`;
    if (parsed.pathname.startsWith("/api/")) {
      if (parsed.pathname === "/api/v1/health") {
        return new Response(JSON.stringify({
          status: "ready",
          mode: "postgres",
          counts: { editions: 5, observations: 3960 },
        }), { status: 200, headers: apiHeaders() });
      }
      if (parsed.pathname === "/api/v1/summary") {
        return new Response(JSON.stringify({
          mode: "postgres",
          editionCount: 5,
          states: 36,
          observationCountsByStatus: {
            validated: 3958,
            provisional: 2,
            quarantined: 0,
            pending: 0,
            total: 3960,
          },
        }), { status: 200, headers: apiHeaders() });
      }
      if (parsed.pathname === "/api/v1/periods") {
        return new Response(JSON.stringify({
          mode: "postgres",
          count: 5,
          periods: Array.from({ length: 5 }, (_, index) => ({
            edition: `Edition ${index}`,
            windows: [{ type: "month" }, { type: "cumulative" }],
          })),
        }), { status: 200, headers: apiHeaders() });
      }
      if (parsed.pathname === "/api/v1/quality") {
        return new Response(JSON.stringify({
          mode: "postgres",
          distributionFlag: { active: true },
          editions: ["a", "b", "c", "d", "e"],
        }), { status: 200, headers: apiHeaders() });
      }
      if (parsed.pathname === "/api/v1/observations") {
        if (parsed.searchParams.get("limit") === "500") {
          return new Response(JSON.stringify({ code: "INVALID_FILTERS" }), {
            status: 400,
            headers: apiHeaders(),
          });
        }
        return new Response(JSON.stringify({
          mode: "postgres",
          limit: 5,
          count: 5,
          total: 3960,
          observations: Array.from({ length: 5 }, () => ({})),
        }), { status: 200, headers: apiHeaders() });
      }
      if (parsed.pathname === "/api/v1/export") {
        return new Response(JSON.stringify({ code: "EXPORT_DISABLED" }), {
          status: 403,
          headers: apiHeaders(),
        });
      }
      return new Response("{}", { status: 404, headers: apiHeaders() });
    }
    if (parsed.pathname === "/trends") {
      return new Response("<html>Not found</html>", {
        status: 404,
        headers: pageHeaders(nonce),
      });
    }
    return new Response(htmlPage(), { status: 200, headers: pageHeaders(nonce) });
  };
}

test("findDemoMarkers reports demo-only UI and API markers", () => {
  assert.deepEqual(
    findDemoMarkers("DEMO EXTRACT demo-only demonstration excerpt"),
    ["DEMO EXTRACT", "demo-only", "demonstration excerpt"],
  );
  assert.ok(findDemoMarkers('{"mode":"demo"}').includes("mode demo/local-review"));
  assert.ok(findDemoMarkers('{"mode": "local-review"}').includes("mode demo/local-review"));
  assert.deepEqual(findDemoMarkers('{"mode":"postgres"} DATABASE MODE'), []);
});

test("header checks require nonce CSP, HSTS, and the static API CSP", () => {
  const page = pageHeaders("nonce-123");
  assert.deepEqual(checkPageHeaders(page), []);
  assert.equal(extractNonce(page.get("content-security-policy")), "nonce-123");
  assert.ok(checkPageHeaders(new Headers({ ...commonHeaders(), "content-type": "text/html" })).some(
    (failure) => failure.includes("nonce"),
  ));
  const missingHsts = new Headers(page);
  missingHsts.delete("strict-transport-security");
  assert.ok(checkPageHeaders(missingHsts).some((failure) => failure.includes("strict-transport-security")));
  assert.deepEqual(checkApiHeaders(apiHeaders()), []);
  const badApi = new Headers(apiHeaders());
  badApi.set("content-security-policy", "default-src 'self'");
  assert.ok(checkApiHeaders(badApi).some((failure) => failure.startsWith("API CSP")));
});

test("API payload checks catch wrong counts and non-database modes", () => {
  assert.deepEqual(validateApiPayload("/api/v1/health", {
    status: "ready",
    mode: "postgres",
    counts: { editions: 5, observations: 3960 },
  }), []);
  assert.ok(validateApiPayload("/api/v1/health", {
    status: "ready",
    mode: "demo",
    counts: { editions: 0, observations: 0 },
  }).length >= 3);
  assert.ok(validateApiPayload("/api/v1/export", { code: "OK" }).length === 1);
});

test("runSmokeCheck passes against a complete database-mode target", async () => {
  const logs = [];
  const result = await runSmokeCheck(BASE, {
    fetchImpl: createFakeFetch(),
    log: (line) => logs.push(line),
  });
  assert.deepEqual(result, { passed: 14, failed: 0 });
  assert.equal(logs.filter((line) => line.startsWith("PASS")).length, 14);
});

test("runSmokeCheck reports demo markers, repeated nonces, and wrong API data", async () => {
  const logs = [];
  const fixedNonce = () => "same-nonce";
  const result = await runSmokeCheck(BASE, {
    fetchImpl: createFakeFetch({
      "/api/v1/health": () => new Response(JSON.stringify({
        status: "ready",
        mode: "demo",
        counts: { editions: 0, observations: 0 },
      }), { status: 200, headers: apiHeaders() }),
      "/": () => new Response(
        `<html>DEMO EXTRACT ${NEUTRAL_NOTICE}</html>`,
        { status: 200, headers: pageHeaders(fixedNonce()) },
      ),
      "/explorer": () => new Response(
        htmlPage(),
        { status: 200, headers: pageHeaders(fixedNonce()) },
      ),
    }),
    log: (line) => logs.push(line),
  });
  assert.ok(result.failed >= 2);
  const joined = logs.join("\n");
  assert.match(joined, /FAIL {2}GET \/:.*demo markers found: DEMO EXTRACT/);
  assert.match(joined, /FAIL {2}GET \/api\/v1\/health:.*health mode=demo/);
  assert.match(joined, /FAIL {2}CSP nonce changes between page requests/);
});

test("runSmokeCheck reports network failures without throwing", async () => {
  const logs = [];
  const result = await runSmokeCheck(BASE, {
    fetchImpl: async () => {
      throw new Error("connect ECONNREFUSED");
    },
    log: (line) => logs.push(line),
  });
  assert.equal(result.passed, 0);
  assert.equal(result.failed, 14);
  assert.match(logs[0], /request failed: connect ECONNREFUSED/);
});

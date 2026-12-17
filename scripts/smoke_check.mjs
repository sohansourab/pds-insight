#!/usr/bin/env node
// Smoke-check a deployed or local production PDS Insight server.
// Usage: node scripts/smoke_check.mjs <base-url>

import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_EDITIONS = 5;
export const EXPECTED_OBSERVATIONS = 3960;
export const EXPECTED_STATES = 36;
export const EXPECTED_VALIDATED = 3958;
export const EXPECTED_PROVISIONAL = 2;
export const EXPECTED_HSTS = "max-age=63072000; includeSubDomains; preload";
export const EXPECTED_API_CSP =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
export const NEUTRAL_NOTICE =
  "Reuse permission from DFPD has not been confirmed; export is disabled.";

export const DEMO_MARKERS = [
  "DEMO EXTRACT",
  "LOCAL REVIEW ONLY",
  "demo-only",
  "demonstration excerpt",
];

const DEMO_MODE_PATTERN = /"mode"\s*:\s*"(?:demo|local-review)"/;

const ROUTES = [
  { name: "GET /", path: "/", kind: "page", expectedStatus: 200 },
  { name: "GET /explorer", path: "/explorer", kind: "page", expectedStatus: 200 },
  { name: "GET /compare", path: "/compare", kind: "page", expectedStatus: 200 },
  { name: "GET /data-quality", path: "/data-quality", kind: "page", expectedStatus: 200 },
  { name: "GET /methodology", path: "/methodology", kind: "page", expectedStatus: 200 },
  { name: "GET /trends (removed)", path: "/trends", kind: "page", expectedStatus: 404 },
  {
    name: "GET /api/v1/health",
    path: "/api/v1/health",
    kind: "api",
    expectedStatus: 200,
  },
  {
    name: "GET /api/v1/summary",
    path: "/api/v1/summary",
    kind: "api",
    expectedStatus: 200,
  },
  {
    name: "GET /api/v1/periods",
    path: "/api/v1/periods",
    kind: "api",
    expectedStatus: 200,
  },
  {
    name: "GET /api/v1/quality",
    path: "/api/v1/quality",
    kind: "api",
    expectedStatus: 200,
  },
  {
    name: "GET /api/v1/observations?limit=5",
    path: "/api/v1/observations?limit=5",
    kind: "api",
    expectedStatus: 200,
  },
  {
    name: "GET /api/v1/observations?limit=500 (invalid)",
    path: "/api/v1/observations?limit=500",
    kind: "api",
    expectedStatus: 400,
  },
  {
    name: "GET /api/v1/export (disabled)",
    path: "/api/v1/export",
    kind: "api",
    expectedStatus: 403,
  },
];

export function findDemoMarkers(text) {
  const found = DEMO_MARKERS.filter((marker) => text.includes(marker));
  if (DEMO_MODE_PATTERN.test(text)) found.push("mode demo/local-review");
  return found;
}

export function extractNonce(contentSecurityPolicy) {
  const match = /'nonce-([^']+)'/.exec(contentSecurityPolicy ?? "");
  return match ? match[1] : null;
}

export function checkCommonHeaders(headers) {
  const failures = [];
  const hsts = headers.get("strict-transport-security");
  if (hsts !== EXPECTED_HSTS) {
    failures.push(`strict-transport-security=${hsts ?? "(missing)"}`);
  }
  if (headers.get("x-content-type-options") !== "nosniff") {
    failures.push("x-content-type-options != nosniff");
  }
  if (headers.get("x-frame-options") !== "DENY") {
    failures.push("x-frame-options != DENY");
  }
  if (headers.get("referrer-policy") !== "strict-origin-when-cross-origin") {
    failures.push("referrer-policy mismatch");
  }
  if (headers.get("x-powered-by") !== null) {
    failures.push("x-powered-by header present");
  }
  return failures;
}

export function checkPageHeaders(headers) {
  const failures = checkCommonHeaders(headers);
  const csp = headers.get("content-security-policy") ?? "";
  if (!csp.includes("default-src 'self'")) failures.push("CSP missing default-src 'self'");
  if (!/'nonce-[^']+'/.test(csp)) failures.push("CSP missing per-request nonce");
  if (!csp.includes("'strict-dynamic'")) failures.push("CSP missing 'strict-dynamic'");
  const contentType = headers.get("content-type") ?? "";
  if (!contentType.startsWith("text/html")) {
    failures.push(`content-type=${contentType || "(missing)"}`);
  }
  return failures;
}

export function checkApiHeaders(headers) {
  const failures = checkCommonHeaders(headers);
  const csp = headers.get("content-security-policy");
  if (csp !== EXPECTED_API_CSP) failures.push(`API CSP=${csp ?? "(missing)"}`);
  const contentType = headers.get("content-type") ?? "";
  if (!contentType.startsWith("application/json")) {
    failures.push(`content-type=${contentType || "(missing)"}`);
  }
  return failures;
}

export function validateApiPayload(routePath, payload) {
  const failures = [];
  const check = (condition, message) => {
    if (!condition) failures.push(message);
  };

  if (routePath === "/api/v1/health") {
    check(payload?.status === "ready", `health status=${payload?.status}`);
    check(payload?.mode === "postgres", `health mode=${payload?.mode}`);
    check(
      payload?.counts?.editions === EXPECTED_EDITIONS,
      `health editions=${payload?.counts?.editions}`,
    );
    check(
      payload?.counts?.observations === EXPECTED_OBSERVATIONS,
      `health observations=${payload?.counts?.observations}`,
    );
  } else if (routePath === "/api/v1/summary") {
    check(payload?.mode === "postgres", `summary mode=${payload?.mode}`);
    check(payload?.editionCount === EXPECTED_EDITIONS, `summary editionCount=${payload?.editionCount}`);
    check(payload?.states === EXPECTED_STATES, `summary states=${payload?.states}`);
    check(
      payload?.observationCountsByStatus?.total === EXPECTED_OBSERVATIONS,
      `summary total=${payload?.observationCountsByStatus?.total}`,
    );
    check(
      payload?.observationCountsByStatus?.validated === EXPECTED_VALIDATED,
      `summary validated=${payload?.observationCountsByStatus?.validated}`,
    );
    check(
      payload?.observationCountsByStatus?.provisional === EXPECTED_PROVISIONAL,
      `summary provisional=${payload?.observationCountsByStatus?.provisional}`,
    );
    check(payload?.observationCountsByStatus?.quarantined === 0, "summary quarantined != 0");
  } else if (routePath === "/api/v1/periods") {
    check(payload?.mode === "postgres", `periods mode=${payload?.mode}`);
    check(payload?.count === EXPECTED_EDITIONS, `periods count=${payload?.count}`);
    check(Array.isArray(payload?.periods) && payload.periods.length === EXPECTED_EDITIONS, "periods length");
    for (const period of payload?.periods ?? []) {
      const windows = (period.windows ?? []).map((window) => window.type).sort();
      if (windows.join(",") !== "cumulative,month") {
        failures.push(`period ${period.edition}: windows=${windows.join(",")}`);
      }
    }
  } else if (routePath === "/api/v1/quality") {
    check(payload?.mode === "postgres", `quality mode=${payload?.mode}`);
    check(payload?.distributionFlag?.active === true, "quality distribution flag inactive");
    check(
      Array.isArray(payload?.editions) && payload.editions.length === EXPECTED_EDITIONS,
      "quality editions length",
    );
  } else if (routePath === "/api/v1/observations?limit=5") {
    check(payload?.mode === "postgres", `observations mode=${payload?.mode}`);
    check(payload?.limit === 5, `observations limit=${payload?.limit}`);
    check(payload?.count === 5, `observations count=${payload?.count}`);
    check(payload?.total === EXPECTED_OBSERVATIONS, `observations total=${payload?.total}`);
    check(payload?.observations?.length === 5, "observations length");
  } else if (routePath === "/api/v1/observations?limit=500") {
    check(payload?.code === "INVALID_FILTERS", `invalid filter code=${payload?.code}`);
  } else if (routePath === "/api/v1/export") {
    check(payload?.code === "EXPORT_DISABLED", `export code=${payload?.code}`);
  }

  return failures;
}

export async function runSmokeCheck(baseUrl, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? console.log;
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  let passed = 0;
  let failed = 0;
  let firstNonce = null;
  let observedNonces = 0;
  let nonceChanged = true;

  const record = (name, failures, detail = "") => {
    if (failures.length === 0) {
      passed += 1;
      log(`PASS  ${name}${detail ? ` (${detail})` : ""}`);
    } else {
      failed += 1;
      log(`FAIL  ${name}: ${failures.join("; ")}`);
    }
  };

  for (const route of ROUTES) {
    let response;
    let text;
    try {
      response = await fetchImpl(`${normalizedBase}${route.path}`, {
        headers: { accept: route.kind === "api" ? "application/json" : "text/html" },
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });
      text = await response.text();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      record(route.name, [`request failed: ${message}`]);
      continue;
    }

    const failures = [];
    if (response.status !== route.expectedStatus) {
      failures.push(`expected HTTP ${route.expectedStatus}, got ${response.status}`);
    }

    if (route.kind === "api") {
      failures.push(...checkApiHeaders(response.headers));
    } else {
      failures.push(...checkPageHeaders(response.headers));
      const csp = response.headers.get("content-security-policy") ?? "";
      const nonce = extractNonce(csp);
      if (nonce) {
        observedNonces += 1;
        if (firstNonce === null) {
          firstNonce = nonce;
        } else if (nonce === firstNonce) {
          nonceChanged = false;
        }
      }
    }

    const demoMarkers = findDemoMarkers(text);
    if (demoMarkers.length > 0) {
      failures.push(`demo markers found: ${demoMarkers.join(", ")}`);
    }

    if (route.kind === "page" && route.expectedStatus === 200) {
      if (!text.includes("DATABASE MODE")) failures.push("missing DATABASE MODE marker");
      if (!text.includes(NEUTRAL_NOTICE)) failures.push("missing neutral permission notice");
    }

    if (route.kind === "api") {
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        failures.push("response is not valid JSON");
      }
      if (payload !== undefined) {
        failures.push(...validateApiPayload(route.path, payload));
      }
    }

    record(route.name, failures, String(response.status));
  }

  const nonceFailures = [];
  if (observedNonces === 0) nonceFailures.push("no page nonces observed");
  if (!nonceChanged) nonceFailures.push("nonce repeated");
  record("CSP nonce changes between page requests", nonceFailures);
  return { passed, failed };
}

const isMain =
  process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const baseUrl = process.argv[2];
  if (!baseUrl) {
    console.error("Usage: node scripts/smoke_check.mjs <base-url>");
    process.exit(2);
  }
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    console.error(`Invalid base URL: ${baseUrl}`);
    process.exit(2);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    console.error(`Base URL must use http or https: ${baseUrl}`);
    process.exit(2);
  }
  runSmokeCheck(baseUrl)
    .then(({ passed, failed }) => {
      console.log(`Smoke check against ${baseUrl}: ${passed} passed, ${failed} failed.`);
      process.exitCode = failed > 0 ? 1 : 0;
    })
    .catch((error) => {
      console.error("Smoke check failed:", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}

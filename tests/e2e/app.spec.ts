import { expect, test } from "@playwright/test";

const CROSS_EDITION_TOOLTIP =
  "cumulative(N) minus cumulative(N-1) does not equal monthly(N)";

test("overview summarises five ingested editions and the distribution flag", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response?.headers()["strict-transport-security"]).toBe(
    "max-age=63072000; includeSubDomains; preload",
  );
  expect(response?.headers()["content-security-policy"]).toContain("'nonce-");
  await expect(page.getByText("DATABASE MODE", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", {
    name: "Public distribution, clearly reported.",
  })).toBeVisible();
  await expect(page.getByRole("heading", {
    name: /5 editions ingested · distribution does not reconcile across editions/,
  })).toBeVisible();
  await expect(page.getByRole("row", { name: /May 2026/ })).toBeVisible();
  await expect(page.getByText(
    "Reuse permission requested from DFPD; export disabled.",
  )).toBeVisible();
});

test("the explorer searches, sorts, and shows all 36 rows plus the printed total", async ({ page }) => {
  await page.goto("/explorer");
  await expect(page.getByRole("heading", {
    name: "Inspect source values as printed.",
  })).toBeVisible();
  await expect(page.getByRole("row", { name: /Total \(as printed\)/ })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search State / UT" }).fill("Goa");
  await expect(page.getByRole("row", { name: /Goa/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Bihar/ })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Search State / UT" }).fill("");
  const firstDataRow = page.getByRole("row").nth(1);
  await page.getByRole("button", { name: "Sort State / UT descending" }).click();
  await expect(firstDataRow.getByRole("rowheader")).toContainText("West Bengal");
});

test("missing cells render as an em dash with the source tooltip", async ({ page }) => {
  await page.goto("/explorer");
  await page.getByRole("combobox", { name: "Measure" })
    .selectOption("distribution");
  const odisha = page.getByRole("row", { name: /Odisha/ });
  await expect(odisha.getByTitle("not reported in source")).toHaveCount(2);
  await expect(page.getByRole("row", { name: /Total \(as printed\)/ })).toBeVisible();
});

test("compare editions marks cross-edition cases and shows the ratio with its caveat", async ({ page }) => {
  await page.goto("/compare");
  await expect(page.getByRole("heading", { name: "Editions stay separate." })).toBeVisible();
  await expect(page.getByText(CROSS_EDITION_TOOLTIP).first()).toBeVisible();
  await expect(page.getByTitle(CROSS_EDITION_TOOLTIP)).toHaveCount(3);
  await expect(page.getByRole("heading", {
    name: /Offtake-to-allocation ratio · September 2026/,
  })).toBeVisible();
  await expect(page.getByText(/Descriptive only/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Total \(as printed\)/ })).toHaveCount(2);
});

test("data quality exposes the measure flag, material cases, and missing cells", async ({ page }) => {
  await page.goto("/data-quality");
  await expect(page.getByRole("heading", {
    name: "Distribution does not reconcile across editions",
  })).toBeVisible();
  await expect(page.getByText("Odisha").first()).toBeVisible();
  await expect(page.getByText(CROSS_EDITION_TOOLTIP).first()).toBeVisible();
  await expect(page.getByRole("heading", {
    name: "Pinned editions and checksums",
  })).toBeVisible();
});

test("methodology states the severity and status rules", async ({ page }) => {
  await page.goto("/methodology");
  await expect(page.getByRole("heading", {
    name: "Integer thousandths, inclusive thresholds",
  })).toBeVisible();
  await expect(page.getByText("0.0015 thousand tons.")).toBeVisible();
  await expect(page.getByText(/cumulative\(N\) minus cumulative\(N-1\) does not equal monthly\(N\)/))
    .toBeVisible();
});

test("CSP headers load every page without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  for (const path of ["/", "/explorer", "/compare", "/data-quality", "/methodology"]) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain("'nonce-");
    await page.waitForLoadState("networkidle");
  }
  expect(errors).toEqual([]);
});

test("APIs validate filters, return Neon data, and keep exports gated", async ({ request }) => {
  const invalidFilters = await request.get("/api/v1/observations?limit=500");
  expect(invalidFilters.status()).toBe(400);

  const invalidWindow = await request.get("/api/v1/observations?window=year");
  expect(invalidWindow.status()).toBe(400);

  const exportResponse = await request.get("/api/v1/export");
  expect(exportResponse.status()).toBe(403);

  const periodsResponse = await request.get("/api/v1/periods");
  expect(periodsResponse.ok()).toBeTruthy();
  const periods = await periodsResponse.json();
  expect(periods.count).toBe(5);
  expect(periods.periods[0].windows).toHaveLength(2);
  expect(periods.periods[0].sha256Prefix).toMatch(/^[0-9a-f]{12}$/);

  const filteredObservations = await request.get(
    "/api/v1/observations?edition=September%202026&window=month&category=TIDE_OVER&measure=offtake",
  );
  expect(filteredObservations.ok()).toBeTruthy();
  const filteredBody = await filteredObservations.json();
  expect(filteredBody.total).toBe(36);
  expect(filteredBody.observations.every(
    (item: {
      sourceEdition: string;
      windowType: string;
      measure: string;
      beneficiaryCategory: string;
    }) =>
      item.sourceEdition === "September 2026"
      && item.windowType === "month"
      && item.measure === "offtake"
      && item.beneficiaryCategory === "TIDE_OVER",
  )).toBe(true);

  const sortedObservations = await request.get(
    "/api/v1/observations?sort=quantity&order=desc&limit=5",
  );
  expect(sortedObservations.ok()).toBeTruthy();
  const sortedBody = await sortedObservations.json();
  const quantities = sortedBody.observations.map(
    (item: { originalQuantity: string }) => Number(item.originalQuantity),
  );
  expect(quantities).toEqual([...quantities].sort((left, right) => right - left));

  const qualityResponse = await request.get("/api/v1/quality");
  expect(qualityResponse.ok()).toBeTruthy();
  const quality = await qualityResponse.json();
  expect(quality.distributionFlag.active).toBe(true);
  expect(quality.distributionFlag.mismatches).toBeGreaterThan(0);

  const healthResponse = await request.get("/api/v1/health");
  expect(healthResponse.ok()).toBeTruthy();
  const health = await healthResponse.json();
  expect(health.counts.editions).toBe(5);
});

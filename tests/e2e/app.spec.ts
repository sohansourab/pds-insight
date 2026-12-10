import { expect, test } from "@playwright/test";

test("labels the excerpt as demo data and shows source rows", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  await expect(page.getByText("DEMO EXTRACT", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", {
    name: "Public distribution, clearly reported.",
  })).toBeVisible();
  await expect(page.getByRole("row", { name: /Andhra Pradesh/ })).toBeVisible();
  await expect(page.getByText("3 of 36 State/UT rows are included."))
    .toBeVisible();
});

test("the explorer search filters the source excerpt", async ({ page }) => {
  await page.goto("/explorer");
  await page.getByRole("searchbox", { name: "Search State / UT" }).fill("Goa");
  await expect(page.getByRole("row", { name: /Goa/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Bihar/ })).toHaveCount(0);
});

test("the explorer sorts State/UT names accessibly", async ({ page }) => {
  await page.goto("/explorer");
  const firstDataRow = page.getByRole("row").nth(1);
  await page.getByRole("button", { name: "Sort State / UT descending" }).click();
  await expect(firstDataRow.getByRole("rowheader")).toHaveText("Goa");
});

test("trends explain why a historical chart is unavailable", async ({ page }) => {
  await page.goto("/trends");
  await expect(page.getByRole("heading", {
    name: "No comparable historical series",
  })).toBeVisible();
});

test("data quality exposes source provenance and unresolved definitions", async ({ page }) => {
  await page.goto("/data-quality");
  await expect(page.getByRole("heading", {
    name: "May 2026 fiscal-year labels disagree",
  })).toBeVisible();
  await expect(page.getByText("SHA-256")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open DFPD PDF" })).toHaveAttribute(
    "href",
    /dfpd\.gov\.in/,
  );
});

test("API rejects invalid filters and exports remain gated", async ({ request }) => {
  const invalidFilters = await request.get("/api/v1/observations?limit=500");
  expect(invalidFilters.status()).toBe(400);

  const exportResponse = await request.get("/api/v1/export");
  expect(exportResponse.status()).toBe(403);

  const periodsResponse = await request.get("/api/v1/periods");
  expect(periodsResponse.ok()).toBeTruthy();
  const periods = await periodsResponse.json();
  expect(periods.periods[0].periodStatus).toBe("conflicting");
  expect(periods.periods[0].label).toContain("2026-27");

  const periodLabel =
    "Offtake and Distribution of foodgrains for 2026-27 as against the allocation for the month of May, 2026 under NFSA";
  const filteredObservations = await request.get(
    `/api/v1/observations?period=${encodeURIComponent(periodLabel)}&sourceEdition=May%202026&measure=allocation`,
  );
  expect(filteredObservations.ok()).toBeTruthy();
  const filteredBody = await filteredObservations.json();
  expect(filteredBody.observations.every(
    (item: { reportingPeriodLabel: string; sourceEdition: string }) =>
      item.reportingPeriodLabel === periodLabel && item.sourceEdition === "May 2026",
  )).toBe(true);

  const qualityResponse = await request.get("/api/v1/quality");
  expect(qualityResponse.ok()).toBeTruthy();
  const quality = await qualityResponse.json();
  expect(quality.validationCounts.demoOnly).toBeGreaterThan(0);

  const healthResponse = await request.get("/api/v1/health");
  expect(healthResponse.ok()).toBeTruthy();
});

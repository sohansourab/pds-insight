import type { QueryResultRow } from "pg";
import { apiObservationSchema } from "@/lib/api-schemas";
import { DataModeError, DataSourceNotReadyError } from "@/lib/data-errors";
import { getDataMode } from "@/lib/data-mode";
import {
  buildObservationFilterClauses,
  getPostgresPool,
  OBSERVATION_SELECT,
} from "@/lib/repository";
import type { ObservationFilter } from "@/lib/types";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function asCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

interface CountRow extends QueryResultRow {
  count: string;
}

interface ObservationDbRow extends QueryResultRow {
  id: string;
  state_label: string;
  normalized_state_key: string;
  state_code: string | null;
  scheme_code: string;
  beneficiary_category: string;
  measure: string;
  original_value_text: string | null;
  original_unit: string;
  normalized_value: string | null;
  normalized_unit: string | null;
  period_label_original: string;
  period_status: "conflicting" | "confirmed" | "unknown";
  measure_definition_status: "source-defined" | "unresolved";
  revision_status: "unknown" | "provisional" | "final" | "revised";
  edition_label: string;
  source_url: string;
  printed_page: number;
  pdf_page: number;
  source_row_number: string;
  window_type: "month" | "cumulative";
  material_issue_count: number;
  validation_status: "validated" | "provisional" | "quarantined";
}

function assertPostgresMode(localReviewMessage = "This read-only API requires PDS_DATA_MODE=postgres.") {
  const mode = getDataMode();
  if (mode === "local-review") {
    throw new DataModeError(localReviewMessage);
  }
  if (mode !== "postgres") {
    throw new DataModeError("This read-only API requires PDS_DATA_MODE=postgres.");
  }
}

function asIsoDate(value: Date | string | null): string | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new DataSourceNotReadyError("Database returned an invalid source timestamp.");
  }
  return date.toISOString();
}

function toApiObservation(row: ObservationDbRow) {
  return apiObservationSchema.parse({
    id: row.id,
    stateLabel: row.state_label,
    normalizedStateKey: row.normalized_state_key,
    stateCode: row.state_code,
    scheme: row.scheme_code,
    beneficiaryCategory: row.beneficiary_category,
    measure: row.measure,
    originalQuantity: row.original_value_text,
    originalUnit: row.original_unit,
    normalizedQuantity: row.normalized_value,
    normalizedUnit: row.normalized_unit,
    reportingPeriodLabel: row.period_label_original,
    windowType: row.window_type,
    reportingPeriodStatus: row.period_status,
    measureDefinitionStatus: row.measure_definition_status,
    revisionStatus: row.revision_status,
    sourceEdition: row.edition_label,
    sourceUrl: row.source_url,
    printedPage: row.printed_page,
    pdfPage: row.pdf_page,
    sourceRowNumber: row.source_row_number,
    validationStatus: row.validation_status,
    materialIssueCount: Number(row.material_issue_count),
  });
}

export async function getPostgresApiSummary() {
  assertPostgresMode();
  const pool = getPostgresPool();
  const [editions, states, statuses, last] = await Promise.all([
    pool.query<{ id: string; edition_label: string } & QueryResultRow>(`
      SELECT sv.id::text, sv.edition_label
      FROM source_versions sv
      WHERE EXISTS (SELECT 1 FROM observations o WHERE o.source_version_id = sv.id)
      ORDER BY sv.id
    `),
    pool.query<CountRow>(`
      SELECT count(*)::text AS count FROM geographies WHERE geographic_level='state_ut'
    `),
    pool.query<{ validation_status: string; count: string } & QueryResultRow>(`
      SELECT validation_status, count(*)::text AS count
      FROM observations
      GROUP BY validation_status
    `),
    pool.query<{ last_ingestion: Date | string | null } & QueryResultRow>(`
      SELECT max(completed_at) AS last_ingestion
      FROM ingestion_runs
      WHERE status IN ('succeeded','review_required')
    `),
  ]);

  const counts = { validated: 0, provisional: 0, quarantined: 0, pending: 0, total: 0 };
  for (const row of statuses.rows) {
    const count = Number(row.count);
    if (row.validation_status in counts) {
      counts[row.validation_status as keyof typeof counts] = count;
    }
  }
  counts.total = counts.validated + counts.provisional + counts.quarantined + counts.pending;
  return {
    mode: "postgres" as const,
    editionCount: editions.rowCount ?? editions.rows.length,
    editions: editions.rows.map((row) => row.edition_label),
    states: Number(states.rows[0]?.count ?? 0),
    observationCountsByStatus: counts,
    lastIngestion: asIsoDate(last.rows[0]?.last_ingestion ?? null),
  };
}

export async function getPostgresApiPeriods() {
  assertPostgresMode();
  const result = await getPostgresPool().query<{
    source_version_id: string;
    edition_label: string;
    sha256_prefix: string;
    source_url: string;
    retrieved_at: Date | string;
    window_type: "month" | "cumulative";
    printed_page: number;
    pdf_page: number;
    observation_count: string;
  } & QueryResultRow>(`
    SELECT
      sv.id::text AS source_version_id,
      sv.edition_label,
      left(sv.sha256, 12) AS sha256_prefix,
      sv.source_url,
      sv.retrieved_at,
      o.window_type,
      min(o.printed_page)::int AS printed_page,
      min(o.pdf_page)::int AS pdf_page,
      count(*)::text AS observation_count
    FROM source_versions sv
    JOIN observations o ON o.source_version_id = sv.id
    GROUP BY sv.id, sv.edition_label, sv.sha256, sv.source_url, sv.retrieved_at, o.window_type
    ORDER BY sv.id, CASE o.window_type WHEN 'month' THEN 0 ELSE 1 END
  `);
  const periods = new Map<string, {
    id: string;
    edition: string;
    sha256Prefix: string;
    sourceUrl: string;
    retrievedAt: string;
    windows: Array<{
      type: "month" | "cumulative";
      printedPage: number;
      pdfPage: number;
      observationCount: number;
    }>;
  }>();
  for (const row of result.rows) {
    const period = periods.get(row.source_version_id) ?? {
      id: row.source_version_id,
      edition: row.edition_label,
      sha256Prefix: row.sha256_prefix,
      sourceUrl: row.source_url,
      retrievedAt: asIsoDate(row.retrieved_at) ?? "",
      windows: [],
    };
    period.windows.push({
      type: row.window_type,
      printedPage: row.printed_page,
      pdfPage: row.pdf_page,
      observationCount: Number(row.observation_count),
    });
    periods.set(row.source_version_id, period);
  }
  const values = [...periods.values()].map((period) => ({
    edition: period.edition,
    sha256Prefix: period.sha256Prefix,
    sourceUrl: period.sourceUrl,
    retrievedAt: period.retrievedAt,
    windows: period.windows,
  }));
  return { mode: "postgres" as const, count: values.length, periods: values };
}

function issueReportCategoryKey(value: unknown): string {
  if (value === "TIDE_OVER") return "tideOver";
  return typeof value === "string" ? value.toLowerCase() : "";
}

function subtractThousandths(left: string, right: string): string {
  const parse = (value: string) => {
    const match = /^(-?)(\d+)\.(\d{3})$/.exec(value);
    if (!match) throw new DataSourceNotReadyError("A stored source quantity has an invalid format.");
    const magnitude = BigInt(match[2]) * 1000n + BigInt(match[3]);
    return match[1] === "-" ? -magnitude : magnitude;
  };
  const result = parse(left) - parse(right);
  const sign = result < 0n ? "-" : "";
  const magnitude = result < 0n ? -result : result;
  return `${sign}${magnitude / 1000n}.${String(magnitude % 1000n).padStart(3, "0")}`;
}

async function getNumericIssueDetails() {
  const result = await getPostgresPool().query<{
    edition_label: string;
    issue_code: string;
    issue_category: string;
    severity_class: "rounding" | "material";
    source_row_number: string | null;
    issue_context: Record<string, unknown>;
    linked_state_label: string | null;
    linked_value_text: string | null;
    report: JsonRecord;
    printed_total_text: string | null;
    component_sum_text: string | null;
    state_sum_text: string | null;
  } & QueryResultRow>(`
    SELECT
      sv.edition_label,
      vi.issue_code,
      vi.issue_category,
      vi.severity_class,
      vi.source_row_number,
      vi.issue_context,
      linked.original_state_label AS linked_state_label,
      linked.original_value_text AS linked_value_text,
      ir.report,
      calculations.printed_total_text,
      calculations.component_sum_text,
      calculations.state_sum_text
    FROM validation_issues vi
    JOIN source_versions sv ON sv.id = vi.source_version_id
    LEFT JOIN ingestion_runs ir ON ir.id = vi.ingestion_run_id
    LEFT JOIN observations linked ON linked.id = vi.observation_id
    LEFT JOIN LATERAL (
      SELECT
        max(x.original_value_text) FILTER (WHERE x.beneficiary_category='TOTAL') AS printed_total_text,
        sum(x.original_value) FILTER (WHERE x.beneficiary_category IN ('AAY','PHH','TIDE_OVER'))::text AS component_sum_text,
        sum(x.original_value) FILTER (WHERE x.beneficiary_category =
          CASE vi.issue_context->>'beneficiaryCategory'
            WHEN 'TIDE_OVER' THEN 'TIDE_OVER'
            ELSE upper(vi.issue_context->>'beneficiaryCategory')
          END)::text AS state_sum_text
      FROM observations x
      WHERE x.source_version_id = vi.source_version_id
        AND x.window_type = CASE vi.issue_context->>'tableKind'
          WHEN 'monthly' THEN 'month' ELSE 'cumulative' END
        AND x.measure = vi.issue_context->>'measure'
        AND (vi.source_row_number IS NULL OR x.source_row_number = vi.source_row_number)
    ) calculations ON true
    WHERE vi.severity_class IN ('material','rounding')
      AND vi.issue_code IN (
        'aggregate_total_mismatch',
        'row_component_total_mismatch',
        'cumulative_monthly_delta_mismatch'
      )
    ORDER BY sv.id, vi.source_page, vi.source_row_number NULLS FIRST, vi.issue_code
  `);

  return result.rows.map((row) => {
    const context = row.issue_context;
    const tableKind = typeof context.tableKind === "string" ? context.tableKind : "monthly";
    const category = typeof context.beneficiaryCategory === "string"
      ? context.beneficiaryCategory
      : null;
    let printedValue: string | null = null;
    let computedValue: string | null = null;
    let difference = "0.000";
    let column = `${String(context.measure)}.${issueReportCategoryKey(category)}`;
    let stateLabel = row.linked_state_label ?? "All State/UT rows";

    if (row.issue_code === "cumulative_monthly_delta_mismatch") {
      printedValue = String(context.monthlyValue);
      computedValue = String(context.cumulativeDelta);
      difference = String(context.deltaMinusMonthly);
      column = String(context.column);
      stateLabel = String(context.stateLabel);
    } else if (row.issue_code === "row_component_total_mismatch") {
      printedValue = row.linked_value_text ?? row.printed_total_text;
      computedValue = row.component_sum_text;
      difference = String(context.reportedTotalMinusComponentSum);
      column = `${String(context.measure)}.total`;
      stateLabel = String(context.stateLabel);
    } else {
      const reportTotals = asRecord(asRecord(row.report)?.reportedTotals);
      const reportedTable = asRecord(reportTotals?.[tableKind]);
      const reportedMeasure = asRecord(reportedTable?.[String(context.measure)]);
      const reportKey = issueReportCategoryKey(category);
      const value = reportedMeasure?.[reportKey];
      printedValue = typeof value === "string" ? value : null;
      computedValue = row.state_sum_text;
      if (printedValue !== null && computedValue !== null) {
        difference = subtractThousandths(printedValue, computedValue);
      }
      column = `${String(context.measure)}.${reportKey}`;
    }

    return {
      edition: row.edition_label,
      issueCode: row.issue_code as
        | "aggregate_total_mismatch"
        | "row_component_total_mismatch"
        | "cumulative_monthly_delta_mismatch",
      category: row.issue_category as "within_edition" | "cross_edition",
      severityClass: row.severity_class,
      windowType: tableKind === "cumulative" ? "cumulative" as const : "month" as const,
      stateLabel,
      sourceRowNumber: row.source_row_number,
      measure: String(context.measure) as "allocation" | "offtake" | "distribution",
      beneficiaryCategory: category as "AAY" | "PHH" | "TIDE_OVER" | "TOTAL" | null,
      column,
      printedValue,
      computedValue,
      difference,
      unit: "thousand tons",
    };
  });
}

export async function getPostgresApiQuality() {
  assertPostgresMode();
  const pool = getPostgresPool();
  const [editionResult, issueResult, runResult, issueDetails] = await Promise.all([
    pool.query<{ id: string; edition_label: string } & QueryResultRow>(`
      SELECT sv.id::text, sv.edition_label
      FROM source_versions sv
      WHERE EXISTS (SELECT 1 FROM observations o WHERE o.source_version_id = sv.id)
      ORDER BY sv.id
    `),
    pool.query<{
      edition_label: string;
      issue_code: string;
      issue_category: string;
      severity_class: string;
      issue_count: string;
    } & QueryResultRow>(`
      SELECT sv.edition_label, vi.issue_code, vi.issue_category, vi.severity_class,
        count(*)::text AS issue_count
      FROM validation_issues vi
      JOIN source_versions sv ON sv.id=vi.source_version_id
      GROUP BY sv.edition_label, vi.issue_code, vi.issue_category, vi.severity_class
      ORDER BY sv.edition_label, vi.issue_code, vi.issue_category, vi.severity_class
    `),
    pool.query<{
      edition_label: string;
      reconciliation: JsonRecord | null;
    } & QueryResultRow>(`
      SELECT sv.edition_label,
        ir.report->'reconciliation'->'cumulativeMinusPreviousVsMonthly' AS reconciliation
      FROM ingestion_runs ir
      JOIN source_versions sv ON sv.id=ir.source_version_id
      ORDER BY sv.id
    `),
    getNumericIssueDetails(),
  ]);

  const editions = editionResult.rows.map((row) => ({
    edition: row.edition_label,
    issueCount: 0,
    counts: [] as Array<{
      type: string;
      category: "within_edition" | "cross_edition" | "missing";
      severity: "rounding" | "material" | "informational" | "missing";
      count: number;
    }>,
  }));
  const editionMap = new Map(editions.map((row) => [row.edition, row]));
  for (const row of issueResult.rows) {
    const edition = editionMap.get(row.edition_label);
    if (!edition) continue;
    const count = Number(row.issue_count);
    edition.issueCount += count;
    edition.counts.push({
      type: row.issue_code,
      category: row.issue_category as "within_edition" | "cross_edition" | "missing",
      severity: row.severity_class as "rounding" | "material" | "informational" | "missing",
      count,
    });
  }

  let matches = 0;
  let mismatches = 0;
  let notComparable = 0;
  for (const row of runResult.rows) {
    const reconciliation = asRecord(row.reconciliation);
    const columns = asRecord(reconciliation?.columns);
    for (const column of ["distribution.aay", "distribution.phh", "distribution.total"]) {
      const counts = asRecord(columns?.[column]);
      if (!counts) continue;
      matches += asCount(counts.matches);
      mismatches += asCount(counts.mismatches);
      notComparable += asCount(counts.notComparable);
    }
  }
  const materialIssues = issueDetails.filter((issue) => issue.severityClass === "material");
  const crossEditionIssues = issueDetails.filter((issue) => issue.category === "cross_edition");
  return {
    mode: "postgres" as const,
    editions,
    distributionFlag: {
      active: mismatches > 0,
      message: mismatches > 0 ? "distribution: does not reconcile across editions" : null,
      matches,
      mismatches,
      notComparable,
      comparisons: matches + mismatches + notComparable,
    },
    materialIssues,
    crossEditionIssues,
  };
}

export async function getPostgresObservationPage(filters: ObservationFilter) {
  assertPostgresMode("Observation API reads are disabled in local-review mode.");
  const pool = getPostgresPool();
  const { clauses, values } = buildObservationFilterClauses(filters);
  const from = `
    FROM observations o
    JOIN geographies g ON g.id=o.geography_id
    JOIN schemes s ON s.id=o.scheme_id
    JOIN source_versions sv ON sv.id=o.source_version_id`;
  const where = clauses.join(" AND ");
  const [countResult, rowsResult] = await Promise.all([
    pool.query<CountRow>(`SELECT count(*)::text AS count ${from} WHERE ${where}`, values),
    pool.query<ObservationDbRow>(
      `${OBSERVATION_SELECT}
       WHERE ${where}
       ORDER BY sv.id, o.window_type, g.original_label, o.measure, o.beneficiary_category
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, filters.limit, filters.offset],
    ),
  ]);
  let printedTotal: {
    stateLabel: "Total";
    sourceRowNumber: null;
    printedPage: number;
    pdfPage: number;
    unit: string;
    values: JsonRecord;
  } | null = null;
  if (filters.edition && filters.windowType) {
    const totals = await pool.query<{
      report: JsonRecord | null;
      printed_page: number;
      pdf_page: number;
      unit: string;
    } & QueryResultRow>(`
      SELECT ir.report, min(o.printed_page)::int AS printed_page,
        min(o.pdf_page)::int AS pdf_page, min(o.original_unit) AS unit
      FROM ingestion_runs ir
      JOIN source_versions sv ON sv.id=ir.source_version_id
      JOIN observations o ON o.source_version_id=sv.id
      WHERE sv.edition_label=$1 AND o.window_type=$2
      GROUP BY ir.report
      ORDER BY max(ir.completed_at) DESC
      LIMIT 1
    `, [filters.edition, filters.windowType]);
    const result = totals.rows[0];
    if (result) {
      const kind = filters.windowType === "month" ? "monthly" : "cumulative";
      const reportedTotals = asRecord(asRecord(result.report)?.reportedTotals);
      const values = asRecord(reportedTotals?.[kind]);
      if (values) {
        printedTotal = {
          stateLabel: "Total",
          sourceRowNumber: null,
          printedPage: result.printed_page,
          pdfPage: result.pdf_page,
          unit: result.unit,
          values,
        };
      }
    }
  }
  const observations = rowsResult.rows.map(toApiObservation);
  return {
    mode: "postgres" as const,
    total: Number(countResult.rows[0]?.count ?? 0),
    count: observations.length,
    limit: filters.limit,
    offset: filters.offset,
    edition: filters.edition ?? null,
    windowType: filters.windowType ?? null,
    observations,
    printedTotal,
  };
}

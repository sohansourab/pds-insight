import { Pool, type QueryResultRow } from "pg";
import { DataModeError, DataSourceNotReadyError } from "@/lib/data-errors";
import { getDataMode, type DataMode } from "@/lib/data-mode";
import { demoDataset, getDemoObservations } from "@/lib/demo-data";
import { getLocalReviewDataset } from "@/lib/local-review-data";
import {
  observationSchema,
  type Observation,
  type ObservationFilter,
  type ObservationSortField,
} from "@/lib/types";

interface DatabaseObservationRow extends QueryResultRow {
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

interface DatabaseSummaryRow extends QueryResultRow {
  observation_count: string;
  state_count: string;
  period_count: string;
}

interface DatabasePeriodRow extends QueryResultRow {
  period_label: string;
  period_status: "conflicting" | "confirmed" | "unknown";
  source_version_count: string;
}

interface DatabaseQualityRow extends QueryResultRow {
  validated_count: string;
  provisional_count: string;
  quarantined_count: string;
  pending_count: string;
}

const globalForPool = globalThis as typeof globalThis & { pdsPool?: Pool };

export const OBSERVATION_SELECT = `
  SELECT
    o.id::text,
    g.original_label AS state_label,
    g.normalized_label AS normalized_state_key,
    g.source_code AS state_code,
    s.scheme_code,
    o.beneficiary_category,
    o.measure,
    o.original_value_text,
    o.original_unit,
    o.normalized_value::text,
    o.normalized_unit,
    o.period_label_original,
    o.period_status,
    o.measure_definition_status,
    o.revision_status,
    sv.edition_label,
    sv.source_url,
    o.printed_page,
    o.pdf_page,
    o.source_row_number,
    o.window_type,
    (SELECT count(*)::int FROM validation_issues vi
     WHERE vi.observation_id = o.id
       AND vi.issue_category = 'within_edition'
       AND vi.severity_class = 'material') AS material_issue_count,
    o.validation_status
  FROM observations o
  JOIN geographies g ON g.id = o.geography_id
  JOIN schemes s ON s.id = o.scheme_id
  JOIN source_versions sv ON sv.id = o.source_version_id
`;

export function resolveRuntimeDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const connectionString = env.DATABASE_URL_POOLED || env.DATABASE_URL;
  if (!connectionString) {
    throw new DataSourceNotReadyError(
      "DATABASE_URL (or DATABASE_URL_POOLED) is required when PDS_DATA_MODE=postgres.",
    );
  }
  return connectionString;
}

function getPool(): Pool {
  const connectionString = resolveRuntimeDatabaseUrl();

  globalForPool.pdsPool ??= new Pool({
    connectionString,
    // Serverless-friendly: a small per-instance ceiling, short connect and
    // idle timeouts, and no idle sockets keeping the event loop alive.
    max: 5,
    connectionTimeoutMillis: 3_000,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  return globalForPool.pdsPool;
}

export function getPostgresPool(): Pool {
  return getPool();
}

function toObservation(row: DatabaseObservationRow): Observation {
  return observationSchema.parse({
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
    materialIssueCount: row.material_issue_count,
    reportingPeriodStatus: row.period_status,
    measureDefinitionStatus: row.measure_definition_status,
    revisionStatus: row.revision_status,
    sourceEdition: row.edition_label,
    sourceUrl: row.source_url,
    printedPage: row.printed_page,
    pdfPage: row.pdf_page,
    sourceRowNumber: row.source_row_number,
    validationStatus: row.validation_status,
  });
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function buildObservationFilterClauses(filters: Partial<ObservationFilter>) {
  const values: Array<string | number> = [];
  const clauses = ["o.validation_status IN ('validated', 'provisional')"];
  if (filters.state) {
    values.push(`%${escapeLikePattern(filters.state)}%`);
    clauses.push(`g.original_label ILIKE $${values.length} ESCAPE '\\'`);
  }
  if (filters.measure) {
    values.push(filters.measure);
    clauses.push(`o.measure = $${values.length}`);
  }
  if (filters.category) {
    values.push(filters.category);
    clauses.push(`o.beneficiary_category = $${values.length}`);
  }
  if (filters.windowType) {
    values.push(filters.windowType);
    clauses.push(`o.window_type = $${values.length}`);
  }
  if (filters.edition) {
    values.push(filters.edition);
    clauses.push(`sv.edition_label = $${values.length}`);
  }
  if (filters.scheme) {
    values.push(filters.scheme);
    clauses.push(`s.scheme_code = $${values.length}`);
  }
  return { clauses, values };
}

const OBSERVATION_SORT_COLUMNS: Record<ObservationSortField, string> = {
  state: "g.original_label",
  edition: "sv.id",
  measure: "o.measure",
  category: "o.beneficiary_category",
  quantity: "o.original_value",
};

export function buildObservationOrderBy(filters: Partial<ObservationFilter>): string {
  const tieBreakers = "sv.id, o.window_type, g.original_label, o.measure, o.beneficiary_category, o.id";
  if (!filters.sort) return `ORDER BY ${tieBreakers}`;
  const direction = filters.order === "desc" ? "DESC" : "ASC";
  return `ORDER BY ${OBSERVATION_SORT_COLUMNS[filters.sort]} ${direction} NULLS LAST, ${tieBreakers}`;
}

export async function getObservations(
  filters: ObservationFilter = { limit: 50, offset: 0, order: "asc" },
): Promise<Observation[]> {
  const mode = getDataMode();
  if (mode === "local-review") {
    throw new DataModeError("Observation API reads are disabled in local-review mode.");
  }
  if (mode === "demo") {
    return getDemoObservations()
      .filter((observation) => !filters.state
        || observation.stateLabel.toLocaleLowerCase().includes(filters.state.toLocaleLowerCase()))
      .filter((observation) => !filters.measure || observation.measure === filters.measure)
      .filter((observation) => !filters.category
        || observation.beneficiaryCategory === filters.category)
      .filter((observation) => !filters.windowType
        || observation.windowType === filters.windowType)
      .filter((observation) => !filters.edition
        || observation.sourceEdition === filters.edition)
      .filter((observation) => !filters.scheme || observation.scheme === filters.scheme)
      .slice(filters.offset, filters.offset + filters.limit);
  }

  const { clauses, values } = buildObservationFilterClauses(filters);
  values.push(filters.limit, filters.offset);

  const result = await getPool().query<DatabaseObservationRow>(
    `${OBSERVATION_SELECT}
     WHERE ${clauses.join(" AND ")}
     ORDER BY g.original_label, o.measure, o.beneficiary_category
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return result.rows.map(toObservation);
}

export async function getValidatedObservationsForExport(): Promise<Observation[]> {
  if (getDataMode() !== "postgres") {
    throw new DataModeError("Only validated database observations are exportable.");
  }

  const maximumRows = 50_000;
  const result = await getPool().query<DatabaseObservationRow>(
    `${OBSERVATION_SELECT}
     WHERE o.validation_status = 'validated'
     ORDER BY g.original_label, o.measure, o.beneficiary_category
     LIMIT $1`,
    [maximumRows + 1],
  );
  if (result.rows.length > maximumRows) {
    throw new RangeError(`Export exceeds the ${maximumRows.toLocaleString()}-row safety limit.`);
  }
  return result.rows.map(toObservation);
}

export async function getDatasetSummary() {
  const mode = getDataMode();
  if (mode === "demo") {
    return {
      mode: "demo" as const,
      observationCount: getDemoObservations().length,
      stateCount: demoDataset.rows.length,
      sourceStateRowCount: demoDataset.source.stateRowsInSource,
      periodCount: 1,
      warnings: [
        "Demo excerpt only; it is not a complete historical dataset.",
        "The fiscal-year label conflicts with the bulletin contents.",
        "The State/UT Distribution definition and reuse terms are unresolved.",
      ],
    };
  }
  if (mode === "local-review") {
    const dataset = await getLocalReviewDataset();
    return {
      mode: "local-review" as const,
      observationCount: dataset.rows.length * 11,
      stateCount: dataset.rows.length,
      sourceStateRowCount: dataset.source.stateRowsInSource,
      periodCount: 1,
      warnings: [
        "Local-review extraction only; numeric values have not been independently rekeyed.",
        "The fiscal-year label conflicts with the bulletin contents.",
        "Distribution semantics and source reuse terms remain unresolved.",
      ],
    };
  }

  const result = await getPool().query<DatabaseSummaryRow>(
    `SELECT
       count(*)::text AS observation_count,
       count(DISTINCT geography_id)::text AS state_count,
       count(DISTINCT period_label_original)::text AS period_count
     FROM observations
     WHERE validation_status IN ('validated', 'provisional')`,
  );
  const summary = result.rows[0];
  if (!summary) {
    throw new Error("Dataset summary query returned no result.");
  }
  return {
    mode: "postgres" as const,
    observationCount: Number(summary.observation_count),
    stateCount: Number(summary.state_count),
    sourceStateRowCount: null,
    periodCount: Number(summary.period_count),
    warnings: [
      "Database record counts do not establish completeness.",
      "Reporting-period comparability and Distribution semantics require review.",
      "Source reuse permissions are not inferred from database availability.",
    ],
  };
}

export async function getAvailablePeriods() {
  const mode = getDataMode();
  if (mode === "demo") {
    return [{
      label: demoDataset.source.tablePeriodLabel,
      periodStatus: "conflicting" as const,
      sourceVersionCount: 1,
    }];
  }
  if (mode === "local-review") {
    const dataset = await getLocalReviewDataset();
    return [{
      label: dataset.source.tablePeriodLabel,
      periodStatus: dataset.source.periodStatus,
      sourceVersionCount: 1,
    }];
  }

  const result = await getPool().query<DatabasePeriodRow>(
    `SELECT
       period_label_original AS period_label,
       CASE
         WHEN bool_or(period_status = 'conflicting') THEN 'conflicting'
         WHEN bool_and(period_status = 'confirmed') THEN 'confirmed'
         ELSE 'unknown'
       END AS period_status,
       count(DISTINCT source_version_id)::text AS source_version_count
     FROM observations
     WHERE validation_status IN ('validated', 'provisional')
     GROUP BY period_label_original
     ORDER BY period_label_original`,
  );
  return result.rows.map((row) => ({
    label: row.period_label,
    periodStatus: row.period_status,
    sourceVersionCount: Number(row.source_version_count),
  }));
}

export async function getDataQualitySummary() {
  const mode = getDataMode();
  if (mode === "demo") {
    return {
      mode: "demo" as const,
      validationCounts: { demoOnly: getDemoObservations().length },
      warnings: [
        "The three-row excerpt is not a complete dataset.",
        "The reporting period and Distribution definition remain unresolved.",
        "Reuse permission is unverified; exports remain disabled.",
      ],
    };
  }
  if (mode === "local-review") {
    const dataset = await getLocalReviewDataset();
    return {
      mode: "local-review" as const,
      validationCounts: { manualReviewRequired: dataset.rows.length },
      warnings: [
        "All extracted rows remain unvalidated and require source-by-source review.",
        "Arithmetic differences are descriptive only; no tolerance is applied.",
        "Exports and observation API reads are disabled in local-review mode.",
        "Reporting-period labels, Distribution semantics, and reuse permission are unresolved.",
      ],
    };
  }

  const [recordCounts, issueCounts] = await Promise.all([
    getPool().query<DatabaseQualityRow>(
      `SELECT
         count(*) FILTER (WHERE validation_status = 'validated')::text AS validated_count,
         count(*) FILTER (WHERE validation_status = 'provisional')::text AS provisional_count,
         count(*) FILTER (WHERE validation_status = 'quarantined')::text AS quarantined_count,
         count(*) FILTER (WHERE validation_status = 'pending')::text AS pending_count
       FROM observations`,
    ),
    getPool().query<{ severity: "info" | "warning" | "error"; issue_count: string } & QueryResultRow>(
      `SELECT severity, count(*)::text AS issue_count
       FROM validation_issues
       GROUP BY severity`,
    ),
  ]);
  const counts = recordCounts.rows[0];
  if (!counts) {
    throw new Error("Data quality query returned no result.");
  }
  return {
    mode: "postgres" as const,
    validationCounts: {
      validated: Number(counts.validated_count),
      provisional: Number(counts.provisional_count),
      quarantined: Number(counts.quarantined_count),
      pending: Number(counts.pending_count),
    },
    issueCounts: Object.fromEntries(
      issueCounts.rows.map((row) => [row.severity, Number(row.issue_count)]),
    ),
    warnings: [
      "Database counts describe recorded rows, not source completeness.",
      "Reporting-period comparability and reuse permissions require separate confirmation.",
    ],
  };
}

export async function checkReadiness(): Promise<DataMode> {
  const mode = getDataMode();
  if (mode === "demo") return mode;
  if (mode === "local-review") {
    await getLocalReviewDataset();
    return mode;
  }

  const result = await getPool().query<{ schema_ready: boolean } & QueryResultRow>(
    "SELECT to_regclass('public.observations') IS NOT NULL AS schema_ready",
  );
  if (!result.rows[0]?.schema_ready) {
    throw new DataSourceNotReadyError("Database schema is not initialized.");
  }
  return mode;
}

import type { QueryResultRow } from "pg";
import { crossEditionFlagKey } from "@/lib/cross-edition";
import { getPostgresPool } from "@/lib/repository";
import type { Category, Measure, WindowType } from "@/lib/types";

export type MeasureValues = Record<Category, string | null>;
export type PrintedTotals = Record<Measure, MeasureValues>;

const MEASURES: Measure[] = ["allocation", "offtake", "distribution"];

function textValue(source: unknown, key: string): string | null {
  if (source === null || typeof source !== "object" || Array.isArray(source)) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

export function toPrintedTotals(values: unknown): PrintedTotals | null {
  if (values === null || typeof values !== "object" || Array.isArray(values)) return null;
  const record = values as Record<string, unknown>;
  const totals = {} as PrintedTotals;
  for (const measure of MEASURES) {
    const measureValues = record[measure];
    totals[measure] = {
      AAY: textValue(measureValues, "aay"),
      PHH: textValue(measureValues, "phh"),
      TIDE_OVER: textValue(measureValues, "tideOver"),
      TOTAL: textValue(measureValues, "total"),
    };
  }
  return totals;
}

export interface SourceCell {
  edition: string;
  stateLabel: string;
  sourceRowNumber: string;
  measure: Measure;
  category: Category;
  windowType: WindowType;
  value: string | null;
  validationStatus: "validated" | "provisional" | "quarantined";
  materialIssueCount: number;
}

interface SourceCellRow extends QueryResultRow {
  edition_label: string;
  state_label: string;
  source_row_number: string;
  measure: Measure;
  beneficiary_category: Category;
  window_type: WindowType;
  original_value_text: string | null;
  validation_status: "validated" | "provisional" | "quarantined";
  material_issue_count: number;
}

interface EditionRow extends QueryResultRow {
  edition_label: string;
}

interface CrossEditionFlagRow extends QueryResultRow {
  edition_label: string;
  measure: Measure;
  category: string;
  state_label: string;
}

const MAXIMUM_UI_CELLS = 5_000;

export async function getUiEditions(): Promise<string[]> {
  const result = await getPostgresPool().query<EditionRow>(`
    SELECT sv.edition_label
    FROM source_versions sv
    WHERE EXISTS (SELECT 1 FROM observations o WHERE o.source_version_id = sv.id)
    ORDER BY sv.id
  `);
  return result.rows.map((row) => row.edition_label);
}

export async function getUiSourceCells(options: {
  edition?: string;
  windowType?: WindowType;
  measures?: Measure[];
} = {}): Promise<SourceCell[]> {
  const values: Array<string | string[]> = [];
  const clauses = ["o.validation_status IN ('validated', 'provisional')"];
  if (options.edition) {
    values.push(options.edition);
    clauses.push(`sv.edition_label = $${values.length}`);
  }
  if (options.windowType) {
    values.push(options.windowType);
    clauses.push(`o.window_type = $${values.length}`);
  }
  if (options.measures?.length) {
    values.push(options.measures);
    clauses.push(`o.measure = ANY($${values.length}::text[])`);
  }
  values.push(String(MAXIMUM_UI_CELLS));
  const result = await getPostgresPool().query<SourceCellRow>(`
    SELECT
      sv.edition_label,
      g.original_label AS state_label,
      o.source_row_number,
      o.measure,
      o.beneficiary_category,
      o.window_type,
      o.original_value_text,
      o.validation_status,
      (SELECT count(*)::int FROM validation_issues vi
       WHERE vi.observation_id = o.id
         AND vi.issue_category = 'within_edition'
         AND vi.severity_class = 'material') AS material_issue_count
    FROM observations o
    JOIN geographies g ON g.id = o.geography_id
    JOIN source_versions sv ON sv.id = o.source_version_id
    WHERE ${clauses.join(" AND ")}
    ORDER BY sv.id, g.original_label, o.measure, o.beneficiary_category
    LIMIT $${values.length}
  `, values);
  return result.rows.map((row) => ({
    edition: row.edition_label,
    stateLabel: row.state_label,
    sourceRowNumber: row.source_row_number,
    measure: row.measure,
    category: row.beneficiary_category,
    windowType: row.window_type,
    value: row.original_value_text,
    validationStatus: row.validation_status,
    materialIssueCount: row.material_issue_count,
  }));
}

export interface MissingCell {
  id: string;
  edition: string;
  stateLabel: string;
  measure: Measure;
  category: Category;
  windowType: WindowType;
}

interface MissingCellRow extends QueryResultRow {
  id: string;
  edition_label: string;
  state_label: string;
  measure: Measure;
  beneficiary_category: Category;
  window_type: WindowType;
}

export async function getUiMissingCells(): Promise<MissingCell[]> {
  const result = await getPostgresPool().query<MissingCellRow>(`
    SELECT o.id::text, sv.edition_label, g.original_label AS state_label,
      o.measure, o.beneficiary_category, o.window_type
    FROM validation_issues vi
    JOIN source_versions sv ON sv.id = vi.source_version_id
    JOIN observations o ON o.id = vi.observation_id
    JOIN geographies g ON g.id = o.geography_id
    WHERE vi.issue_code = 'missing_cell'
    ORDER BY sv.id, g.original_label, o.measure, o.beneficiary_category
  `);
  return result.rows.map((row) => ({
    id: row.id,
    edition: row.edition_label,
    stateLabel: row.state_label,
    measure: row.measure,
    category: row.beneficiary_category,
    windowType: row.window_type,
  }));
}

export async function getUiCrossEditionFlags(): Promise<string[]> {
  const result = await getPostgresPool().query<CrossEditionFlagRow>(`
    SELECT
      sv.edition_label,
      vi.issue_context->>'measure' AS measure,
      vi.issue_context->>'beneficiaryCategory' AS category,
      vi.issue_context->>'stateLabel' AS state_label
    FROM validation_issues vi
    JOIN source_versions sv ON sv.id = vi.source_version_id
    WHERE vi.issue_code = 'cumulative_monthly_delta_mismatch'
      AND vi.issue_category = 'cross_edition'
      AND vi.severity_class = 'material'
  `);
  return result.rows.map((row) =>
    crossEditionFlagKey(row.edition_label, row.measure, row.category, row.state_label),
  );
}

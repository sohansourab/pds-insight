#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  classifyRoundingDifference,
  compareCumulativeDelta,
  createIssueKey,
  OBSERVATION_COLUMNS,
  observationCellKey,
  originalValueForStorage,
} from "./import_logic.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "..");
const configPath = path.join(repositoryRoot, "config", "editions.json");
const envPath = path.join(repositoryRoot, ".env");
const EXTRACTOR_VERSION = "dfpd-state-table-extractor-v1";
const PUBLICATION_CANONICAL_URL = "https://dfpd.gov.in/archives/hi";
const FISCAL_YEAR_LABEL = "2026-27";
const INSERT_BATCH_SIZE = 200;

try {
  loadEnvFile(envPath);
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const { Pool } = pg;

function parseArgs(argv) {
  const args = { dataDir: process.env.PDS_DATA_DIR ?? "data", editions: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--data-dir") {
      args.dataDir = argv[++index];
    } else if (argument === "--edition") {
      args.editions.push(argv[++index]);
    } else if (argument === "--help" || argument === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }
  if (args.help) {
    console.info("Usage: node scripts/import_data.mjs [--data-dir DIR] [--edition SLUG ...]");
  }
  return args;
}

function parseDateTime(value, label) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new Error(`Invalid ${label}: ${value}`);
  return parsed;
}

function addProvisional(provisionalCells, tableKind, rowNumber, measure, category) {
  provisionalCells.add(observationCellKey(tableKind, rowNumber, measure, category));
}

function categoriesForMeasure(measure) {
  return measure === "distribution"
    ? ["AAY", "PHH", "TOTAL"]
    : ["AAY", "PHH", "TIDE_OVER", "TOTAL"];
}

function collectEditionIssues(editionData, previousEdition) {
  const issues = [];
  const provisionalCells = new Set();
  const reconciliation = {};

  for (const tableKind of ["monthly", "cumulative"]) {
    const table = editionData.tables[tableKind];
    const arithmetic = table.qualityChecks.arithmetic;

    for (const issue of table.validationIssues) {
      const normalizedIssue = {
        ...issue,
        tableKind,
        severityClass: "missing",
        issueCategory: "missing",
        context: { tableKind },
      };
      issues.push(normalizedIssue);
      addProvisional(
        provisionalCells,
        tableKind,
        issue.sourceRowNumber,
        issue.measure,
        issue.beneficiaryCategory,
      );
    }

    for (const [measure, values] of Object.entries(arithmetic.reportedTotalMinusStateSums)) {
      for (const [sourceCategory, difference] of Object.entries(values)) {
        const beneficiaryCategory = sourceCategory === "tideOver"
          ? "TIDE_OVER"
          : sourceCategory.toUpperCase();
        if (difference === null) {
          issues.push({
            severity: "info",
            severityClass: "informational",
            issueCategory: "within_edition",
            issueCode: "aggregate_total_not_comparable",
            message: `The ${measure} ${beneficiaryCategory} aggregate could not be compared because a source cell is blank.`,
            sourcePage: table.pdfPage,
            sourceRowNumber: null,
            tableKind,
            measure,
            beneficiaryCategory,
            context: { tableKind, measure, beneficiaryCategory, result: "not_comparable" },
          });
        } else if (difference !== "0.000") {
          const severityClass = classifyRoundingDifference(difference, 37);
          issues.push({
            severity: severityClass === "material" ? "error" : "warning",
            severityClass,
            issueCategory: "within_edition",
            issueCode: "aggregate_total_mismatch",
            message: `The printed ${measure} ${beneficiaryCategory} Total differs from the sum of the 36 printed State/UT rows by ${difference} thousand tons.`,
            sourcePage: table.pdfPage,
            sourceRowNumber: null,
            tableKind,
            measure,
            beneficiaryCategory,
            context: {
              tableKind,
              measure,
              beneficiaryCategory,
              reportedTotalMinusStateRows: difference,
              unit: table.unit,
            },
          });
          if (severityClass === "material") {
            for (const row of table.rows) {
              addProvisional(provisionalCells, tableKind, row.sourceRowNumber, measure, beneficiaryCategory);
            }
          }
        }
      }
    }

    for (const difference of arithmetic.rowComponentDifferences) {
      const severityClass = classifyRoundingDifference(
        difference.reportedTotalMinusComponentSum,
        4,
      );
      const categories = categoriesForMeasure(difference.measure);
      issues.push({
        severity: severityClass === "material" ? "error" : "warning",
        severityClass,
        issueCategory: "within_edition",
        issueCode: "row_component_total_mismatch",
        message: `The printed ${difference.measure} components and Total differ for ${difference.stateLabel} by ${difference.reportedTotalMinusComponentSum} thousand tons.`,
        sourcePage: table.pdfPage,
        sourceRowNumber: difference.sourceRowNumber,
        stateLabel: difference.stateLabel,
        tableKind,
        measure: difference.measure,
        context: {
          tableKind,
          stateLabel: difference.stateLabel,
          measure: difference.measure,
          reportedTotalMinusComponentSum: difference.reportedTotalMinusComponentSum,
          unit: table.unit,
        },
      });
      if (severityClass === "material") {
        for (const category of categories) {
          addProvisional(provisionalCells, tableKind, difference.sourceRowNumber, difference.measure, category);
        }
      }
    }

    for (const notComparable of arithmetic.rowChecksNotComparable) {
      issues.push({
        severity: "info",
        severityClass: "informational",
        issueCategory: "within_edition",
        issueCode: "row_component_total_not_comparable",
        message: `The ${notComparable.measure} component/Total check is not comparable for ${notComparable.stateLabel} because a source cell is blank.`,
        sourcePage: table.pdfPage,
        sourceRowNumber: notComparable.sourceRowNumber,
        stateLabel: notComparable.stateLabel,
        tableKind,
        measure: notComparable.measure,
        context: { tableKind, ...notComparable, result: "not_comparable" },
      });
    }

    reconciliation[tableKind] = {
      reportedTotals: table.reportedTotals,
      arithmetic: table.qualityChecks.arithmetic,
    };
  }

  const cumulativeDelta = compareCumulativeDelta(editionData, previousEdition);
  if (cumulativeDelta.status === "not_applicable_no_previous_edition") {
    issues.push({
      severity: "info",
      severityClass: "informational",
      issueCategory: "cross_edition",
      issueCode: "cumulative_monthly_delta_not_applicable",
      message: "Cumulative(N) minus cumulative(N-1) is not applicable for May 2026 because the pinned set has no earlier cumulative edition.",
      sourcePage: editionData.tables.monthly.pdfPage,
      sourceRowNumber: null,
      tableKind: "monthly",
      context: { check: "cumulative_delta_vs_monthly", result: "not_applicable_no_previous_edition" },
    });
  }
  for (const mismatch of cumulativeDelta.mismatches) {
    const severityClass = classifyRoundingDifference(mismatch.deltaMinusMonthly, 3);
    issues.push({
      severity: "info",
      severityClass,
      issueCategory: "cross_edition",
      issueCode: "cumulative_monthly_delta_mismatch",
      message: `Cumulative(N) minus cumulative(N-1) does not equal monthly(N) for ${mismatch.stateLabel} ${mismatch.column}.`,
      sourcePage: mismatch.sourcePage,
      sourceRowNumber: mismatch.sourceRowNumber,
      stateLabel: mismatch.stateLabel,
      tableKind: "monthly",
      measure: mismatch.measure,
      beneficiaryCategory: mismatch.beneficiaryCategory,
      column: mismatch.column,
      context: mismatch,
    });
  }
  for (const [column, counts] of Object.entries(cumulativeDelta.columns)) {
    if (counts.notComparable === 0) continue;
    const definition = OBSERVATION_COLUMNS.find((item) => item.path === column);
    issues.push({
      severity: "info",
      severityClass: "informational",
      issueCategory: "cross_edition",
      issueCode: "cumulative_monthly_delta_not_comparable",
      message: `Cumulative(N) minus cumulative(N-1) could not be compared with monthly(N) for ${counts.notComparable} ${column} row(s) because at least one source cell is blank.`,
      sourcePage: editionData.tables.monthly.pdfPage,
      sourceRowNumber: null,
      tableKind: "monthly",
      measure: definition.measure,
      beneficiaryCategory: definition.category,
      column,
      context: { column, ...counts, checkStatus: cumulativeDelta.status },
    });
  }

  reconciliation.cumulativeMinusPreviousVsMonthly = cumulativeDelta;
  return { issues, provisionalCells, reconciliation };
}

function buildObservationRows(editionData, context) {
  const rows = [];
  const cellIndex = new Map();
  for (const tableKind of ["monthly", "cumulative"]) {
    const table = editionData.tables[tableKind];
    const windowType = tableKind === "monthly" ? "month" : "cumulative";
    for (const sourceRow of table.rows) {
      for (const column of OBSERVATION_COLUMNS) {
        const sourceValue = sourceRow.values[column.measure][
          column.category === "TIDE_OVER" ? "tideOver" : column.category.toLowerCase()
        ];
        const storedValue = originalValueForStorage(sourceValue);
        const key = observationCellKey(
          tableKind,
          sourceRow.sourceRowNumber,
          column.measure,
          column.category,
        );
        const validationStatus = context.provisionalCells.has(key) ? "provisional" : "validated";
        rows.push({
          sourceVersionId: context.sourceVersionId,
          ingestionRunId: context.ingestionRunId,
          geographyId: context.geographyIds.get(sourceRow.stateLabel),
          schemeId: context.schemeId,
          commodityId: context.commodityId,
          measure: column.measure,
          beneficiaryCategory: column.category,
          ...storedValue,
          originalUnit: table.unit,
          periodLabelOriginal: table.title,
          fiscalYearLabel: FISCAL_YEAR_LABEL,
          periodStart: null,
          periodEnd: null,
          periodStatus: "conflicting",
          measureDefinitionStatus: column.measure === "distribution" ? "unresolved" : "source-defined",
          revisionStatus: "unknown",
          validationStatus,
          printedPage: table.printedPage,
          pdfPage: table.pdfPage,
          tableReference: table.title,
          sourceRowNumber: sourceRow.sourceRowNumber,
          originalStateLabel: sourceRow.stateLabel,
          windowType,
        });
        cellIndex.set(key, { rowIndex: rows.length - 1, windowType, sourceRow });
      }
    }
  }
  return { rows, cellIndex };
}

const observationInsertColumns = [
  "source_version_id", "ingestion_run_id", "geography_id", "scheme_id", "commodity_id",
  "measure", "beneficiary_category", "original_value_text", "original_value", "original_unit",
  "normalized_value", "normalized_unit", "period_label_original", "fiscal_year_label",
  "period_start", "period_end", "period_status", "measure_definition_status", "revision_status",
  "validation_status", "printed_page", "pdf_page", "table_reference", "source_row_number",
  "original_state_label", "window_type",
];

async function upsertObservationBatch(client, batch) {
  const values = [];
  const placeholders = batch.map((row, rowIndex) => {
    const fields = [
      row.sourceVersionId, row.ingestionRunId, row.geographyId, row.schemeId, row.commodityId,
      row.measure, row.beneficiaryCategory, row.originalValueText, row.originalValue, row.originalUnit,
      row.normalizedValue, row.normalizedUnit, row.periodLabelOriginal, row.fiscalYearLabel,
      row.periodStart, row.periodEnd, row.periodStatus, row.measureDefinitionStatus, row.revisionStatus,
      row.validationStatus, row.printedPage, row.pdfPage, row.tableReference, row.sourceRowNumber,
      row.originalStateLabel, row.windowType,
    ];
    values.push(...fields);
    const offset = rowIndex * observationInsertColumns.length;
    return `(${fields.map((_, columnIndex) => `$${offset + columnIndex + 1}`).join(", ")})`;
  });
  const result = await client.query(
    `INSERT INTO observations (${observationInsertColumns.join(", ")})
     VALUES ${placeholders.join(", ")}
     ON CONFLICT ON CONSTRAINT observations_natural_key DO UPDATE SET
       ingestion_run_id = EXCLUDED.ingestion_run_id,
       original_value_text = EXCLUDED.original_value_text,
       original_value = EXCLUDED.original_value,
       original_unit = EXCLUDED.original_unit,
       normalized_value = EXCLUDED.normalized_value,
       normalized_unit = EXCLUDED.normalized_unit,
       period_status = EXCLUDED.period_status,
       measure_definition_status = EXCLUDED.measure_definition_status,
       revision_status = EXCLUDED.revision_status,
       validation_status = EXCLUDED.validation_status,
       printed_page = EXCLUDED.printed_page,
       pdf_page = EXCLUDED.pdf_page,
       table_reference = EXCLUDED.table_reference,
       original_state_label = EXCLUDED.original_state_label
       WHERE ROW(
         observations.ingestion_run_id, observations.original_value_text,
         observations.original_value, observations.original_unit, observations.normalized_value,
         observations.normalized_unit, observations.period_status,
         observations.measure_definition_status, observations.revision_status,
         observations.validation_status, observations.printed_page, observations.pdf_page,
         observations.table_reference, observations.original_state_label
       ) IS DISTINCT FROM ROW(
         EXCLUDED.ingestion_run_id, EXCLUDED.original_value_text,
         EXCLUDED.original_value, EXCLUDED.original_unit, EXCLUDED.normalized_value,
         EXCLUDED.normalized_unit, EXCLUDED.period_status,
         EXCLUDED.measure_definition_status, EXCLUDED.revision_status,
         EXCLUDED.validation_status, EXCLUDED.printed_page, EXCLUDED.pdf_page,
         EXCLUDED.table_reference, EXCLUDED.original_state_label
       )
     RETURNING id, source_version_id, window_type, source_row_number, measure, beneficiary_category`,
    values,
  );
  return result.rows;
}

async function upsertIssues(client, editionData, sourceVersionId, ingestionRunId, issues, geographyObservationIds) {
  let changed = 0;
  for (const issue of issues) {
    const tableKind = issue.tableKind ?? "monthly";
    let observationId = null;
    if (issue.stateLabel && issue.sourceRowNumber !== null && issue.measure && issue.beneficiaryCategory) {
      const key = observationCellKey(
        tableKind,
        issue.sourceRowNumber,
        issue.measure,
        issue.beneficiaryCategory,
      );
      observationId = geographyObservationIds.get(key) ?? null;
    }
    if (!observationId && issue.issueCode === "row_component_total_mismatch") {
      observationId = geographyObservationIds.get(observationCellKey(
        tableKind,
        issue.sourceRowNumber,
        issue.measure,
        "TOTAL",
      )) ?? null;
    }

    const issueKey = createIssueKey(editionData.edition.sha256, issue);
    const result = await client.query(
      `INSERT INTO validation_issues (
         ingestion_run_id, source_version_id, observation_id, severity, issue_code,
         message, source_page, source_row_number, issue_context, issue_key,
         severity_class, issue_category
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)
       ON CONFLICT (issue_key) DO UPDATE SET
         ingestion_run_id = EXCLUDED.ingestion_run_id,
         source_version_id = EXCLUDED.source_version_id,
         observation_id = EXCLUDED.observation_id,
         severity = EXCLUDED.severity,
         issue_code = EXCLUDED.issue_code,
         message = EXCLUDED.message,
         source_page = EXCLUDED.source_page,
         source_row_number = EXCLUDED.source_row_number,
         issue_context = EXCLUDED.issue_context,
         severity_class = EXCLUDED.severity_class,
         issue_category = EXCLUDED.issue_category
       WHERE ROW(
         validation_issues.ingestion_run_id, validation_issues.source_version_id,
         validation_issues.observation_id, validation_issues.severity,
         validation_issues.issue_code, validation_issues.message,
         validation_issues.source_page, validation_issues.source_row_number,
         validation_issues.issue_context, validation_issues.severity_class,
         validation_issues.issue_category
       ) IS DISTINCT FROM ROW(
         EXCLUDED.ingestion_run_id, EXCLUDED.source_version_id,
         EXCLUDED.observation_id, EXCLUDED.severity, EXCLUDED.issue_code,
         EXCLUDED.message, EXCLUDED.source_page, EXCLUDED.source_row_number,
         EXCLUDED.issue_context, EXCLUDED.severity_class, EXCLUDED.issue_category
       )`,
      [
        ingestionRunId,
        sourceVersionId,
        observationId,
        issue.severity,
        issue.issueCode,
        issue.message,
        issue.sourcePage ?? null,
        issue.sourceRowNumber ?? null,
        JSON.stringify(issue.context ?? {}),
        issueKey,
        issue.severityClass,
        issue.issueCategory,
      ],
    );
    changed += result.rowCount ?? 0;
  }
  return { attempted: issues.length, changed };
}

function summarizeReconciliation(reconciliation) {
  const summarizeTable = (table) => ({
    aggregateColumns: Object.fromEntries(
      Object.entries(table.arithmetic.reportedTotalMinusStateSums).map(([measure, columns]) => [
        measure,
        Object.fromEntries(Object.entries(columns).map(([category, difference]) => [
          category,
          { status: difference === null ? "not_comparable" : difference === "0.000" ? "match" : "mismatch" },
        ])),
      ]),
    ),
    rowComponentMismatchCount: table.arithmetic.rowComponentDifferences.length,
    rowChecksNotComparableCount: table.arithmetic.rowChecksNotComparable.length,
  });
  const cumulativeCheck = reconciliation.cumulativeMinusPreviousVsMonthly;
  return {
    monthly: summarizeTable(reconciliation.monthly),
    cumulative: summarizeTable(reconciliation.cumulative),
    cumulativeMinusPreviousVsMonthly: {
      status: cumulativeCheck.status,
      columns: cumulativeCheck.columns,
    },
  };
}

async function globalTableCounts(client) {
  const result = await client.query(`
    SELECT 'source_publications' AS table_name, count(*)::int AS row_count FROM source_publications
    UNION ALL SELECT 'source_versions', count(*)::int FROM source_versions
    UNION ALL SELECT 'ingestion_runs', count(*)::int FROM ingestion_runs
    UNION ALL SELECT 'geographies', count(*)::int FROM geographies
    UNION ALL SELECT 'schemes', count(*)::int FROM schemes
    UNION ALL SELECT 'commodities', count(*)::int FROM commodities
    UNION ALL SELECT 'observations', count(*)::int FROM observations
    UNION ALL SELECT 'validation_issues', count(*)::int FROM validation_issues
    ORDER BY table_name
  `);
  return Object.fromEntries(result.rows.map((row) => [row.table_name, row.row_count]));
}

async function importOneEdition(pool, editionData, previousEdition) {
  const startedAt = new Date();
  const { issues, provisionalCells, reconciliation } = collectEditionIssues(editionData, previousEdition);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const publicationInsert = await client.query(
      `INSERT INTO source_publications (publisher, title, canonical_url, source_kind)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (canonical_url) DO NOTHING
       RETURNING id`,
      [
        editionData.publication.publisher,
        editionData.publication.title,
        PUBLICATION_CANONICAL_URL,
        editionData.publication.sourceKind,
      ],
    );
    const publication = publicationInsert.rows[0] ?? (await client.query(
      "SELECT id FROM source_publications WHERE canonical_url = $1",
      [PUBLICATION_CANONICAL_URL],
    )).rows[0];
    if (!publication) throw new Error("Unable to resolve source publication.");
    const publicationId = publication.id;

    const versionResult = await client.query(
      `INSERT INTO source_versions (
         publication_id, edition_label, source_url, retrieved_at, publication_date,
         pdf_modified_at, sha256, revision_status
       ) VALUES ($1,$2,$3,$4,NULL,NULL,$5,'unknown')
       ON CONFLICT (publication_id, edition_label, sha256) DO NOTHING
       RETURNING id`,
      [
        publicationId,
        editionData.edition.editionLabel,
        editionData.edition.sourceUrl,
        parseDateTime(editionData.edition.retrievedAt, "retrievedAt"),
        editionData.edition.sha256,
      ],
    );
    const sourceVersionResult = versionResult.rowCount
      ? versionResult
      : await client.query(
        `SELECT id FROM source_versions
         WHERE publication_id = $1 AND edition_label = $2 AND sha256 = $3`,
        [publicationId, editionData.edition.editionLabel, editionData.edition.sha256],
      );
    const sourceVersionId = sourceVersionResult.rows[0]?.id;
    if (!sourceVersionId) throw new Error(`Unable to resolve source version for ${editionData.edition.editionLabel}.`);

    const runInsert = await client.query(
      `INSERT INTO ingestion_runs (
         source_version_id, started_at, completed_at, status, extractor_version, report
       ) VALUES ($1,$2,NULL,'running',$3,'{}'::jsonb)
       ON CONFLICT (source_version_id) WHERE source_version_id IS NOT NULL DO NOTHING
       RETURNING id`,
      [sourceVersionId, startedAt, EXTRACTOR_VERSION],
    );
    const ingestionRun = runInsert.rows[0] ?? (await client.query(
      "SELECT id FROM ingestion_runs WHERE source_version_id = $1",
      [sourceVersionId],
    )).rows[0];
    if (!ingestionRun) throw new Error(`Unable to resolve ingestion run for ${editionData.edition.editionLabel}.`);
    const ingestionRunId = ingestionRun.id;

    const geographyIds = new Map();
    for (const tableKind of ["monthly", "cumulative"]) {
      for (const row of editionData.tables[tableKind].rows) {
        if (geographyIds.has(row.stateLabel)) continue;
        const insertedGeography = await client.query(
          `INSERT INTO geographies (
             country_code, geographic_level, source_code, original_label, normalized_label
           ) VALUES ('IN','state_ut',NULL,$1,$2)
           ON CONFLICT (country_code, geographic_level, source_code, original_label)
           DO NOTHING
           RETURNING id`,
          [row.stateLabel, row.normalizedStateKey],
        );
        const geography = insertedGeography.rows[0] ?? (await client.query(
          `SELECT id FROM geographies
           WHERE country_code='IN' AND geographic_level='state_ut'
             AND source_code IS NULL AND original_label=$1`,
          [row.stateLabel],
        )).rows[0];
        if (!geography) throw new Error(`Unable to resolve geography ${row.stateLabel}.`);
        geographyIds.set(row.stateLabel, geography.id);
      }
    }

    const schemeInsert = await client.query(
      `INSERT INTO schemes (scheme_code, original_label, normalized_label)
       VALUES ('NFSA','NFSA','nfsa')
       ON CONFLICT (scheme_code) DO NOTHING
       RETURNING id`,
    );
    const scheme = schemeInsert.rows[0] ?? (await client.query(
      "SELECT id FROM schemes WHERE scheme_code='NFSA'",
    )).rows[0];
    const commodityInsert = await client.query(
      `INSERT INTO commodities (commodity_code, original_label, normalized_label)
       VALUES ('foodgrains','Foodgrains','foodgrains')
       ON CONFLICT (commodity_code) DO NOTHING
       RETURNING id`,
    );
    const commodity = commodityInsert.rows[0] ?? (await client.query(
      "SELECT id FROM commodities WHERE commodity_code='foodgrains'",
    )).rows[0];
    if (!scheme || !commodity) throw new Error("Unable to resolve scheme or commodity dimensions.");
    const schemeId = scheme.id;
    const commodityId = commodity.id;

    const { rows: observations } = buildObservationRows(editionData, {
      sourceVersionId,
      ingestionRunId,
      geographyIds,
      schemeId,
      commodityId,
      provisionalCells,
    });
    if (observations.length !== 36 * OBSERVATION_COLUMNS.length * 2) {
      throw new Error(`Observation expansion failed for ${editionData.edition.editionLabel}: ${observations.length} rows.`);
    }
    let changedObservationCount = 0;
    for (let offset = 0; offset < observations.length; offset += INSERT_BATCH_SIZE) {
      const changed = await upsertObservationBatch(
        client,
        observations.slice(offset, offset + INSERT_BATCH_SIZE),
      );
      changedObservationCount += changed.length;
    }
    const observationRows = await client.query(
      `SELECT id, window_type, source_row_number, measure, beneficiary_category
       FROM observations WHERE source_version_id = $1`,
      [sourceVersionId],
    );
    const observationIdsByCell = new Map();
    for (const row of observationRows.rows) {
      const tableKind = row.window_type === "month" ? "monthly" : "cumulative";
      observationIdsByCell.set(observationCellKey(
        tableKind,
        row.source_row_number,
        row.measure,
        row.beneficiary_category,
      ), row.id);
    }
    if (observationIdsByCell.size !== observations.length) {
      throw new Error(`Observed ${observationIdsByCell.size}/${observations.length} stored rows after upsert.`);
    }

    const issueResult = await upsertIssues(
      client,
      editionData,
      sourceVersionId,
      ingestionRunId,
      issues,
      observationIdsByCell,
    );
    const issueCount = issueResult.attempted;
    const countBy = (keyOf) => Object.fromEntries(
      Object.entries(issues.reduce((counts, issue) => {
        const key = keyOf(issue);
        counts[key] = (counts[key] ?? 0) + 1;
        return counts;
      }, {})).sort(([left], [right]) => left.localeCompare(right)),
    );
    const issueCounts = countBy((issue) => issue.issueCode);
    const severityCounts = countBy((issue) => issue.severityClass);
    const categorySeverityCounts = countBy(
      (issue) => `${issue.issueCategory}:${issue.severityClass}`,
    );
    const nullValueCount = observations.filter((row) => row.originalValueText === null).length;
    const report = {
      source: {
        editionLabel: editionData.edition.editionLabel,
        sha256: editionData.edition.sha256,
        bytes: editionData.edition.bytes,
      },
      observations: { upserted: observations.length, nullValues: nullValueCount },
      validationIssues: {
        upserted: issueCount,
        byCode: issueCounts,
        bySeverity: severityCounts,
        byCategorySeverity: categorySeverityCounts,
      },
      reconciliation: summarizeReconciliation(reconciliation),
      reportedTotals: {
        monthly: editionData.tables.monthly.reportedTotals,
        cumulative: editionData.tables.cumulative.reportedTotals,
      },
    };
    const runStatus = issueCount ? "review_required" : "succeeded";
    const runUpdate = await client.query(
      `UPDATE ingestion_runs
       SET completed_at = now(), status = $2, report = $3::jsonb
       WHERE id = $1
         AND ROW(status, report, extractor_version)
             IS DISTINCT FROM ROW($2, $3::jsonb, $4)`,
      [ingestionRunId, runStatus, JSON.stringify(report), EXTRACTOR_VERSION],
    );

    const counts = await globalTableCounts(client);
    await client.query("COMMIT");
    return {
      edition: editionData.edition.editionLabel,
      sourceVersionId: String(sourceVersionId),
      ingestionRunId: String(ingestionRunId),
      observations: observations.length,
      changedObservations: changedObservationCount,
      nullValues: nullValueCount,
      validationIssues: issueCount,
      changedIssues: issueResult.changed,
      ingestionRunChanged: (runUpdate.rowCount ?? 0) > 0,
      noOp: changedObservationCount === 0
        && issueResult.changed === 0
        && (runUpdate.rowCount ?? 0) === 0,
      issuesByCode: issueCounts,
      issuesBySeverity: severityCounts,
      issuesByCategorySeverity: categorySeverityCounts,
      cumulativeDelta: reconciliation.cumulativeMinusPreviousVsMonthly,
      counts,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function loadStagedData(dataDir) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const extractionDir = path.resolve(dataDir, "staging", "extractions");
  const files = await readdir(extractionDir);
  const editions = [];
  for (const expected of config.editions) {
    const expectedName = `${expected.slug}-${expected.sha256.slice(0, 12)}.json`;
    if (!files.includes(expectedName)) {
      throw new Error(`Missing extraction staging file: ${path.join(extractionDir, expectedName)}`);
    }
    const data = JSON.parse(await readFile(path.join(extractionDir, expectedName), "utf8"));
    if (data.edition.sha256 !== expected.sha256 || data.edition.bytes !== expected.bytes) {
      throw new Error(`Staged edition hash/size differs from pinned config for ${expected.editionLabel}.`);
    }
    if (data.tables.monthly.pdfPage !== expected.pdfPages.monthly || data.tables.cumulative.pdfPage !== expected.pdfPages.cumulative) {
      throw new Error(`Staged page numbers differ from pinned config for ${expected.editionLabel}.`);
    }
    for (const tableKind of ["monthly", "cumulative"]) {
      const table = data.tables[tableKind];
      if (
        table.rows.length !== expected.expectedRows.stateUt
        || table.qualityChecks.printedTotalRows !== expected.expectedRows.total
        || table.qualityChecks.totalNumericColumns !== expected.expectedNumericColumns
      ) {
        throw new Error(`Staged ${tableKind} layout checks failed for ${expected.editionLabel}; refusing import.`);
      }
    }
    editions.push(data);
  }
  return editions;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required for data import.");
  const dataDir = path.resolve(repositoryRoot, args.dataDir);
  const editions = await loadStagedData(dataDir);
  const unknown = args.editions.filter((slug) => !editions.some((edition) => edition.edition.slug === slug));
  if (unknown.length) throw new Error(`Unknown edition slug(s): ${unknown.join(", ")}`);
  const selected = editions.filter((edition) => !args.editions.length || args.editions.includes(edition.edition.slug));
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 8_000 });
  try {
    const reports = [];
    for (const editionData of selected) {
      const index = editions.findIndex((edition) => edition.edition.slug === editionData.edition.slug);
      reports.push(await importOneEdition(pool, editionData, editions[index - 1] ?? null));
    }
    console.log(JSON.stringify({ importedEditions: reports.length, editions: reports }, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Data import failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});

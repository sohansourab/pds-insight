#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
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
      const normalizedIssue = { ...issue, tableKind, context: { tableKind } };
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
            issueCode: "aggregate_total_not_comparable",
            message: `The ${measure} ${beneficiaryCategory} aggregate could not be compared because a source cell is blank.`,
            sourcePage: table.pdfPage,
            sourceRowNumber: null,
            tableKind,
            measure,
            beneficiaryCategory,
            context: { tableKind, measure, beneficiaryCategory, result: "not_comparable" },
          });
          for (const row of table.rows) {
            addProvisional(provisionalCells, tableKind, row.sourceRowNumber, measure, beneficiaryCategory);
          }
        } else if (difference !== "0.000") {
          issues.push({
            severity: "warning",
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
          for (const row of table.rows) {
            addProvisional(provisionalCells, tableKind, row.sourceRowNumber, measure, beneficiaryCategory);
          }
        }
      }
    }

    for (const difference of arithmetic.rowComponentDifferences) {
      const categories = categoriesForMeasure(difference.measure);
      issues.push({
        severity: "warning",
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
      for (const category of categories) {
        addProvisional(provisionalCells, tableKind, difference.sourceRowNumber, difference.measure, category);
      }
    }

    for (const notComparable of arithmetic.rowChecksNotComparable) {
      issues.push({
        severity: "info",
        issueCode: "row_component_total_not_comparable",
        message: `The ${notComparable.measure} component/Total check is not comparable for ${notComparable.stateLabel} because a source cell is blank.`,
        sourcePage: table.pdfPage,
        sourceRowNumber: notComparable.sourceRowNumber,
        stateLabel: notComparable.stateLabel,
        tableKind,
        measure: notComparable.measure,
        context: { tableKind, ...notComparable, result: "not_comparable" },
      });
      for (const category of categoriesForMeasure(notComparable.measure)) {
        addProvisional(provisionalCells, tableKind, notComparable.sourceRowNumber, notComparable.measure, category);
      }
    }

    reconciliation[tableKind] = {
      reportedTotals: table.reportedTotals,
      arithmetic: table.qualityChecks.arithmetic,
    };
  }

  const cumulativeDelta = compareCumulativeDelta(editionData, previousEdition);
  for (const mismatch of cumulativeDelta.mismatches) {
    issues.push({
      severity: "info",
      issueCode: "cumulative_monthly_delta_mismatch",
      message: `Cumulative(N) minus cumulative(N-1) differs from monthly(N) for ${mismatch.stateLabel} ${mismatch.column} by ${mismatch.deltaMinusMonthly} thousand tons; informational comparison only.`,
      sourcePage: mismatch.sourcePage,
      sourceRowNumber: mismatch.sourceRowNumber,
      stateLabel: mismatch.stateLabel,
      tableKind: "monthly",
      measure: mismatch.measure,
      beneficiaryCategory: mismatch.beneficiaryCategory,
      column: mismatch.column,
      context: mismatch,
    });
    if (mismatch.sourceRowNumber !== null) {
      addProvisional(
        provisionalCells,
        "monthly",
        mismatch.sourceRowNumber,
        mismatch.measure,
        mismatch.beneficiaryCategory,
      );
    }
  }
  for (const [column, counts] of Object.entries(cumulativeDelta.columns)) {
    if (counts.notComparable === 0) continue;
    const definition = OBSERVATION_COLUMNS.find((item) => item.path === column);
    issues.push({
      severity: "info",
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
     RETURNING id, source_version_id, window_type, source_row_number, measure, beneficiary_category`,
    values,
  );
  return result.rows;
}

async function upsertIssues(client, editionData, sourceVersionId, ingestionRunId, issues, cellIndex, geographyObservationIds) {
  let count = 0;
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
    await client.query(
      `INSERT INTO validation_issues (
         ingestion_run_id, source_version_id, observation_id, severity, issue_code,
         message, source_page, source_row_number, issue_context, issue_key
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
       ON CONFLICT (issue_key) DO UPDATE SET
         ingestion_run_id = EXCLUDED.ingestion_run_id,
         source_version_id = EXCLUDED.source_version_id,
         observation_id = EXCLUDED.observation_id,
         severity = EXCLUDED.severity,
         issue_code = EXCLUDED.issue_code,
         message = EXCLUDED.message,
         source_page = EXCLUDED.source_page,
         source_row_number = EXCLUDED.source_row_number,
         issue_context = EXCLUDED.issue_context`,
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
      ],
    );
    count += 1;
  }
  return count;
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

    const publicationResult = await client.query(
      `INSERT INTO source_publications (publisher, title, canonical_url, source_kind)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (canonical_url) DO UPDATE SET
         publisher = EXCLUDED.publisher,
         title = EXCLUDED.title,
         source_kind = EXCLUDED.source_kind
       RETURNING id`,
      [
        editionData.publication.publisher,
        editionData.publication.title,
        PUBLICATION_CANONICAL_URL,
        editionData.publication.sourceKind,
      ],
    );
    const publicationId = publicationResult.rows[0].id;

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

    const runResult = await client.query(
      `INSERT INTO ingestion_runs (
         source_version_id, started_at, completed_at, status, extractor_version, report
       ) VALUES ($1,$2,NULL,'running',$3,'{}'::jsonb)
       ON CONFLICT (source_version_id) WHERE source_version_id IS NOT NULL DO UPDATE SET
         started_at = EXCLUDED.started_at,
         completed_at = NULL,
         status = 'running',
         extractor_version = EXCLUDED.extractor_version,
         report = '{}'::jsonb,
         error_summary = NULL
       RETURNING id`,
      [sourceVersionId, startedAt, EXTRACTOR_VERSION],
    );
    const ingestionRunId = runResult.rows[0].id;

    const geographyIds = new Map();
    for (const tableKind of ["monthly", "cumulative"]) {
      for (const row of editionData.tables[tableKind].rows) {
        if (geographyIds.has(row.stateLabel)) continue;
        const result = await client.query(
          `INSERT INTO geographies (
             country_code, geographic_level, source_code, original_label, normalized_label
           ) VALUES ('IN','state_ut',NULL,$1,$2)
           ON CONFLICT (country_code, geographic_level, source_code, original_label)
           DO UPDATE SET normalized_label = EXCLUDED.normalized_label
           RETURNING id`,
          [row.stateLabel, row.normalizedStateKey],
        );
        geographyIds.set(row.stateLabel, result.rows[0].id);
      }
    }

    const schemeResult = await client.query(
      `INSERT INTO schemes (scheme_code, original_label, normalized_label)
       VALUES ('NFSA','NFSA','nfsa')
       ON CONFLICT (scheme_code) DO UPDATE SET
         original_label = EXCLUDED.original_label,
         normalized_label = EXCLUDED.normalized_label
       RETURNING id`,
    );
    const commodityResult = await client.query(
      `INSERT INTO commodities (commodity_code, original_label, normalized_label)
       VALUES ('foodgrains','Foodgrains','foodgrains')
       ON CONFLICT (commodity_code) DO UPDATE SET
         original_label = EXCLUDED.original_label,
         normalized_label = EXCLUDED.normalized_label
       RETURNING id`,
    );
    const schemeId = schemeResult.rows[0].id;
    const commodityId = commodityResult.rows[0].id;

    const { rows: observations, cellIndex } = buildObservationRows(editionData, {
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
    const observationIdsByCell = new Map();
    for (let offset = 0; offset < observations.length; offset += INSERT_BATCH_SIZE) {
      const inserted = await upsertObservationBatch(
        client,
        observations.slice(offset, offset + INSERT_BATCH_SIZE),
      );
      for (const row of inserted) {
        const tableKind = row.window_type === "month" ? "monthly" : "cumulative";
        const key = observationCellKey(
          tableKind,
          row.source_row_number,
          row.measure,
          row.beneficiary_category,
        );
        observationIdsByCell.set(key, row.id);
      }
    }
    if (observationIdsByCell.size !== observations.length) {
      throw new Error(`Observation upsert returned ${observationIdsByCell.size}/${observations.length} rows.`);
    }

    const issueCount = await upsertIssues(
      client,
      editionData,
      sourceVersionId,
      ingestionRunId,
      issues,
      cellIndex,
      observationIdsByCell,
    );
    const issueCounts = Object.fromEntries(
      Object.entries(issues.reduce((counts, issue) => {
        counts[issue.issueCode] = (counts[issue.issueCode] ?? 0) + 1;
        return counts;
      }, {})).sort(([left], [right]) => left.localeCompare(right)),
    );
    const nullValueCount = observations.filter((row) => row.originalValueText === null).length;
    const report = {
      source: {
        editionLabel: editionData.edition.editionLabel,
        sha256: editionData.edition.sha256,
        bytes: editionData.edition.bytes,
      },
      observations: { upserted: observations.length, nullValues: nullValueCount },
      validationIssues: { upserted: issueCount, byCode: issueCounts },
      reconciliation: summarizeReconciliation(reconciliation),
      reportedTotals: {
        monthly: editionData.tables.monthly.reportedTotals,
        cumulative: editionData.tables.cumulative.reportedTotals,
      },
    };
    await client.query(
      `UPDATE ingestion_runs
       SET completed_at = now(), status = $2, report = $3::jsonb
       WHERE id = $1`,
      [ingestionRunId, issueCount ? "review_required" : "succeeded", JSON.stringify(report)],
    );

    const counts = await globalTableCounts(client);
    await client.query("COMMIT");
    return {
      edition: editionData.edition.editionLabel,
      sourceVersionId: String(sourceVersionId),
      ingestionRunId: String(ingestionRunId),
      observations: observations.length,
      nullValues: nullValueCount,
      validationIssues: issueCount,
      issuesByCode: issueCounts,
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

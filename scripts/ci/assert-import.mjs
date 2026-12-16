#!/usr/bin/env node
import pg from "pg";

const expected = {
  editions: 5,
  geographies: 36,
  observations: 3960,
  nullObservations: 2,
};

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to assert imported data.");
}

const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 8_000 });

try {
  const counts = await pool.query(`
    SELECT
      (SELECT count(DISTINCT edition_label) FROM source_versions)::int AS editions,
      (SELECT count(*) FROM geographies)::int AS geographies,
      (SELECT count(*) FROM observations)::int AS observations,
      (SELECT count(*) FROM observations WHERE original_value IS NULL)::int
        AS null_observations,
      (SELECT count(*) FROM source_versions)::int AS source_versions,
      (SELECT count(*) FROM ingestion_runs)::int AS ingestion_runs,
      (SELECT count(*) FROM validation_issues)::int AS validation_issues
  `);

  const checksum = await pool.query(`
    SELECT md5(string_agg(line, E'\\n' ORDER BY line)) AS checksum
    FROM (
      SELECT concat_ws(
        '|',
        source_version.edition_label,
        geography.original_label,
        observation.measure,
        observation.beneficiary_category,
        observation.window_type,
        observation.period_label_original,
        coalesce(observation.original_value::text, 'null'),
        observation.validation_status,
        observation.source_row_number
      ) AS line
      FROM observations AS observation
      JOIN source_versions AS source_version
        ON source_version.id = observation.source_version_id
      JOIN geographies AS geography
        ON geography.id = observation.geography_id
    ) AS observation_rows
  `);

  const row = counts.rows[0];
  const snapshot = {
    editions: row.editions,
    geographies: row.geographies,
    observations: row.observations,
    nullObservations: row.null_observations,
    sourceVersions: row.source_versions,
    ingestionRuns: row.ingestion_runs,
    validationIssues: row.validation_issues,
    checksum: checksum.rows[0].checksum,
  };

  const mismatches = Object.entries(expected)
    .filter(([key, value]) => snapshot[key] !== value)
    .map(([key, value]) => `${key}: expected ${value}, found ${snapshot[key]}`);

  if (mismatches.length > 0) {
    console.error(JSON.stringify(snapshot, null, 2));
    throw new Error(`Imported data mismatch: ${mismatches.join("; ")}`);
  }

  console.log(JSON.stringify(snapshot, null, 2));
} finally {
  await pool.end();
}

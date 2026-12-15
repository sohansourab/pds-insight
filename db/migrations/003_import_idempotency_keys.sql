CREATE UNIQUE INDEX source_publications_canonical_url_unique
    ON source_publications (canonical_url);

CREATE UNIQUE INDEX ingestion_runs_source_version_unique
    ON ingestion_runs (source_version_id)
    WHERE source_version_id IS NOT NULL;

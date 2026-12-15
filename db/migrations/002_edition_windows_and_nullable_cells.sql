DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM observations) THEN
        RAISE EXCEPTION
            'Cannot assign month/cumulative windows to pre-existing observations without source-specific review';
    END IF;
END
$$;

ALTER TABLE observations
    ADD COLUMN window_type TEXT NOT NULL
        CHECK (window_type IN ('month', 'cumulative'));

ALTER TABLE observations
    ADD COLUMN original_state_label TEXT;

UPDATE observations AS observation
SET original_state_label = geography.original_label
FROM geographies AS geography
WHERE geography.id = observation.geography_id;

ALTER TABLE observations
    ALTER COLUMN original_state_label SET NOT NULL;

ALTER TABLE observations
    ALTER COLUMN original_value_text DROP NOT NULL,
    ALTER COLUMN original_value DROP NOT NULL;

ALTER TABLE observations
    ADD CONSTRAINT observations_original_value_null_pair_check
        CHECK ((original_value_text IS NULL) = (original_value IS NULL));

ALTER TABLE observations
    DROP CONSTRAINT observations_validation_status_check;

ALTER TABLE observations
    ADD CONSTRAINT observations_validation_status_check
        CHECK (validation_status IN (
            'pending', 'validated', 'provisional', 'quarantined', 'demo_only'
        ));

ALTER TABLE observations
    DROP CONSTRAINT observations_source_version_id_geography_id_scheme_id_commo_key;

ALTER TABLE observations
    ADD CONSTRAINT observations_natural_key
        UNIQUE NULLS NOT DISTINCT (
            source_version_id,
            geography_id,
            scheme_id,
            commodity_id,
            measure,
            beneficiary_category,
            period_label_original,
            window_type,
            source_row_number
        );

ALTER TABLE validation_issues
    ADD COLUMN source_version_id BIGINT REFERENCES source_versions(id),
    ADD COLUMN observation_id BIGINT REFERENCES observations(id),
    ADD COLUMN issue_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN issue_key TEXT;

UPDATE validation_issues
SET issue_key = 'legacy:' || id::text
WHERE issue_key IS NULL;

ALTER TABLE validation_issues
    ALTER COLUMN issue_key SET NOT NULL;

ALTER TABLE validation_issues
    ADD CONSTRAINT validation_issues_issue_key_unique UNIQUE (issue_key);

CREATE INDEX observations_window_type_period_idx
    ON observations (window_type, period_label_original, measure, validation_status);

CREATE INDEX validation_issues_source_version_idx
    ON validation_issues (source_version_id, issue_code);

CREATE INDEX validation_issues_observation_idx
    ON validation_issues (observation_id)
    WHERE observation_id IS NOT NULL;

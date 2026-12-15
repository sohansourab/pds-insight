ALTER TABLE validation_issues
    ADD COLUMN severity_class TEXT,
    ADD COLUMN issue_category TEXT;

WITH issue_differences AS (
    SELECT
        id,
        issue_code,
        CASE issue_code
            WHEN 'aggregate_total_mismatch' THEN 37::BIGINT
            WHEN 'row_component_total_mismatch' THEN 4::BIGINT
            WHEN 'cumulative_monthly_delta_mismatch' THEN 3::BIGINT
            ELSE NULL
        END AS rounded_quantity_count,
        CASE issue_code
            WHEN 'aggregate_total_mismatch' THEN issue_context->>'reportedTotalMinusStateRows'
            WHEN 'row_component_total_mismatch' THEN issue_context->>'reportedTotalMinusComponentSum'
            WHEN 'cumulative_monthly_delta_mismatch' THEN issue_context->>'deltaMinusMonthly'
            ELSE NULL
        END AS difference_text
    FROM validation_issues
),
integer_differences AS (
    SELECT
        id,
        issue_code,
        rounded_quantity_count,
        CASE
            WHEN difference_text IS NULL THEN NULL
            ELSE
                (CASE WHEN left(difference_text, 1) = '-' THEN -1 ELSE 1 END)
                * (
                    split_part(ltrim(difference_text, '-'), '.', 1)::BIGINT * 1000
                    + rpad(split_part(ltrim(difference_text, '-'), '.', 2), 3, '0')::BIGINT
                )
        END AS difference_thousandths
    FROM issue_differences
)
UPDATE validation_issues AS issue
SET severity_class = CASE
        WHEN issue.issue_code = 'missing_cell' THEN 'missing'
        WHEN integer_differences.difference_thousandths IS NULL THEN 'informational'
        WHEN abs(integer_differences.difference_thousandths) * 2
                <= integer_differences.rounded_quantity_count
            THEN 'rounding'
        ELSE 'material'
    END,
    issue_category = CASE
        WHEN issue.issue_code = 'missing_cell' THEN 'missing'
        WHEN issue.issue_code IN (
            'cumulative_monthly_delta_mismatch',
            'cumulative_monthly_delta_not_comparable',
            'cumulative_monthly_delta_not_applicable'
        ) THEN 'cross_edition'
        ELSE 'within_edition'
    END
FROM integer_differences
WHERE integer_differences.id = issue.id;

ALTER TABLE validation_issues
    ALTER COLUMN severity_class SET NOT NULL,
    ALTER COLUMN issue_category SET NOT NULL,
    ADD CONSTRAINT validation_issues_severity_class_check
        CHECK (severity_class IN ('rounding', 'material', 'informational', 'missing')),
    ADD CONSTRAINT validation_issues_issue_category_check
        CHECK (issue_category IN ('within_edition', 'cross_edition', 'missing'));

CREATE INDEX validation_issues_severity_edition_idx
    ON validation_issues (source_version_id, issue_category, severity_class, issue_code);

COMMENT ON COLUMN validation_issues.severity_class IS
    'Magnitude classification using integer thousandths and source precision bounds; does not alter source values.';
COMMENT ON COLUMN validation_issues.issue_category IS
    'Cross-edition comparison issues are informational for observation status and grouped separately from within-edition checks.';

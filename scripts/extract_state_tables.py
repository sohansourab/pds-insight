#!/usr/bin/env python3
"""Extract configured DFPD bulletin month and cumulative tables to staging."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
from decimal import Decimal
from pathlib import Path
from statistics import median
from typing import Any

REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
if str(REPOSITORY_ROOT) not in sys.path:
    sys.path.insert(0, str(REPOSITORY_ROOT))

from scripts.env_file import load_repo_env  # noqa: E402
from scripts.poppler import resolve_pdftotext  # noqa: E402

STATE_LABELS = (
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhatisgarh",
    "Delhi",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telengana",
    "Tripura",
    "Uttrakhand",
    "Uttar Pradesh",
    "West Bengal",
    "A & N Island",
    "Chandigarh (DBT)",
    "D&N Haveli and Daman & Diu",
    "Jammu & Kashmir",
    "Ladakh",
    "Lakshadweep",
    "Pudducherry (DBT)",
)
TABLE_FIELDS = re.compile(r"(?<![\d.])\d+\.\d{3}(?!\d)")
ROW_NUMBER_PREFIX = re.compile(r"^\s*(\d{1,2})(?:\s+|$)")
COLUMN_PATHS = (
    "allocation.aay",
    "allocation.phh",
    "allocation.tideOver",
    "allocation.total",
    "offtake.aay",
    "offtake.phh",
    "offtake.tideOver",
    "offtake.total",
    "distribution.aay",
    "distribution.phh",
    "distribution.total",
)


class TableExtractionError(ValueError):
    """Raised when a source page does not match the pinned table layout."""


def parse_numeric_fields(line: str, expected_count: int = 11) -> list[str] | None:
    """Return original decimal strings only when a line has the expected width."""
    values = [match.group(0) for match in TABLE_FIELDS.finditer(line)]
    return values if len(values) == expected_count else None


def normalized_state_key(label: str) -> str:
    """Create a stable search key without changing the source label."""
    normalized = unicodedata.normalize("NFKC", label).casefold().replace("&", " and ")
    return " ".join(re.sub(r"[^\w]+", " ", normalized, flags=re.UNICODE).split())


def _find_ordered_state_labels(page_text: str, start: int) -> list[int]:
    positions: list[int] = []
    cursor = start
    for label in STATE_LABELS:
        pattern = re.compile(r"\s+".join(re.escape(part) for part in label.split()), re.I)
        match = pattern.search(page_text, cursor)
        if match is None:
            raise TableExtractionError(f"Expected source label not found: {label}")
        positions.append(match.start())
        cursor = match.end()
    return positions


def _format_decimal(value: Decimal) -> str:
    return format(value, ".3f")


def _nested_values(fields: list[str | None]) -> dict[str, dict[str, str | None]]:
    return {
        "allocation": {
            "aay": fields[0],
            "phh": fields[1],
            "tideOver": fields[2],
            "total": fields[3],
        },
        "offtake": {
            "aay": fields[4],
            "phh": fields[5],
            "tideOver": fields[6],
            "total": fields[7],
        },
        "distribution": {
            "aay": fields[8],
            "phh": fields[9],
            "total": fields[10],
        },
    }


def _arithmetic_checks(
    rows: list[dict[str, Any]], reported_totals: dict[str, Any]
) -> dict[str, Any]:
    definitions = {
        "allocation": ("aay", "phh", "tideOver"),
        "offtake": ("aay", "phh", "tideOver"),
        "distribution": ("aay", "phh"),
    }
    row_differences: list[dict[str, str]] = []
    not_comparable: list[dict[str, str]] = []
    aggregate_differences: dict[str, dict[str, str | None]] = {}

    for measure, components in definitions.items():
        for row in rows:
            values = [row["values"][measure][component] for component in components]
            reported = row["values"][measure]["total"]
            if reported is None or any(value is None for value in values):
                not_comparable.append({
                    "sourceRowNumber": row["sourceRowNumber"],
                    "stateLabel": row["stateLabel"],
                    "measure": measure,
                })
                continue
            component_sum = sum((Decimal(value) for value in values), Decimal("0"))
            difference = Decimal(reported) - component_sum
            if difference:
                row_differences.append({
                    "sourceRowNumber": row["sourceRowNumber"],
                    "stateLabel": row["stateLabel"],
                    "measure": measure,
                    "reportedTotalMinusComponentSum": _format_decimal(difference),
                })

        aggregate_differences[measure] = {}
        for key in (*components, "total"):
            values = [row["values"][measure][key] for row in rows]
            if any(value is None for value in values):
                aggregate_differences[measure][key] = None
                continue
            state_sum = sum((Decimal(value) for value in values), Decimal("0"))
            reported = Decimal(reported_totals[measure][key])
            aggregate_differences[measure][key] = _format_decimal(reported - state_sum)

    return {
        "rowComponentDifferences": row_differences,
        "rowChecksNotComparable": not_comparable,
        "reportedTotalMinusStateSums": aggregate_differences,
        "toleranceApplied": False,
    }


def _expected_title_pattern(month: str, table_kind: str) -> re.Pattern[str]:
    comparison = "upto the month of" if table_kind == "cumulative" else "for the month of"
    return re.compile(
        r"Offtake\s+(?:and|एण्ड)\s+Distribution of foodgrains"
        r"(?:\s+\(Rice\+Wheat\))?\s+for 2026-27 as against the allocation "
        + re.escape(comparison)
        + r"\s+" + re.escape(month)
        + r",\s*2026 under NFSA",
        re.I,
    )


def _configured_blank_columns(
    edition: dict[str, Any], table_kind: str, row_index: int
) -> list[int]:
    configured = edition.get("knownBlankCells", {}).get(table_kind, [])
    labels = [STATE_LABELS[row_index]]
    paths: list[str] = []
    for item in configured:
        if item.get("stateLabel") in labels:
            paths.extend(item.get("columns", []))
    unknown = set(paths) - set(COLUMN_PATHS)
    if unknown:
        raise TableExtractionError(f"Unknown configured blank-cell columns: {sorted(unknown)}")
    indexes = [COLUMN_PATHS.index(path) for path in paths]
    if len(indexes) != len(set(indexes)):
        raise TableExtractionError("Configured blank-cell columns are duplicated.")
    return indexes


def parse_state_table_text(
    page_text: str,
    layout_text: str,
    edition: dict[str, Any],
    table_kind: str,
    pdf_page: int,
) -> dict[str, Any]:
    month = edition["editionLabel"].split()[0]
    normalized = " ".join(page_text.split())
    title_match = _expected_title_pattern(month, table_kind).search(normalized)
    if title_match is None:
        raise TableExtractionError(
            f"Expected {edition['editionLabel']} {table_kind} table title was not found."
        )
    if edition["unit"].casefold() not in normalized.casefold():
        raise TableExtractionError(f"Expected source unit '{edition['unit']}' was not found.")

    lines = page_text.splitlines()
    total_indexes = [
        index for index, line in enumerate(lines)
        if re.search(r"\bTotal\b", line, re.I)
        and parse_numeric_fields(line, edition["expectedNumericColumns"]) is not None
    ]
    if len(total_indexes) != edition["expectedRows"]["total"]:
        raise TableExtractionError(
            f"Expected {edition['expectedRows']['total']} source-reported Total row; "
            f"found {len(total_indexes)}."
        )
    total_index = total_indexes[0]
    total_fields = parse_numeric_fields(lines[total_index], edition["expectedNumericColumns"])
    if total_fields is None:
        raise TableExtractionError("Source-reported Total row does not have 11 numeric fields.")

    records: list[tuple[int, list[str], int]] = []
    row_numbers: list[int] = []
    character_offset = 0
    for index, line in enumerate(lines):
        if index >= total_index:
            break
        fields = [match.group(0) for match in TABLE_FIELDS.finditer(line)]
        if fields:
            first_value = TABLE_FIELDS.search(line)
            if first_value is None:
                raise TableExtractionError("Unable to locate a numeric row start.")
            records.append((index, fields, character_offset + first_value.start()))
        prefix = line
        first_value = TABLE_FIELDS.search(line)
        if first_value is not None:
            prefix = line[:first_value.start()]
        row_number_match = ROW_NUMBER_PREFIX.match(prefix)
        if row_number_match is not None:
            row_numbers.append(int(row_number_match.group(1)))
        character_offset += len(line) + 1

    expected_rows = edition["expectedRows"]["stateUt"]
    if len(records) != expected_rows:
        raise TableExtractionError(f"Expected {expected_rows} State/UT rows; found {len(records)}.")
    if row_numbers != list(range(1, expected_rows + 1)):
        raise TableExtractionError("Printed State/UT row numbers are missing or out of order.")

    label_positions = _find_ordered_state_labels(page_text, 0)
    data_positions = [record[2] for record in records]
    for index, data_position in enumerate(data_positions):
        if label_positions[index] >= data_position:
            raise TableExtractionError(
                f"Source label does not precede the numeric row: {STATE_LABELS[index]}"
            )
        if index + 1 < len(label_positions) and data_position >= label_positions[index + 1]:
            raise TableExtractionError(
                f"Numeric row order does not match source labels: {STATE_LABELS[index]}"
            )

    layout_lines = layout_text.splitlines()
    layout_total_indexes = [
        index for index, line in enumerate(layout_lines)
        if re.search(r"\bTotal\b", line, re.I)
        and parse_numeric_fields(line, edition["expectedNumericColumns"]) is not None
    ]
    if len(layout_total_indexes) != 1:
        raise TableExtractionError("Layout text did not contain exactly one 11-column Total row.")
    layout_records = [
        [match for match in TABLE_FIELDS.finditer(line)]
        for line in layout_lines[:layout_total_indexes[0]]
    ]
    layout_records = [record for record in layout_records if record]
    if len(layout_records) != expected_rows:
        raise TableExtractionError(
            f"Layout text expected {expected_rows} State/UT rows; found {len(layout_records)}."
        )
    if len(layout_records[0]) != edition["expectedNumericColumns"]:
        raise TableExtractionError("Layout does not show 11 numeric columns on the first State/UT row.")

    anchor_rows = [
        record for index, record in enumerate(layout_records)
        if len(record) == edition["expectedNumericColumns"]
        and len(_configured_blank_columns(edition, table_kind, index)) == 0
    ]
    if not anchor_rows:
        raise TableExtractionError("No complete rows are available to verify numeric column alignment.")
    column_right_edges = [
        median([record[column].end() for record in anchor_rows])
        for column in range(edition["expectedNumericColumns"])
    ]

    rows: list[dict[str, Any]] = []
    validation_issues: list[dict[str, Any]] = []
    for row_index, ((_, fields, _), layout_fields) in enumerate(zip(records, layout_records)):
        blank_columns = _configured_blank_columns(edition, table_kind, row_index)
        expected_field_count = edition["expectedNumericColumns"] - len(blank_columns)
        if len(fields) != expected_field_count or len(layout_fields) != expected_field_count:
            raise TableExtractionError(
                f"{edition['editionLabel']} {table_kind} {STATE_LABELS[row_index]} row has "
                f"{len(fields)} raw and {len(layout_fields)} layout numeric fields; "
                f"expected {expected_field_count}."
            )
        layout_values = [match.group(0) for match in layout_fields]
        if fields != layout_values:
            raise TableExtractionError(
                f"Raw/layout values disagree for {edition['editionLabel']} "
                f"{table_kind} {STATE_LABELS[row_index]}."
            )

        mapped_fields: list[str | None] = []
        value_index = 0
        for column_index in range(edition["expectedNumericColumns"]):
            if column_index in blank_columns:
                mapped_fields.append(None)
                continue
            match = layout_fields[value_index]
            if blank_columns:
                distance = abs(match.end() - column_right_edges[column_index])
                if distance > 3:
                    raise TableExtractionError(
                        f"Configured blank-cell alignment failed for {STATE_LABELS[row_index]} "
                        f"column {column_index + 1}: right edge is {match.end()}, "
                        f"expected near {column_right_edges[column_index]}."
                    )
            mapped_fields.append(fields[value_index])
            value_index += 1

        values = _nested_values(mapped_fields)
        row = {
            "sourceRowNumber": str(row_index + 1),
            "stateLabel": STATE_LABELS[row_index],
            "normalizedStateKey": normalized_state_key(STATE_LABELS[row_index]),
            "values": values,
        }
        rows.append(row)
        for column_index in blank_columns:
            path = COLUMN_PATHS[column_index]
            measure, category = path.split(".")
            validation_issues.append({
                "severity": "warning",
                "issueCode": "missing_cell",
                "message": (
                    f"The source cell for {STATE_LABELS[row_index]} {measure} {category} is blank; "
                    "preserved as null."
                ),
                "sourcePage": pdf_page,
                "sourceRowNumber": str(row_index + 1),
                "stateLabel": STATE_LABELS[row_index],
                "measure": measure,
                "beneficiaryCategory": category.upper(),
            })

    reported_totals = _nested_values([value for value in total_fields])
    arithmetic = _arithmetic_checks(rows, reported_totals)
    return {
        "tableKind": table_kind,
        "title": title_match.group(0),
        "printedPage": pdf_page - 3,
        "pdfPage": pdf_page,
        "unit": edition["unit"],
        "rows": rows,
        "reportedTotals": reported_totals,
        "qualityChecks": {
            "titleFound": True,
            "unitFound": True,
            "expectedRowCount": expected_rows,
            "extractedRowCount": len(rows),
            "printedTotalRows": len(total_indexes),
            "rowNumbersConsecutive": True,
            "sourceLabelOrderVerified": True,
            "expectedNumericColumns": edition["expectedNumericColumns"],
            "totalNumericColumns": len(total_fields),
            "completeNumericRows": sum(
                len(record[1]) == edition["expectedNumericColumns"] for record in records
            ),
            "configuredBlankCells": len(validation_issues),
            "arithmetic": arithmetic,
            "arithmeticDifferencesAreNotInterpreted": True,
        },
        "validationIssues": validation_issues,
    }


def load_editions(config_path: Path) -> list[dict[str, Any]]:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    editions = config.get("editions")
    if not isinstance(editions, list) or not editions:
        raise ValueError(f"No editions are configured in {config_path}.")
    return editions


def _latest_source_report(staging_dir: Path, edition: dict[str, Any]) -> dict[str, Any]:
    pattern = f"{edition['slug']}-{edition['sha256'][:12]}-*.json"
    for report_path in sorted(staging_dir.glob(pattern)):
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if report.get("file", {}).get("sha256") == edition["sha256"]:
            return report
    raise FileNotFoundError(
        f"No matching retrieval report found for {edition['editionLabel']}; "
        "run the approved DFPD ingestion command first."
    )


def _write_once(path: Path, content: str) -> None:
    if path.exists():
        if path.read_text(encoding="utf-8") != content:
            raise FileExistsError(
                f"Existing staged extraction differs; preserved without overwrite: {path}"
            )
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, prefix=".edition-table-", delete=False
    ) as temporary:
        temporary_path = Path(temporary.name)
        temporary.write(content)
    try:
        temporary_path.replace(path)
    finally:
        temporary_path.unlink(missing_ok=True)


def extract_page_text(
    pdftotext: str, page: int, pdf_path: Path, layout: bool = False
) -> str:
    args = [pdftotext, "-f", str(page), "-l", str(page)]
    if layout:
        args.append("-layout")
    else:
        args.append("-raw")
    args.extend([str(pdf_path), "-"])
    result = subprocess.run(
        args,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
    )
    return result.stdout


def extract_edition(
    data_dir: Path,
    edition: dict[str, Any],
    config_path: Path | None = None,
) -> dict[str, Any]:
    raw_dir = data_dir / "raw"
    staging_dir = data_dir / "staging"
    pdf_path = raw_dir / f"{edition['slug']}-{edition['sha256'][:12]}.pdf"
    if not pdf_path.is_file():
        raise FileNotFoundError(
            f"The pinned {edition['editionLabel']} PDF is not staged: {pdf_path}. "
            "Run the approved DFPD ingestion command first."
        )
    actual_bytes = pdf_path.stat().st_size
    if actual_bytes != edition["bytes"]:
        raise ValueError(
            f"Pinned size mismatch for {edition['editionLabel']}: expected "
            f"{edition['bytes']} bytes, found {actual_bytes}; refusing extraction."
        )
    digest = hashlib.sha256(pdf_path.read_bytes()).hexdigest()
    if digest != edition["sha256"]:
        raise ValueError(
            f"Pinned SHA-256 mismatch for {edition['editionLabel']}: expected "
            f"{edition['sha256']}, found {digest}; refusing extraction. "
            "The pinned value was not changed."
        )

    pdftotext = resolve_pdftotext()
    pages: dict[str, Any] = {}
    for table_kind in ("monthly", "cumulative"):
        pdf_page = edition["pdfPages"][table_kind]
        raw_text = extract_page_text(pdftotext, pdf_page, pdf_path)
        layout_text = extract_page_text(pdftotext, pdf_page, pdf_path, layout=True)
        pages[table_kind] = parse_state_table_text(
            raw_text, layout_text, edition, table_kind, pdf_page
        )

    source_report = _latest_source_report(staging_dir, edition)
    if source_report.get("source_url") != edition["sourceUrl"]:
        raise ValueError(f"Retrieval report URL does not match pinned {edition['editionLabel']} URL.")
    report_file = source_report.get("file", {})
    if report_file.get("bytes") != edition["bytes"]:
        raise ValueError(
            f"Retrieval report byte count does not match pinned {edition['editionLabel']} edition."
        )
    retrieved_at = source_report.get("retrieved_at")
    if not isinstance(retrieved_at, str) or len(retrieved_at) < 10:
        raise ValueError(f"Retrieval report has no valid timestamp for {edition['editionLabel']}.")

    all_issues = [
        issue
        for table in pages.values()
        for issue in table["validationIssues"]
    ]
    dataset = {
        "schemaVersion": 1,
        "publication": {
            "publisher": "Department of Food and Public Distribution",
            "title": "Foodgrains Bulletin",
            "sourceKind": "dfpd_foodgrains_bulletin",
        },
        "edition": {
            "editionLabel": edition["editionLabel"],
            "periodMonth": edition["periodMonth"],
            "slug": edition["slug"],
            "sourceUrl": edition["sourceUrl"],
            "sha256": edition["sha256"],
            "bytes": edition["bytes"],
            "retrievedAt": retrieved_at,
            "pdfModifiedDate": report_file.get("modification_date"),
        },
        "tables": pages,
        "validationIssues": all_issues,
    }

    output_path = (
        staging_dir / "extractions" /
        f"{edition['slug']}-{edition['sha256'][:12]}.json"
    )
    serialized = json.dumps(dataset, ensure_ascii=False, indent=2) + "\n"
    _write_once(output_path, serialized)
    return {
        "edition": edition["editionLabel"],
        "output_path": str(output_path),
        "source_sha256": digest,
        "monthly_rows": len(pages["monthly"]["rows"]),
        "cumulative_rows": len(pages["cumulative"]["rows"]),
        "validation_issues": len(all_issues),
        "page_checks": {
            kind: pages[kind]["qualityChecks"] for kind in ("monthly", "cumulative")
        },
    }


def extract_configured_editions(
    data_dir: Path,
    config_path: Path | None = None,
    selected_slugs: set[str] | None = None,
) -> list[dict[str, Any]]:
    resolved_config = config_path or Path(__file__).resolve().parents[1] / "config" / "editions.json"
    editions = load_editions(resolved_config)
    if selected_slugs:
        unknown = selected_slugs - {edition["slug"] for edition in editions}
        if unknown:
            raise ValueError(f"Unknown configured edition slug(s): {', '.join(sorted(unknown))}")
    selected = [
        edition for edition in editions
        if selected_slugs is None or edition["slug"] in selected_slugs
    ]
    return [extract_edition(data_dir, edition, resolved_config) for edition in selected]


def main(argv: list[str] | None = None) -> int:
    load_repo_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=os.environ.get("PDS_DATA_DIR", "data"))
    parser.add_argument("--config", default=None, help="Edition config JSON path")
    parser.add_argument(
        "--edition", action="append", dest="editions",
        help="Configured edition slug (repeat to select multiple; default: all)",
    )
    args = parser.parse_args(argv)

    try:
        report = extract_configured_editions(
            Path(args.data_dir),
            Path(args.config) if args.config else None,
            set(args.editions) if args.editions else None,
        )
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        print(f"Table extraction failed: {error}", file=sys.stderr)
        return 1

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

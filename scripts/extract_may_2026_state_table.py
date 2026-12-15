#!/usr/bin/env python3
"""Extract visually reviewed May 2026 bulletin tables to local staging."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from decimal import Decimal
from pathlib import Path
from typing import Any

EXPECTED_SHA256 = "78d1826eb3443bfaf908f91b56f028ed3c6cef92abbf19761748c698086a4409"
EXPECTED_TITLE = (
    "Offtake and Distribution of foodgrains for 2026-27 as against the "
    "allocation for the month of May, 2026 under NFSA"
)
EXPECTED_HISTORY_TITLE = (
    "FOODGRAINS ALLOCATION, OFFTAKE AND RATES from 2022-23 To 2026-27 "
    "(In lakh tons)"
)
HISTORY_PERIODS = ("2023-24", "2024-25", "2025-26", "2026-27")
HISTORY_NUMBER = re.compile(r"(?<![\d.])\d+\.\d{2,3}(?!\d)")
HISTORY_ROW_LABEL = re.compile(r"^\s*(Allocation|Offtake)\b(\*{0,2})(?=\s)")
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


class TableExtractionError(ValueError):
    """Raised when the source page does not match the reviewed table layout."""


def parse_numeric_fields(line: str, expected_count: int = 11) -> list[str] | None:
    """Return original decimal strings only when a line has the expected width."""
    values = [match.group(0) for match in TABLE_FIELDS.finditer(line)]
    return values if len(values) == expected_count else None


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


def _arithmetic_checks(
    rows: list[dict[str, Any]], reported_totals: dict[str, Any]
) -> dict[str, Any]:
    definitions = {
        "allocation": ("aay", "phh", "tideOver"),
        "offtake": ("aay", "phh", "tideOver"),
        "distribution": ("aay", "phh"),
    }
    row_differences: list[dict[str, str]] = []
    aggregate_differences: dict[str, dict[str, str]] = {}

    for measure, components in definitions.items():
        for row in rows:
            component_sum = sum(
                (Decimal(row[measure][component]) for component in components),
                Decimal("0"),
            )
            reported = Decimal(row[measure]["total"])
            difference = reported - component_sum
            if difference:
                row_differences.append({
                    "sourceRowNumber": row["sourceRowNumber"],
                    "stateLabel": row["stateLabel"],
                    "measure": measure,
                    "reportedTotalMinusComponentSum": _format_decimal(difference),
                })

        aggregate_differences[measure] = {}
        keys = (*components, "total")
        for key in keys:
            state_sum = sum(
                (Decimal(row[measure][key]) for row in rows),
                Decimal("0"),
            )
            reported = Decimal(reported_totals[measure][key])
            aggregate_differences[measure][key] = _format_decimal(reported - state_sum)

    return {
        "rowComponentDifferences": row_differences,
        "reportedTotalMinusStateSums": aggregate_differences,
        "toleranceApplied": False,
    }


def parse_state_table_text(page_text: str) -> dict[str, Any]:
    normalized = " ".join(page_text.split())
    title_match = re.search(re.escape(EXPECTED_TITLE), normalized, re.I)
    if title_match is None:
        raise TableExtractionError("Expected May 2026 monthly table title was not found.")
    if "in thousand tons" not in normalized.casefold():
        raise TableExtractionError("Expected source unit 'in thousand tons' was not found.")

    lines = page_text.splitlines()
    total_index = next(
        (
            index
            for index, line in enumerate(lines)
            if "Total" in line and parse_numeric_fields(line, expected_count=11) is not None
        ),
        None,
    )
    if total_index is None:
        raise TableExtractionError("Could not locate the source-reported total row.")

    records: list[tuple[int, list[str]]] = []
    row_numbers: list[int] = []
    total_fields: list[str] | None = None
    character_offset = 0
    data_positions: list[int] = []

    for index, line in enumerate(lines):
        fields = [match.group(0) for match in TABLE_FIELDS.finditer(line)]
        if index == total_index:
            total_fields = parse_numeric_fields(line, expected_count=11)
            break

        if len(fields) == 11:
            first_value = TABLE_FIELDS.search(line)
            if first_value is None:
                raise TableExtractionError("Unable to locate a numeric row start.")
            records.append((index, fields))
            data_positions.append(character_offset + first_value.start())

        prefix = line
        first_value = TABLE_FIELDS.search(line)
        if first_value is not None:
            prefix = line[:first_value.start()]
        row_number_match = ROW_NUMBER_PREFIX.match(prefix)
        if row_number_match is not None:
            row_numbers.append(int(row_number_match.group(1)))
        character_offset += len(line) + 1

    if len(records) != len(STATE_LABELS):
        raise TableExtractionError(
            f"Expected {len(STATE_LABELS)} State/UT rows; found {len(records)}."
        )
    expected_numbers = list(range(1, len(STATE_LABELS) + 1))
    if row_numbers != expected_numbers:
        raise TableExtractionError("Printed State/UT row numbers are missing or out of order.")
    if total_fields is None:
        raise TableExtractionError("Source-reported totals could not be parsed.")

    label_positions = _find_ordered_state_labels(page_text, 0)
    for index, data_position in enumerate(data_positions):
        if label_positions[index] >= data_position:
            raise TableExtractionError(
                f"Source label does not precede the numeric row: {STATE_LABELS[index]}"
            )
        if index + 1 < len(label_positions) and data_position >= label_positions[index + 1]:
            raise TableExtractionError(
                f"Numeric row order does not match source labels: {STATE_LABELS[index]}"
            )

    rows: list[dict[str, Any]] = []
    for index, (_, fields) in enumerate(records):
        rows.append({
            "sourceRowNumber": str(index + 1),
            "stateLabel": STATE_LABELS[index],
            "stateCode": None,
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
        })

    reported_totals = {
        "allocation": {
            "aay": total_fields[0],
            "phh": total_fields[1],
            "tideOver": total_fields[2],
            "total": total_fields[3],
        },
        "offtake": {
            "aay": total_fields[4],
            "phh": total_fields[5],
            "tideOver": total_fields[6],
            "total": total_fields[7],
        },
        "distribution": {
            "aay": total_fields[8],
            "phh": total_fields[9],
            "total": total_fields[10],
        },
    }

    return {
        "rows": rows,
        "reportedTotals": reported_totals,
        "qualityChecks": {
            "titleFound": True,
            "unitFound": True,
            "expectedRowCount": len(STATE_LABELS),
            "extractedRowCount": len(rows),
            "rowNumbersConsecutive": True,
            "sourceLabelOrderVerified": True,
            "numericFieldsPerStateRow": 11,
            "printedTotalFields": 11,
            "arithmetic": _arithmetic_checks(rows, reported_totals),
            "arithmeticDifferencesAreNotInterpreted": True,
            "layoutVisuallyReviewed": True,
            "numericValuesIndependentlyRekeyed": False,
            "manualReviewRequired": True,
        },
    }


def parse_historical_summary_text(page_text: str) -> dict[str, Any]:
    normalized = " ".join(page_text.split())
    if re.search(re.escape(EXPECTED_HISTORY_TITLE), normalized, re.I) is None:
        raise TableExtractionError("Expected historical allocation/offtake table title was not found.")
    if "in lakh tons" not in normalized.casefold():
        raise TableExtractionError("Expected historical table unit 'in lakh tons' was not found.")

    periods = [
        match.group(1)
        for line in page_text.splitlines()
        if (match := re.fullmatch(r"\s*(20\d{2}-\d{2})\s*", line)) is not None
    ]
    if len(periods) != len(HISTORY_PERIODS) or set(periods) != set(HISTORY_PERIODS):
        raise TableExtractionError("Historical table period labels are missing or duplicated.")

    source_rows: list[dict[str, str]] = []
    for line in page_text.splitlines():
        label_match = HISTORY_ROW_LABEL.match(line)
        if label_match is None:
            continue
        values = [match.group(0) for match in HISTORY_NUMBER.finditer(line)]
        if not values:
            continue
        if len(values) != 25:
            raise TableExtractionError(
                f"Expected 25 numeric fields in a historical row; found {len(values)}."
            )
        source_rows.append({
            "measure": label_match.group(1).casefold(),
            "marker": label_match.group(2),
            "riceTotal": values[-3],
            "wheatTotal": values[-2],
            "grandTotal": values[-1],
        })

    if len(source_rows) != len(HISTORY_PERIODS) * 2:
        raise TableExtractionError(
            f"Expected {len(HISTORY_PERIODS) * 2} historical measure rows; "
            f"found {len(source_rows)}."
        )

    rows: list[dict[str, str]] = []
    for index, period in enumerate(HISTORY_PERIODS):
        allocation = source_rows[index * 2]
        offtake = source_rows[index * 2 + 1]
        if allocation["measure"] != "allocation" or offtake["measure"] != "offtake":
            raise TableExtractionError(
                f"Allocation/offtake rows are out of order for {period}."
            )
        rows.append({
            "periodLabel": period,
            "allocationRice": allocation["riceTotal"],
            "allocationWheat": allocation["wheatTotal"],
            "allocationGrandTotal": allocation["grandTotal"],
            "allocationMarker": allocation["marker"],
            "offtakeRice": offtake["riceTotal"],
            "offtakeWheat": offtake["wheatTotal"],
            "offtakeGrandTotal": offtake["grandTotal"],
            "offtakeMarker": offtake["marker"],
        })

    footnote = next(
        (
            " ".join(line.split())
            for line in page_text.splitlines()
            if "During 2025-26 Offtake under TPDS & OWS" in line
        ),
        None,
    )
    if footnote is None:
        raise TableExtractionError("Expected historical offtake footnote was not found.")

    return {
        "title": EXPECTED_HISTORY_TITLE,
        "printedPage": 14,
        "pdfPage": 17,
        "unit": "lakh tons",
        "scope": "All-scheme table; source-reported rice, wheat, and Grand Total columns",
        "periodStatus": "conflicting",
        "rows": rows,
        "offtakeFootnote": footnote,
        "qualityChecks": {
            "titleFound": True,
            "unitFound": True,
            "expectedPeriodCount": len(HISTORY_PERIODS),
            "extractedPeriodCount": len(rows),
            "periodLabelsVerified": True,
            "periodLabelOrderingVisuallyReviewed": True,
            "numericFieldsPerMeasureRow": 25,
            "manualReviewRequired": True,
            "numericValuesIndependentlyRekeyed": False,
        },
    }


def _latest_source_report(staging_dir: Path) -> dict[str, Any]:
    reports = sorted(staging_dir.glob(f"may-2026-{EXPECTED_SHA256[:12]}-*.json"))
    for report_path in reversed(reports):
        report = json.loads(report_path.read_text(encoding="utf-8"))
        if report.get("file", {}).get("sha256") == EXPECTED_SHA256:
            return report
    raise FileNotFoundError(
        "No matching retrieval report found; run the DFPD PDF staging command first."
    )


def _write_once(path: Path, content: str) -> None:
    if path.exists():
        if path.read_text(encoding="utf-8") != content:
            raise FileExistsError(
                f"Existing staged extraction differs; preserved without overwrite: {path}"
            )
        return

    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, prefix=".state-table-", delete=False
    ) as temporary:
        temporary_path = Path(temporary.name)
        temporary.write(content)
    try:
        temporary_path.replace(path)
    finally:
        temporary_path.unlink(missing_ok=True)


def extract_page_text(pdftotext: str, page: int, pdf_path: Path) -> str:
    result = subprocess.run(
        [pdftotext, "-f", str(page), "-l", str(page), "-raw", str(pdf_path), "-"],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
    )
    return result.stdout


def extract_reviewed_tables(data_dir: Path) -> dict[str, Any]:
    raw_dir = data_dir / "raw"
    staging_dir = data_dir / "staging"
    pdf_path = raw_dir / f"may-2026-{EXPECTED_SHA256[:12]}.pdf"
    if not pdf_path.is_file():
        raise FileNotFoundError(
            "The reviewed May 2026 PDF is not staged; run the DFPD PDF staging command first."
        )
    digest = hashlib.sha256(pdf_path.read_bytes()).hexdigest()
    if digest != EXPECTED_SHA256:
        raise ValueError("The staged PDF checksum does not match the reviewed May 2026 edition.")

    pdftotext = shutil.which("pdftotext")
    if not pdftotext:
        raise RuntimeError("pdftotext is required to extract the reviewed table.")
    extracted = parse_state_table_text(extract_page_text(pdftotext, 18, pdf_path))
    historical_summary = parse_historical_summary_text(
        extract_page_text(pdftotext, 17, pdf_path)
    )
    source_report = _latest_source_report(staging_dir)
    retrieved_at = source_report.get("retrieved_at")
    if not isinstance(retrieved_at, str) or len(retrieved_at) < 10:
        raise ValueError("The matching retrieval report has no valid retrieval timestamp.")

    dataset = {
        "source": {
            "title": "Foodgrains Bulletin for May 2026",
            "edition": "May 2026",
            "url": source_report["source_url"],
            "sha256": EXPECTED_SHA256,
            "retrievedOn": retrieved_at[:10],
            "publicationDate": None,
            "pdfModifiedDate": source_report["file"]["modification_date"],
            "printedPage": 15,
            "pdfPage": 18,
            "unit": "thousand tons",
            "tablePeriodLabel": EXPECTED_TITLE,
            "contentsPeriodLabel": "2025-26",
            "periodStatus": "conflicting",
            "distributionDefinitionStatus": "unresolved",
            "reuseStatus": "unverified",
            "datasetStatus": "local review only; not for redistribution",
            "stateRowsInSource": len(STATE_LABELS),
            "extractedStateRows": len(extracted["rows"]),
        },
        "rows": extracted["rows"],
        "reportedTotals": extracted["reportedTotals"],
        "reportedAnnualSummary": historical_summary,
        "qualityChecks": extracted["qualityChecks"],
    }
    output_path = staging_dir / f"may-2026-source-tables-{EXPECTED_SHA256[:12]}.json"
    _write_once(
        output_path,
        json.dumps(dataset, ensure_ascii=False, indent=2) + "\n",
    )
    return {
        "output_path": str(output_path),
        "source_sha256": EXPECTED_SHA256,
        "rows_extracted": len(extracted["rows"]),
        "historical_periods_extracted": len(historical_summary["rows"]),
        "reported_totals_extracted": True,
        "manual_review_required": True,
        "quality_checks": extracted["qualityChecks"],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=os.environ.get("PDS_DATA_DIR", "data"))
    args = parser.parse_args(argv)

    try:
        report = extract_reviewed_tables(Path(args.data_dir))
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        print(f"Table extraction failed: {error}", file=sys.stderr)
        return 1

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

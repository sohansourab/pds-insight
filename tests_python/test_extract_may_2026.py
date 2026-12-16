import hashlib
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from scripts.poppler import resolve_pdftotext
from scripts.extract_may_2026_state_table import (
    TableExtractionError,
    extract_configured_editions,
    extract_edition,
    extract_page_text,
    load_editions,
    normalized_state_key,
    parse_numeric_fields,
    parse_state_table_text,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = REPO_ROOT / "config" / "editions.json"
EDITIONS = load_editions(CONFIG_PATH)
EDITION_BY_SLUG = {edition["slug"]: edition for edition in EDITIONS}


def _resolved_poppler() -> str | None:
    try:
        return resolve_pdftotext()
    except RuntimeError:
        return None


PDFTOTEXT = _resolved_poppler()


class NumericFieldTests(unittest.TestCase):
    def test_preserves_three_decimal_places(self):
        values = "31.796 122.352 1.839 155.987 31.796 122.352 3.678 157.826 28.887 116.162 145.049"
        self.assertEqual(parse_numeric_fields(values), values.split())

    def test_rejects_wrong_field_count_and_non_decimal_values(self):
        self.assertIsNone(parse_numeric_fields("1.000 2.000"))
        self.assertIsNone(parse_numeric_fields("not a numeric row"))

    def test_normalized_state_key_does_not_change_source_label(self):
        self.assertEqual(normalized_state_key("D&N Haveli and Daman & Diu"), "d and n haveli and daman and diu")
        self.assertEqual(normalized_state_key("Chhatisgarh"), "chhatisgarh")


class TableGuardTests(unittest.TestCase):
    def test_rejects_mismatched_title(self):
        edition = EDITION_BY_SLUG["may-2026"]
        with self.assertRaisesRegex(TableExtractionError, "title"):
            parse_state_table_text(
                "Not the reviewed table\nin thousand tons",
                "Not the reviewed table\nin thousand tons",
                edition,
                "monthly",
                18,
            )

    def test_rejects_mismatched_unit(self):
        edition = EDITION_BY_SLUG["may-2026"]
        title = "Offtake and Distribution of foodgrains for 2026-27 as against the allocation for the month of May, 2026 under NFSA"
        with self.assertRaisesRegex(TableExtractionError, "unit"):
            parse_state_table_text(title, title, edition, "monthly", 18)

    def test_rejects_missing_total_row(self):
        edition = EDITION_BY_SLUG["may-2026"]
        title = "Offtake and Distribution of foodgrains for 2026-27 as against the allocation for the month of May, 2026 under NFSA"
        with self.assertRaisesRegex(TableExtractionError, "Total row"):
            parse_state_table_text(
                f"{title}\nin thousand tons",
                f"{title}\nin thousand tons",
                edition,
                "monthly",
                18,
            )

    def test_extract_page_text_uses_argument_array_and_utf8(self):
        completed = subprocess.CompletedProcess(
            args=[], returncode=0, stdout="Andhra Pradesh – 31.796\n", stderr=""
        )
        with mock.patch(
            "scripts.extract_may_2026_state_table.subprocess.run",
            return_value=completed,
        ) as run:
            text = extract_page_text("pdftotext", 18, Path("bulletin.pdf"))

        self.assertIn("Andhra Pradesh", text)
        args, kwargs = run.call_args
        self.assertEqual(args[0], ["pdftotext", "-f", "18", "-l", "18", "-raw", "bulletin.pdf", "-"])
        self.assertNotIn("shell", kwargs)
        self.assertTrue(kwargs["capture_output"])
        self.assertTrue(kwargs["text"])
        self.assertEqual(kwargs["encoding"], "utf-8")
        self.assertEqual(kwargs["errors"], "replace")

    def test_layout_option_is_an_argument(self):
        completed = subprocess.CompletedProcess(args=[], returncode=0, stdout="", stderr="")
        with mock.patch(
            "scripts.extract_may_2026_state_table.subprocess.run",
            return_value=completed,
        ) as run:
            extract_page_text("pdftotext", 19, Path("bulletin.pdf"), layout=True)
        self.assertEqual(
            run.call_args.args[0],
            ["pdftotext", "-f", "19", "-l", "19", "-layout", "bulletin.pdf", "-"],
        )


class RealEditionIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pdftotext = PDFTOTEXT

    @unittest.skipUnless(
        PDFTOTEXT
        and all(
            (REPO_ROOT / "data" / "raw" / f"{edition['slug']}-{edition['sha256'][:12]}.pdf").is_file()
            for edition in EDITIONS
        ),
        "all five pinned local PDFs and Poppler pdftotext are required for source integration validation",
    )
    def test_extracts_all_five_monthly_and_cumulative_tables(self):
        reports = extract_configured_editions(REPO_ROOT / "data")
        self.assertEqual(len(reports), 5)
        self.assertEqual([report["edition"] for report in reports], [e["editionLabel"] for e in EDITIONS])
        for edition, report in zip(EDITIONS, reports):
            self.assertEqual(report["source_sha256"], edition["sha256"])
            self.assertEqual(report["monthly_rows"], 36)
            self.assertEqual(report["cumulative_rows"], 36)
            self.assertEqual(report["page_checks"]["monthly"]["printedTotalRows"], 1)
            self.assertEqual(report["page_checks"]["cumulative"]["printedTotalRows"], 1)
            self.assertEqual(report["page_checks"]["monthly"]["totalNumericColumns"], 11)
            self.assertEqual(report["page_checks"]["cumulative"]["totalNumericColumns"], 11)

    @unittest.skipUnless(
        PDFTOTEXT
        and (REPO_ROOT / "data" / "raw" / f"september-2026-{EDITION_BY_SLUG['september-2026']['sha256'][:12]}.pdf").is_file(),
        "the pinned September PDF and Poppler pdftotext are required for source integration validation",
    )
    def test_september_odisha_monthly_distribution_blanks_are_null(self):
        edition = EDITION_BY_SLUG["september-2026"]
        pdf_path = REPO_ROOT / "data" / "raw" / f"{edition['slug']}-{edition['sha256'][:12]}.pdf"
        raw = extract_page_text(self.pdftotext, edition["pdfPages"]["monthly"], pdf_path)
        layout = extract_page_text(self.pdftotext, edition["pdfPages"]["monthly"], pdf_path, layout=True)
        parsed = parse_state_table_text(raw, layout, edition, "monthly", edition["pdfPages"]["monthly"])
        odisha = next(row for row in parsed["rows"] if row["stateLabel"] == "Odisha")
        self.assertEqual(odisha["values"]["distribution"], {"aay": None, "phh": None, "total": "0.000"})
        self.assertEqual([issue["issueCode"] for issue in parsed["validationIssues"]], ["missing_cell", "missing_cell"])
        self.assertEqual([issue["beneficiaryCategory"] for issue in parsed["validationIssues"]], ["AAY", "PHH"])

    @unittest.skipUnless(
        (REPO_ROOT / "data" / "raw" / f"may-2026-{EDITION_BY_SLUG['may-2026']['sha256'][:12]}.pdf").is_file(),
        "the pinned May PDF is required for hash mismatch validation",
    )
    def test_hash_mismatch_fails_without_changing_pinned_value(self):
        edition = dict(EDITION_BY_SLUG["may-2026"])
        expected = "0" * 64
        edition["sha256"] = expected
        original = REPO_ROOT / "data" / "raw" / f"may-2026-{EDITION_BY_SLUG['may-2026']['sha256'][:12]}.pdf"
        with tempfile.TemporaryDirectory() as temporary:
            data_dir = Path(temporary)
            (data_dir / "raw").mkdir()
            altered_path = data_dir / "raw" / f"{edition['slug']}-{expected[:12]}.pdf"
            shutil.copyfile(original, altered_path)
            actual = hashlib.sha256(altered_path.read_bytes()).hexdigest()
            with self.assertRaisesRegex(ValueError, "Pinned SHA-256 mismatch") as raised:
                extract_edition(data_dir, edition)
        self.assertIn(expected, str(raised.exception))
        self.assertIn(actual, str(raised.exception))
        self.assertEqual(edition["sha256"], expected)


if __name__ == "__main__":
    unittest.main()

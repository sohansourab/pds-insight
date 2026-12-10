import shutil
import subprocess
import unittest
from pathlib import Path

from scripts.extract_may_2026_state_table import (
    EXPECTED_HISTORY_TITLE,
    EXPECTED_SHA256,
    EXPECTED_TITLE,
    TableExtractionError,
    parse_numeric_fields,
    parse_historical_summary_text,
    parse_state_table_text,
)


class NumericFieldTests(unittest.TestCase):
    def test_preserves_three_decimal_places(self):
        values = "31.796 122.352 1.839 155.987 31.796 122.352 3.678 157.826 28.887 116.162 145.049"
        self.assertEqual(
            parse_numeric_fields(values),
            values.split(),
        )

    def test_rejects_wrong_field_count_and_non_decimal_values(self):
        self.assertIsNone(parse_numeric_fields("1.000 2.000"))
        self.assertIsNone(parse_numeric_fields("not a numeric row"))


class TableGuardTests(unittest.TestCase):
    def test_rejects_mismatched_title(self):
        with self.assertRaisesRegex(TableExtractionError, "title"):
            parse_state_table_text("Not the reviewed table\nin thousand tons")

    def test_rejects_mismatched_unit(self):
        with self.assertRaisesRegex(TableExtractionError, "unit"):
            parse_state_table_text(f"{EXPECTED_TITLE}\nthousand tons")

    def test_rejects_wrong_state_row_count(self):
        total_row = "Total " + " ".join(["0.000"] * 11)
        with self.assertRaisesRegex(TableExtractionError, "Expected 36 State/UT rows"):
            parse_state_table_text(
                f"{EXPECTED_TITLE}\nin thousand tons\n{total_row}"
            )

    def test_rejects_missing_historical_rows(self):
        periods = "\n".join(("2023-24", "2024-25", "2025-26", "2026-27"))
        with self.assertRaisesRegex(TableExtractionError, "Expected 8 historical measure rows"):
            parse_historical_summary_text(
                f"{EXPECTED_HISTORY_TITLE}\n{periods}\n"
                "** During 2025-26 Offtake under TPDS & OWS period note"
            )

    @unittest.skipUnless(
        Path("data/raw").joinpath(f"may-2026-{EXPECTED_SHA256[:12]}.pdf").is_file()
        and shutil.which("pdftotext"),
        "the reviewed local PDF and pdftotext are required for source integration validation",
    )
    def test_parses_the_reviewed_pdf_page(self):
        pdf_path = Path("data/raw") / f"may-2026-{EXPECTED_SHA256[:12]}.pdf"
        result = subprocess.run(
            [
                shutil.which("pdftotext") or "pdftotext",
                "-f",
                "18",
                "-l",
                "18",
                "-raw",
                str(pdf_path),
                "-",
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=30,
        )
        parsed = parse_state_table_text(result.stdout)
        self.assertEqual(len(parsed["rows"]), 36)
        self.assertEqual(parsed["rows"][0]["sourceRowNumber"], "1")
        self.assertEqual(parsed["rows"][-1]["sourceRowNumber"], "36")
        self.assertEqual(parsed["qualityChecks"]["numericFieldsPerStateRow"], 11)

    @unittest.skipUnless(
        Path("data/raw").joinpath(f"may-2026-{EXPECTED_SHA256[:12]}.pdf").is_file()
        and shutil.which("pdftotext"),
        "the reviewed local PDF and pdftotext are required for source integration validation",
    )
    def test_parses_the_bulletins_prior_year_summary(self):
        pdf_path = Path("data/raw") / f"may-2026-{EXPECTED_SHA256[:12]}.pdf"
        result = subprocess.run(
            [
                shutil.which("pdftotext") or "pdftotext",
                "-f",
                "17",
                "-l",
                "17",
                "-raw",
                str(pdf_path),
                "-",
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=30,
        )
        parsed = parse_historical_summary_text(result.stdout)
        self.assertEqual(
            [row["periodLabel"] for row in parsed["rows"]],
            ["2023-24", "2024-25", "2025-26", "2026-27"],
        )
        self.assertEqual(parsed["rows"][0]["allocationGrandTotal"], "728.94")
        self.assertEqual(parsed["rows"][0]["offtakeGrandTotal"], "676.91")
        self.assertEqual(parsed["rows"][-1]["offtakeGrandTotal"], "108.63")
        self.assertEqual(parsed["periodStatus"], "conflicting")
        self.assertTrue(parsed["qualityChecks"]["manualReviewRequired"])


if __name__ == "__main__":
    unittest.main()

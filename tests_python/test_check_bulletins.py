import hashlib
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest import mock
from urllib.error import URLError

import scripts.check_bulletins as check

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "editions.json"


def _edition(label: str, period_month: str, source_url: str) -> dict:
    return {
        "editionLabel": label,
        "periodMonth": period_month,
        "sourceUrl": source_url,
        "sha256": "a" * 64,
        "bytes": 10,
    }


def _html(rows: list[tuple[str, str, str]]) -> str:
    body = "".join(
        f"""
        <tr>
          <td>{index}</td>
          <td style="text-align:left;">{title}</td>
          <td>{uploaded}</td>
          <td>
            <a href="{href}" target="_blank" download title="{title}">
              <img src="/public/images/pdf-icon.gif" alt="Pdf icon"> Download
            </a>
            <p class="pdf_format">Format : PDF</p>
          </td>
        </tr>
        """
        for index, (title, uploaded, href) in enumerate(rows, start=1)
    )
    return f"""
    <html><body><table id="dataTable">
      <thead><tr><th>S.No.</th><th>Title</th><th>Upload Date</th><th>Download</th></tr></thead>
      <tbody>{body}</tbody>
    </table></body></html>
    """


def _listing_url(edition: dict) -> str:
    return edition["sourceUrl"]


def _listing_rows_for_config() -> list[tuple[str, str, str]]:
    configured = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))["editions"]
    rows = [
        (
            f"{edition['editionLabel']} (title)",
            "16 Oct 2026",
            _listing_url(edition),
        )
        for edition in reversed(configured)
    ]
    rows.append(
        (
            "April, 2026",
            "14 May 2026",
            "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/"
            "old_Foodgrains%20Bulletin%20for%20April,%202026.pdf",
        )
    )
    return rows


class ListingParserTests(unittest.TestCase):
    def test_parses_messy_titles_dates_and_relative_links(self):
        html = _html(
            [
                (
                    "October, 2026",
                    "13 Nov 2026",
                    "/WriteReadData/FoodBulletinUploadDocuments/"
                    "abc_Food Bulletin For October, 2026.pdf",
                ),
                (
                    "June , 2025",
                    "14 Aug 2025",
                    "/WriteReadData/FoodBulletinUploadDocuments/"
                    "def_foodgrains bulletin for June, 2025.pdf",
                ),
                (
                    "May 2015 (Corrigendum)",
                    "24 Nov 2023",
                    "/WriteReadData/FoodBulletinUploadDocuments/"
                    "ghi_may_2015corrigendum.pdf",
                ),
            ]
        )
        entries = check.parse_listing(html)
        self.assertEqual(
            [(entry.label, entry.period_month) for entry in entries],
            [("October 2026", "2026-10"), ("June 2025", "2025-06"), ("May 2015", "2015-05")],
        )
        self.assertEqual(entries[0].upload_date, "13 Nov 2026")
        self.assertEqual(
            entries[0].url,
            "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/"
            "abc_Food%20Bulletin%20For%20October%2C%202026.pdf",
        )

    def test_rejects_header_only_or_changed_table(self):
        with self.assertRaisesRegex(ValueError, "no bulletin rows"):
            check.parse_listing(_html([]))
        with self.assertRaisesRegex(ValueError, "3 cells"):
            check.parse_listing("<table><tr><td>1</td><td>May 2026</td><td>download</td></tr></table>")

    def test_rejects_unrecognized_title_or_unsafe_link(self):
        with self.assertRaisesRegex(ValueError, "Unrecognized DFPD listing"):
            check.parse_listing(
                _html(
                    [
                        (
                            "Special issue",
                            "1 Jan 2026",
                            "/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
                        )
                    ]
                )
            )
        with self.assertRaisesRegex(ValueError, "approved DFPD bulletin directory"):
            check.parse_listing(
                _html(
                    [
                        (
                            "May, 2026",
                            "1 Jun 2026",
                            "https://example.com/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
                        )
                    ]
                )
            )


class ListingRetryTests(unittest.TestCase):
    def test_retries_network_errors_up_to_three_attempts(self):
        with mock.patch.object(
            check,
            "_fetch_listing_once",
            side_effect=[URLError("offline"), TimeoutError("slow"), "<html>ok</html>"],
        ) as fetch, mock.patch.object(check.time, "sleep") as sleep:
            self.assertEqual(check.fetch_listing_with_retries(), "<html>ok</html>")
        self.assertEqual(fetch.call_count, 3)
        self.assertEqual(sleep.call_args_list, [mock.call(1), mock.call(2)])

    def test_unreachable_listing_fails_after_three_attempts(self):
        with mock.patch.object(
            check, "_fetch_listing_once", side_effect=URLError("offline")
        ) as fetch, mock.patch.object(check.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "failed after 3 attempts"):
                check.fetch_listing_with_retries()
        self.assertEqual(fetch.call_count, 3)

    def test_non_network_listing_failure_is_not_retried(self):
        with mock.patch.object(
            check,
            "_fetch_listing_once",
            side_effect=RuntimeError("Unexpected HTTP status from DFPD listing: 404"),
        ) as fetch:
            with self.assertRaisesRegex(RuntimeError, "HTTP status"):
                check.fetch_listing_with_retries()
        self.assertEqual(fetch.call_count, 1)


class PinnedEditionCheckTests(unittest.TestCase):
    def test_matching_download_is_verified_without_retry_loop(self):
        content = b"%PDF-valid-pinned-content"
        edition = {
            "editionLabel": "May 2026",
            "periodMonth": "2026-05",
            "sourceUrl": "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
            "sha256": hashlib.sha256(content).hexdigest(),
            "bytes": len(content),
        }
        success = (content, 200, {}, edition["sourceUrl"])
        with mock.patch.object(
            check, "download_bulletin_with_retries", return_value=success
        ) as download:
            ok, message = check.check_pinned_edition(edition)
        self.assertTrue(ok)
        self.assertIn("re-downloaded and verified", message)
        self.assertEqual(download.call_count, 1)

    def test_hash_and_size_mismatches_fail_without_retry(self):
        content = b"%PDF-wrong-content"
        edition = {
            "editionLabel": "May 2026",
            "periodMonth": "2026-05",
            "sourceUrl": "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
            "sha256": "a" * 64,
            "bytes": len(content),
        }
        success = (content, 200, {}, edition["sourceUrl"])
        with mock.patch.object(
            check, "download_bulletin_with_retries", return_value=success
        ) as download:
            ok, message = check.check_pinned_edition(edition)
        self.assertFalse(ok)
        self.assertIn("Pinned SHA-256 mismatch", message)
        self.assertEqual(download.call_count, 1)

        edition["bytes"] = len(content) + 1
        with mock.patch.object(
            check, "download_bulletin_with_retries", return_value=success
        ) as download:
            ok, message = check.check_pinned_edition(edition)
        self.assertFalse(ok)
        self.assertIn("Pinned size mismatch", message)
        self.assertEqual(download.call_count, 1)

    def test_download_failure_is_reported_as_failed_edition(self):
        edition = {
            "editionLabel": "May 2026",
            "periodMonth": "2026-05",
            "sourceUrl": "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
            "sha256": "a" * 64,
            "bytes": 10,
        }
        with mock.patch.object(
            check,
            "download_bulletin_with_retries",
            side_effect=RuntimeError("DFPD download failed after 3 attempts"),
        ):
            ok, message = check.check_pinned_edition(edition)
        self.assertFalse(ok)
        self.assertIn("failed after 3 attempts", message)


class ConfigAndListingEvaluationTests(unittest.TestCase):
    def test_loads_five_pinned_editions_from_repository_config(self):
        editions = check.load_editions(CONFIG_PATH)
        self.assertEqual(len(editions), 5)
        self.assertEqual(
            [edition["periodMonth"] for edition in editions],
            ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09"],
        )

    def test_rejects_incomplete_config(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "editions.json"
            path.write_text(
                json.dumps({"editions": [{"editionLabel": "May 2026"}]}),
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "missing: periodMonth"):
                check.load_editions(path)

    def test_matching_listing_has_no_failures(self):
        editions = check.load_editions(CONFIG_PATH)
        entries = check.parse_listing(_html(_listing_rows_for_config()))
        failures, summary = check.evaluate_listing(editions, entries)
        self.assertEqual(failures, [])
        joined = "\n".join(summary)
        self.assertIn("5 configured editions checked", joined)
        self.assertIn("0 newer edition(s) not in config", joined)
        self.assertIn("1 older unconfigured edition(s) ignored", joined)

    def test_new_unconfigured_edition_is_reported_and_fails(self):
        editions = check.load_editions(CONFIG_PATH)
        rows = [
            (
                "October, 2026",
                "13 Nov 2026",
                "/WriteReadData/FoodBulletinUploadDocuments/"
                "new_Food Bulletin For October, 2026.pdf",
            ),
            *_listing_rows_for_config(),
        ]
        entries = check.parse_listing(_html(rows))
        failures, summary = check.evaluate_listing(editions, entries)
        self.assertTrue(
            any("New DFPD edition not in config: October 2026" in item for item in failures),
            failures,
        )
        self.assertIn("1 newer edition(s) not in config", "\n".join(summary))
        self.assertIn(
            "Unconfigured newer edition: October 2026 | uploaded 13 Nov 2026 |",
            "\n".join(summary),
        )

    def test_changed_url_missing_edition_and_extra_entry_are_reported(self):
        edition = _edition(
            "May 2026",
            "2026-05",
            "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/"
            "pinned%20May,%202026.pdf",
        )
        changed = check.parse_listing(
            _html(
                [
                    (
                        "May, 2026",
                        "1 Jun 2026",
                        "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/"
                        "changed%20May,%202026.pdf",
                    )
                ]
            )
        )
        failures, _ = check.evaluate_listing([edition], changed)
        self.assertTrue(any("Listing URL mismatch" in item for item in failures))
        self.assertTrue(any("Additional DFPD listing entry" in item for item in failures))

        missing = check.parse_listing(
            _html(
                [
                    (
                        "April, 2026",
                        "1 May 2026",
                        "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
                    )
                ]
            )
        )
        failures, _ = check.evaluate_listing([edition], missing)
        self.assertTrue(any("is absent from the DFPD listing" in item for item in failures))


class CheckCliTests(unittest.TestCase):
    def test_cli_passes_when_pinned_and_listing_match(self):
        editions = check.load_editions(CONFIG_PATH)
        listing_html = _html(_listing_rows_for_config())
        stdout = StringIO()
        with mock.patch.object(check, "load_editions", return_value=editions), \
                mock.patch.object(
                    check, "check_pinned_edition", return_value=(True, "May 2026: verified")
                ) as pinned, \
                mock.patch.object(check, "fetch_listing_with_retries", return_value=listing_html), \
                redirect_stdout(stdout):
            exit_code = check.main([])
        self.assertEqual(exit_code, 0)
        self.assertEqual(pinned.call_count, 5)
        self.assertIn("Bulletin check passed", stdout.getvalue())

    def test_cli_fails_for_new_edition_after_checking_pinned_editions(self):
        editions = check.load_editions(CONFIG_PATH)
        rows = [
            (
                "October, 2026",
                "13 Nov 2026",
                "/WriteReadData/FoodBulletinUploadDocuments/new_Oct.pdf",
            ),
            *_listing_rows_for_config(),
        ]
        stdout = StringIO()
        with mock.patch.object(check, "load_editions", return_value=editions), \
                mock.patch.object(
                    check, "check_pinned_edition", return_value=(True, "May 2026: verified")
                ) as pinned, \
                mock.patch.object(check, "fetch_listing_with_retries", return_value=_html(rows)), \
                redirect_stdout(stdout):
            exit_code = check.main([])
        self.assertEqual(exit_code, 1)
        self.assertEqual(pinned.call_count, 5)
        output = stdout.getvalue()
        self.assertIn("New DFPD edition not in config: October 2026", output)
        self.assertIn("Bulletin check failed", output)

    def test_cli_fails_for_invalid_config(self):
        stderr = StringIO()
        with redirect_stderr(stderr):
            exit_code = check.main(["--config", "does-not-exist.json"])
        self.assertEqual(exit_code, 1)
        self.assertIn("Bulletin check failed", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()

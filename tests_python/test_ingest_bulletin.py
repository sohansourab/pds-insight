import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import URLError

from scripts.ingest_bulletin import (
    download_bulletin_with_retries,
    read_verified_cached_pdf,
    retrieve_bulletin,
    safe_slug,
    validate_source_url,
    verify_pinned_pdf,
)


class SourceUrlTests(unittest.TestCase):
    def test_accepts_configured_official_bulletin_pdf(self):
        validate_source_url(
            "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/"
            "edition.pdf"
        )

    def test_rejects_non_https_or_other_hosts(self):
        for url in (
            "http://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
            "https://example.com/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
            "https://dfpd.gov.in/other/a.pdf",
            "https://user@dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                validate_source_url(url)

    def test_rejects_query_strings_and_path_traversal(self):
        for url in (
            "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf?x=1",
            "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/%2e%2e/a.pdf",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                validate_source_url(url)

    def test_slug_is_safe_for_file_names(self):
        self.assertEqual(safe_slug("May 2026"), "may-2026")
        with self.assertRaises(ValueError):
            safe_slug("///")

    def test_pinned_hash_mismatch_fails_without_adapting_expected_value(self):
        expected = "a" * 64
        actual = "b" * 64
        with self.assertRaisesRegex(ValueError, "Pinned SHA-256 mismatch") as raised:
            verify_pinned_pdf("May 2026", actual, 123, expected, 123)
        self.assertIn(expected, str(raised.exception))
        self.assertIn(actual, str(raised.exception))

    def test_pinned_size_mismatch_fails_before_staging(self):
        with self.assertRaisesRegex(ValueError, "Pinned size mismatch"):
            verify_pinned_pdf("May 2026", "a" * 64, 124, "a" * 64, 123)


class DownloadRetryTests(unittest.TestCase):
    def test_retries_network_errors_up_to_three_attempts(self):
        retryable = URLError("temporary network failure")
        success = (b"%PDF-ok", 200, {}, "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf")
        with mock.patch(
            "scripts.ingest_bulletin._download_bulletin",
            side_effect=[retryable, retryable, success],
        ) as download, mock.patch("scripts.ingest_bulletin.time.sleep"):
            self.assertEqual(
                download_bulletin_with_retries(
                    "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf"
                ),
                success,
            )
        self.assertEqual(download.call_count, 3)

    def test_unreachable_source_fails_loudly_after_three_attempts(self):
        with mock.patch(
            "scripts.ingest_bulletin._download_bulletin",
            side_effect=URLError("offline"),
        ) as download, mock.patch("scripts.ingest_bulletin.time.sleep"):
            with self.assertRaisesRegex(RuntimeError, "failed after 3 attempts"):
                download_bulletin_with_retries(
                    "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf"
                )
        self.assertEqual(download.call_count, 3)

    def test_hash_mismatch_is_not_retried(self):
        expected = "a" * 64
        with tempfile.TemporaryDirectory() as temporary, \
                mock.patch(
                    "scripts.ingest_bulletin._download_bulletin",
                    return_value=(
                        b"%PDF-wrong",
                        200,
                        {},
                        "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
                    ),
                ) as download, \
                mock.patch(
                    "scripts.ingest_bulletin.verify_pinned_pdf",
                    side_effect=ValueError("Pinned SHA-256 mismatch"),
                ):
            with self.assertRaisesRegex(ValueError, "Pinned SHA-256 mismatch"):
                retrieve_bulletin(
                    "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/a.pdf",
                    "May 2026",
                    Path(temporary),
                    expected,
                    10,
                )
        self.assertEqual(download.call_count, 1)

    def test_cached_pdf_is_reused_only_when_pinned_hash_matches(self):
        content = b"%PDF-cached"
        digest = hashlib.sha256(content).hexdigest()
        with tempfile.TemporaryDirectory() as temporary:
            data_dir = Path(temporary)
            (data_dir / "raw").mkdir()
            (data_dir / "raw" / f"may-2026-{digest[:12]}.pdf").write_bytes(content)
            self.assertEqual(
                read_verified_cached_pdf(
                    data_dir, "May 2026", digest, len(content)
                ),
                content,
            )
            (data_dir / "raw" / f"may-2026-{'b' * 12}.pdf").write_bytes(content)
            with self.assertRaisesRegex(ValueError, "Cached PDF.*failed verification"):
                read_verified_cached_pdf(
                    data_dir, "May 2026", "b" * 64, len(content)
                )


if __name__ == "__main__":
    unittest.main()

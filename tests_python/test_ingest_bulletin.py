import unittest

from scripts.ingest_bulletin import safe_slug, validate_source_url, verify_pinned_pdf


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


if __name__ == "__main__":
    unittest.main()

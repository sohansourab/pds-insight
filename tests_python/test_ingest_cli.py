import json
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest import mock

import scripts.ingest_bulletin as ingest

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "editions.json"


class IngestCliTests(unittest.TestCase):
    def test_all_configured_ignores_environment_url(self):
        with mock.patch.dict(
            "os.environ", {"PDS_BULLETIN_URL": "https://dfpd.gov.in/ignored.pdf"}
        ), mock.patch.object(ingest, "load_repo_env"), mock.patch.object(
            ingest, "retrieve_bulletin", return_value={"ok": True}
        ) as retrieve, redirect_stdout(StringIO()):
            self.assertEqual(ingest.main(["--all-configured"]), 0)
        configured = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))["editions"]
        self.assertEqual(retrieve.call_count, len(configured))

    def test_explicit_url_with_all_configured_is_rejected(self):
        stderr = StringIO()
        with mock.patch.object(ingest, "load_repo_env"), mock.patch.object(
            ingest, "retrieve_bulletin"
        ) as retrieve, redirect_stderr(stderr):
            exit_code = ingest.main(
                ["--all-configured", "--url", "https://dfpd.gov.in/x.pdf"]
            )
        self.assertEqual(exit_code, 1)
        self.assertIn("Do not pass --url with --all-configured.", stderr.getvalue())
        retrieve.assert_not_called()

    def test_single_edition_uses_environment_url(self):
        first = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))["editions"][0]
        with mock.patch.dict(
            "os.environ",
            {
                "PDS_BULLETIN_URL": first["sourceUrl"],
                "PDS_BULLETIN_EDITION": first["editionLabel"],
            },
        ), mock.patch.object(ingest, "load_repo_env"), mock.patch.object(
            ingest, "retrieve_bulletin", return_value={"ok": True}
        ) as retrieve, redirect_stdout(StringIO()):
            self.assertEqual(ingest.main([]), 0)
        self.assertEqual(retrieve.call_args.args[0], first["sourceUrl"])


if __name__ == "__main__":
    unittest.main()

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from scripts.env_file import load_repo_env, parse_env_file


class EnvFileTests(unittest.TestCase):
    def test_parses_comments_quotes_and_values_with_spaces(self):
        parsed = parse_env_file(
            "# comment\nA=1\nexport B='two words'\nC=\"three\"\n\nD=May 2026\nNO_SEPARATOR\n"
        )
        self.assertEqual(
            parsed,
            {"A": "1", "B": "two words", "C": "three", "D": "May 2026"},
        )

    def test_load_does_not_override_existing_environment(self):
        with tempfile.TemporaryDirectory() as temporary:
            (Path(temporary) / ".env").write_text(
                "PDS_TEST_VALUE=from-file\nPDS_TEST_OTHER=file\n", encoding="utf-8"
            )
            with mock.patch.dict(os.environ, {"PDS_TEST_VALUE": "from-env"}, clear=True):
                load_repo_env(Path(temporary))
                self.assertEqual(os.environ["PDS_TEST_VALUE"], "from-env")
                self.assertEqual(os.environ["PDS_TEST_OTHER"], "file")

    def test_missing_file_is_ignored(self):
        with tempfile.TemporaryDirectory() as temporary:
            with mock.patch.dict(os.environ, {}, clear=True):
                load_repo_env(Path(temporary))
                self.assertEqual(os.environ, {})


if __name__ == "__main__":
    unittest.main()

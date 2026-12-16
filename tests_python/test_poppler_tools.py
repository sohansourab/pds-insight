import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from scripts.poppler import resolve_pdfinfo, resolve_pdftotext

XPDF_VERSION = "pdftotext version 4.06 [www.xpdfreader.com]"
POPPLER_VERSION = "pdftotext version 26.09.0\nCopyright The Poppler Developers"


class PopplerToolResolutionTests(unittest.TestCase):
    def test_uses_poppler_bin_before_path(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            tool = directory / "pdftotext"
            tool.touch()
            with mock.patch.dict(os.environ, {"POPPLER_BIN": str(directory)}, clear=True), \
                    mock.patch("scripts.poppler._version_output", return_value=POPPLER_VERSION):
                self.assertEqual(resolve_pdftotext(), str(tool))

    def test_rejects_xpdf_in_poppler_bin(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            tool = directory / "pdftotext"
            tool.touch()
            with mock.patch.dict(os.environ, {"POPPLER_BIN": str(directory)}, clear=True), \
                    mock.patch("scripts.poppler._version_output", return_value=XPDF_VERSION):
                with self.assertRaisesRegex(RuntimeError, "Xpdf is not supported"):
                    resolve_pdftotext()

    def test_missing_poppler_bin_tool_is_clear(self):
        with tempfile.TemporaryDirectory() as temporary:
            with mock.patch.dict(
                os.environ, {"POPPLER_BIN": temporary}, clear=True
            ):
                with self.assertRaisesRegex(RuntimeError, "was not found there"):
                    resolve_pdftotext()

    def test_skips_xpdf_on_path_and_finds_poppler(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            xpdf_dir = root / "xpdf"
            poppler_dir = root / "poppler"
            xpdf_dir.mkdir()
            poppler_dir.mkdir()
            (xpdf_dir / "pdftotext").touch()
            (poppler_dir / "pdftotext").touch()
            path = os.pathsep.join((str(xpdf_dir), str(poppler_dir)))

            def version(tool: Path) -> str:
                return XPDF_VERSION if "xpdf" in str(tool) else POPPLER_VERSION

            with mock.patch.dict(os.environ, {"PATH": path}, clear=True), \
                    mock.patch("scripts.poppler._version_output", side_effect=version):
                self.assertEqual(
                    resolve_pdftotext(), str(poppler_dir / "pdftotext")
                )

    def test_only_xpdf_on_path_fails_loudly(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            tool = directory / "pdftotext"
            tool.touch()
            with mock.patch.dict(os.environ, {"PATH": str(directory)}, clear=True), \
                    mock.patch("scripts.poppler._version_output", return_value=XPDF_VERSION):
                with self.assertRaisesRegex(RuntimeError, "Git for Windows ships Xpdf"):
                    resolve_pdftotext()

    def test_resolves_pdfinfo_from_same_poppler_bin(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            tool = directory / "pdfinfo"
            tool.touch()
            with mock.patch.dict(os.environ, {"POPPLER_BIN": str(directory)}, clear=True), \
                    mock.patch(
                        "scripts.poppler._version_output",
                        return_value="pdfinfo version 26.09.0\nCopyright The Poppler Developers",
                    ):
                self.assertEqual(resolve_pdfinfo(), str(tool))


if __name__ == "__main__":
    unittest.main()

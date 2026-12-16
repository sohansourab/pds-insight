"""Resolve Poppler PDF tools deterministically.

Git for Windows ships Xpdf's ``pdftotext``, whose layout output is not
compatible with the pinned-table parser. Prefer ``POPPLER_BIN`` when set, then
scan PATH and reject any candidate whose version output does not identify
Poppler.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

POPPLER_MARKER = "Poppler"


def _version_output(tool: Path) -> str:
    try:
        result = subprocess.run(
            [str(tool), "-v"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=10,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return f"{result.stdout}\n{result.stderr}"


def _is_poppler(tool: Path) -> bool:
    return POPPLER_MARKER in _version_output(tool)


def _candidate_in_directory(directory: Path, name: str) -> Path | None:
    for filename in (name, f"{name}.exe"):
        candidate = directory / filename
        if candidate.is_file():
            return candidate
    return None


def _path_candidates(name: str) -> list[Path]:
    candidates: list[Path] = []
    seen: set[str] = set()
    for directory in os.environ.get("PATH", "").split(os.pathsep):
        if not directory:
            continue
        candidate = _candidate_in_directory(Path(directory), name)
        if candidate is None:
            continue
        key = str(candidate).casefold()
        if key not in seen:
            seen.add(key)
            candidates.append(candidate)
    return candidates


def resolve_poppler_tool(name: str) -> str:
    """Return a verified Poppler tool path and reject Xpdf or missing tools."""
    configured = os.environ.get("POPPLER_BIN")
    if configured:
        configured_path = Path(configured)
        search_directory = (
            configured_path.parent if configured_path.is_file() else configured_path
        )
        candidate = (
            configured_path
            if configured_path.is_file()
            and configured_path.name.casefold() in (name, f"{name}.exe")
            else _candidate_in_directory(search_directory, name)
        )
        if candidate is None:
            raise RuntimeError(
                f"POPPLER_BIN is set to {configured_path}, but {name} was not found there. "
                "Point POPPLER_BIN at the Poppler bin directory."
            )
        if not _is_poppler(candidate):
            raise RuntimeError(
                f"POPPLER_BIN resolves {name} to {candidate}, but its -v output does not "
                "identify Poppler. Xpdf is not supported; install poppler-utils or fix "
                "POPPLER_BIN."
            )
        return str(candidate)

    rejected: list[Path] = []
    for candidate in _path_candidates(name):
        if _is_poppler(candidate):
            return str(candidate)
        rejected.append(candidate)

    if rejected:
        paths = ", ".join(str(path) for path in rejected)
        raise RuntimeError(
            f"No Poppler {name} found on PATH; rejected non-Poppler candidate(s): {paths}. "
            "Git for Windows ships Xpdf, which is not supported. Install poppler-utils or "
            "set POPPLER_BIN to the Poppler bin directory."
        )
    raise RuntimeError(
        f"Poppler {name} was not found on PATH. Install poppler-utils or set POPPLER_BIN "
        "to the Poppler bin directory."
    )


def resolve_pdftotext() -> str:
    return resolve_poppler_tool("pdftotext")


def resolve_pdfinfo() -> str:
    return resolve_poppler_tool("pdfinfo")

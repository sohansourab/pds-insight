"""Load repository-root ``.env`` values for the Python CLI scripts.

Node scripts already read ``.env`` through ``process.loadEnvFile``. The Python
scripts share the same settings (``PDS_DATA_DIR``, ``POPPLER_BIN``,
``PDS_BULLETIN_EDITION``, ``PDS_BULLETIN_URL``), so they read the same file.
Existing environment variables always win over values in ``.env``.
"""

from __future__ import annotations

import os
from pathlib import Path

REPOSITORY_ROOT = Path(__file__).resolve().parents[1]


def parse_env_file(text: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export "):].lstrip()
        key, separator, value = line.partition("=")
        if not separator:
            continue
        key = key.strip()
        if not key:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        values[key] = value
    return values


def load_repo_env(root: Path | None = None) -> None:
    env_path = (root or REPOSITORY_ROOT) / ".env"
    if not env_path.is_file():
        return
    for key, value in parse_env_file(env_path.read_text(encoding="utf-8")).items():
        os.environ.setdefault(key, value)

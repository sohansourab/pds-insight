#!/usr/bin/env python3
"""Retrieve an approved DFPD bulletin and stage it for manual review."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import unquote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ALLOWED_HOST = "dfpd.gov.in"
ALLOWED_PATH = "/WriteReadData/FoodBulletinUploadDocuments/"
MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024
DOWNLOAD_TIMEOUT_SECONDS = 30


def validate_source_url(url: str) -> None:
    parsed = urlsplit(url)
    path = unquote(parsed.path)
    if (
        parsed.scheme != "https"
        or parsed.hostname != ALLOWED_HOST
        or parsed.port not in (None, 443)
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
        or not path.startswith(ALLOWED_PATH)
        or ".." in Path(path).parts
        or not path.lower().endswith(".pdf")
    ):
        raise ValueError(
            "Source URL must be an HTTPS PDF under the approved DFPD bulletin directory."
        )


class DFPDRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        validate_source_url(new_url)
        return super().redirect_request(
            request, response, code, message, headers, new_url
        )


def safe_slug(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    if not slug:
        raise ValueError("Edition label must contain letters or digits.")
    return slug[:60]


def parse_pdf_info(pdf_path: Path) -> dict[str, str | None]:
    pdfinfo = shutil.which("pdfinfo")
    if not pdfinfo:
        raise RuntimeError("pdfinfo is required to record PDF page/version metadata.")
    result = subprocess.run(
        [pdfinfo, str(pdf_path)],
        check=True,
        capture_output=True,
        text=True,
        timeout=15,
    )
    values: dict[str, str] = {}
    for line in result.stdout.splitlines():
        key, separator, value = line.partition(":")
        if separator:
            values[key.strip()] = value.strip()
    return {
        "page_count": values.get("Pages"),
        "creation_date": values.get("CreationDate"),
        "modification_date": values.get("ModDate"),
    }


def retrieve_bulletin(url: str, edition: str, data_dir: Path) -> dict[str, Any]:
    validate_source_url(url)
    request = Request(
        url,
        headers={"User-Agent": "PDS-Insight/0.1 (official source retrieval)"},
    )
    opener = build_opener(DFPDRedirectHandler())
    with opener.open(request, timeout=DOWNLOAD_TIMEOUT_SECONDS) as response:
        status = response.status
        headers = response.headers
        if status != 200:
            raise RuntimeError(f"Unexpected HTTP status: {status}")
        content_length = headers.get("Content-Length")
        if content_length and int(content_length) > MAX_DOWNLOAD_BYTES:
            raise ValueError("PDF exceeds the configured 20 MiB size limit.")
        content = response.read(MAX_DOWNLOAD_BYTES + 1)
        if len(content) > MAX_DOWNLOAD_BYTES:
            raise ValueError("PDF exceeds the configured 20 MiB size limit.")
        final_url = response.geturl()
        validate_source_url(final_url)
    retrieved_at = datetime.now(timezone.utc)

    if not content.startswith(b"%PDF-"):
        raise ValueError("Response did not contain a PDF file.")

    digest = hashlib.sha256(content).hexdigest()
    slug = safe_slug(edition)
    raw_dir = data_dir / "raw"
    staging_dir = data_dir / "staging"
    raw_dir.mkdir(parents=True, exist_ok=True)
    staging_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = raw_dir / f"{slug}-{digest[:12]}.pdf"
    text_path = staging_dir / f"{slug}-{digest[:12]}.txt"
    run_timestamp = retrieved_at.strftime("%Y%m%dT%H%M%S%fZ")
    report_path = staging_dir / f"{slug}-{digest[:12]}-{run_timestamp}.json"

    if pdf_path.exists():
        if hashlib.sha256(pdf_path.read_bytes()).hexdigest() != digest:
            raise RuntimeError("Existing checksum-named source file failed verification.")
    else:
        with tempfile.NamedTemporaryFile(
            dir=raw_dir, prefix=f".{slug}-", suffix=".part", delete=False
        ) as temporary_pdf:
            temporary_pdf_path = Path(temporary_pdf.name)
            temporary_pdf.write(content)
        try:
            if hashlib.sha256(temporary_pdf_path.read_bytes()).hexdigest() != digest:
                raise RuntimeError("Downloaded source failed checksum verification.")
            temporary_pdf_path.replace(pdf_path)
        finally:
            temporary_pdf_path.unlink(missing_ok=True)

    pdf_metadata = parse_pdf_info(pdf_path)
    pdftotext = shutil.which("pdftotext")
    if not pdftotext:
        raise RuntimeError("pdftotext is required to stage bulletin text.")
    extracted = subprocess.run(
        [pdftotext, "-layout", str(pdf_path), str(text_path)],
        check=True,
        capture_output=True,
        text=True,
        timeout=60,
    )
    del extracted
    if not text_path.is_file() or text_path.stat().st_size == 0:
        raise RuntimeError("PDF text extraction produced an empty file.")

    report = {
        "edition": edition,
        "source_url": final_url,
        "retrieved_at": retrieved_at.isoformat(),
        "http": {
            "status": status,
            "content_type": headers.get("Content-Type"),
            "content_length": headers.get("Content-Length"),
            "etag": headers.get("ETag"),
            "last_modified": headers.get("Last-Modified"),
        },
        "file": {
            "path": str(pdf_path),
            "bytes": len(content),
            "sha256": digest,
            **pdf_metadata,
        },
        "text": {
            "path": str(text_path),
            "bytes": text_path.stat().st_size,
            "extraction_method": "pdftotext -layout",
        },
        "records_created": 0,
        "manual_review_required": True,
        "warnings": [
            "The bulletin period labels require human reconciliation.",
            "The State/UT Distribution definition is unresolved.",
            "Reuse terms are unverified; this process does not authorize redistribution.",
            "Text extraction is not validated structured table extraction.",
        ],
    }
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=os.environ.get("PDS_BULLETIN_URL"))
    parser.add_argument(
        "--edition", default=os.environ.get("PDS_BULLETIN_EDITION", "May 2026")
    )
    parser.add_argument(
        "--data-dir", default=os.environ.get("PDS_DATA_DIR", "data")
    )
    args = parser.parse_args(argv)
    if not args.url:
        parser.error("Provide --url or set PDS_BULLETIN_URL.")

    try:
        report = retrieve_bulletin(args.url, args.edition, Path(args.data_dir))
    except (OSError, RuntimeError, URLError, ValueError, subprocess.SubprocessError) as error:
        print(f"Ingestion failed: {error}", file=sys.stderr)
        return 1

    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

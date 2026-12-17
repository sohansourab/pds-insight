#!/usr/bin/env python3
"""Retrieve an approved DFPD bulletin and stage it for manual review."""

from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import os
import re
import ssl
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import unquote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
if str(REPOSITORY_ROOT) not in sys.path:
    sys.path.insert(0, str(REPOSITORY_ROOT))

from scripts.env_file import load_repo_env  # noqa: E402
from scripts.poppler import resolve_pdfinfo, resolve_pdftotext  # noqa: E402

ALLOWED_HOST = "dfpd.gov.in"
ALLOWED_PATH = "/WriteReadData/FoodBulletinUploadDocuments/"
MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024
DOWNLOAD_TIMEOUT_SECONDS = 30
DOWNLOAD_ATTEMPTS = 3
RETRYABLE_NETWORK_ERRORS = (
    URLError,
    TimeoutError,
    ConnectionError,
    ssl.SSLError,
    http.client.HTTPException,
)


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
    pdfinfo = resolve_pdfinfo()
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


def verify_pinned_pdf(
    edition: str,
    actual_sha256: str,
    actual_bytes: int,
    expected_sha256: str,
    expected_bytes: int,
) -> None:
    if actual_bytes != expected_bytes:
        raise ValueError(
            f"Pinned size mismatch for {edition}: expected {expected_bytes} bytes, "
            f"found {actual_bytes}; refusing to stage the edition."
        )
    if actual_sha256 != expected_sha256:
        raise ValueError(
            f"Pinned SHA-256 mismatch for {edition}: expected {expected_sha256}, "
            f"found {actual_sha256}; refusing to stage the edition. "
            "The pinned value was not changed."
        )


def _download_bulletin(
    url: str,
) -> tuple[bytes, int, Any, str]:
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
    return content, status, headers, final_url


def download_bulletin_with_retries(url: str) -> tuple[bytes, int, Any, str]:
    last_error: BaseException | None = None
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        try:
            return _download_bulletin(url)
        except RETRYABLE_NETWORK_ERRORS as error:
            last_error = error
            if attempt == DOWNLOAD_ATTEMPTS:
                break
            time.sleep(min(2 ** (attempt - 1), 4))
    raise RuntimeError(
        f"DFPD download failed after {DOWNLOAD_ATTEMPTS} attempts for {url}: {last_error}"
    ) from last_error


def read_verified_cached_pdf(
    data_dir: Path,
    edition: str,
    expected_sha256: str | None,
    expected_bytes: int | None,
) -> bytes | None:
    if expected_sha256 is None or expected_bytes is None:
        return None
    pdf_path = data_dir / "raw" / f"{safe_slug(edition)}-{expected_sha256[:12]}.pdf"
    if not pdf_path.is_file():
        return None
    content = pdf_path.read_bytes()
    try:
        verify_pinned_pdf(
            edition, hashlib.sha256(content).hexdigest(), len(content),
            expected_sha256, expected_bytes,
        )
    except ValueError as error:
        raise ValueError(
            f"Cached PDF for {edition} failed verification: {error}"
        ) from error
    return content


def retrieve_bulletin(
    url: str,
    edition: str,
    data_dir: Path,
    expected_sha256: str | None = None,
    expected_bytes: int | None = None,
) -> dict[str, Any]:
    if (expected_sha256 is None) != (expected_bytes is None):
        raise ValueError("Pinned SHA-256 and byte count must be provided together.")
    cached_content = read_verified_cached_pdf(
        data_dir, edition, expected_sha256, expected_bytes
    )
    if cached_content is None:
        content, status, headers, final_url = download_bulletin_with_retries(url)
        retrieval_method = "network"
    else:
        content = cached_content
        status = None
        headers = {}
        final_url = url
        retrieval_method = "cached-verified"
    retrieved_at = datetime.now(timezone.utc)

    if not content.startswith(b"%PDF-"):
        raise ValueError("Response did not contain a PDF file.")

    digest = hashlib.sha256(content).hexdigest()
    if expected_sha256 is not None and expected_bytes is not None:
        verify_pinned_pdf(edition, digest, len(content), expected_sha256, expected_bytes)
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
    pdftotext = resolve_pdftotext()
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
        "retrieval_method": retrieval_method,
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
    load_repo_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--url",
        default=None,
        help="Source URL for single-edition ingest (defaults to PDS_BULLETIN_URL)",
    )
    parser.add_argument(
        "--edition", default=os.environ.get("PDS_BULLETIN_EDITION", "May 2026")
    )
    parser.add_argument(
        "--data-dir", default=os.environ.get("PDS_DATA_DIR", "data")
    )
    parser.add_argument(
        "--all-configured",
        action="store_true",
        help="retrieve all editions from config/editions.json with pinned hash checks",
    )
    args = parser.parse_args(argv)
    if not args.all_configured and args.url is None:
        args.url = os.environ.get("PDS_BULLETIN_URL")
    config_path = Path(__file__).resolve().parents[1] / "config" / "editions.json"

    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
        editions = config.get("editions", [])
        if args.all_configured:
            if args.url:
                raise ValueError("Do not pass --url with --all-configured.")
            reports = [
                retrieve_bulletin(
                    edition["sourceUrl"],
                    edition["editionLabel"],
                    Path(args.data_dir),
                    edition["sha256"],
                    edition["bytes"],
                )
                for edition in editions
            ]
        else:
            edition = next(
                (item for item in editions if item["editionLabel"] == args.edition),
                None,
            )
            if edition is None:
                raise ValueError(
                    f"Edition {args.edition!r} is not in the pinned config; "
                    "only configured May-Sep 2026 editions may be ingested."
                )
            if args.url and args.url != edition["sourceUrl"]:
                raise ValueError(
                    f"URL does not match the pinned URL for {args.edition}; refusing ingestion."
                )
            reports = [
                retrieve_bulletin(
                    edition["sourceUrl"],
                    edition["editionLabel"],
                    Path(args.data_dir),
                    edition["sha256"],
                    edition["bytes"],
                )
            ]
    except (OSError, RuntimeError, URLError, ValueError, subprocess.SubprocessError) as error:
        print(f"Ingestion failed: {error}", file=sys.stderr)
        return 1

    print(json.dumps(reports if args.all_configured else reports[0], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

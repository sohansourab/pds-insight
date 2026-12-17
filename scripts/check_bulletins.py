#!/usr/bin/env python3
"""Re-download pinned DFPD bulletins and check the official listing for changes."""

from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import re
import ssl
import sys
import time
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import quote, urlencode, urljoin, urlsplit
from urllib.request import Request, build_opener

REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
if str(REPOSITORY_ROOT) not in sys.path:
    sys.path.insert(0, str(REPOSITORY_ROOT))

from scripts.ingest_bulletin import (  # noqa: E402
    download_bulletin_with_retries,
    validate_source_url,
    verify_pinned_pdf,
)

CONFIG_PATH = REPOSITORY_ROOT / "config" / "editions.json"
LISTING_URL = "https://dfpd.gov.in/Home/SelectCategoryData"
LISTING_BASE_URL = "https://dfpd.gov.in"
LISTING_FORM = {"SelectCategory": "5", "languageId": "1"}
LISTING_TIMEOUT_SECONDS = 30
LISTING_ATTEMPTS = 3
LISTING_MAX_BYTES = 2 * 1024 * 1024
RETRYABLE_NETWORK_ERRORS = (
    URLError,
    TimeoutError,
    ConnectionError,
    ssl.SSLError,
    http.client.HTTPException,
)
MONTHS = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}
MONTH_PATTERN = re.compile(
    r"\b(January|February|March|April|May|June|July|August|September|October|"
    r"November|December)[,\s]+(\d{4})\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ListingEntry:
    title: str
    period_month: str
    label: str
    upload_date: str
    url: str


class _BulletinTableParser(HTMLParser):
    """Collect table rows and PDF links from the DFPD listing page."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[list[tuple[str, list[str]]]] = []
        self._row: list[tuple[str, list[str]]] | None = None
        self._cell_text: list[str] | None = None
        self._cell_links: list[str] = []

    def handle_starttag(
        self, tag: str, attrs: list[tuple[str, str | None]]
    ) -> None:
        if tag == "tr":
            self._row = []
        elif tag == "td" and self._row is not None:
            self._cell_text = []
            self._cell_links = []
        elif tag == "a" and self._cell_text is not None:
            href = dict(attrs).get("href")
            if href:
                self._cell_links.append(href)

    def handle_data(self, data: str) -> None:
        if self._cell_text is not None:
            self._cell_text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "td" and self._row is not None and self._cell_text is not None:
            text = re.sub(r"\s+", " ", "".join(self._cell_text)).strip()
            self._row.append((text, self._cell_links))
            self._cell_text = None
            self._cell_links = []
        elif tag == "tr" and self._row is not None:
            if self._row:
                self.rows.append(self._row)
            self._row = None


def canonical_pdf_url(url: str) -> str:
    """Normalize percent encoding so listing and pinned URLs compare safely."""
    validate_source_url(url)
    parsed = urlsplit(url)
    return f"https://{parsed.hostname}{quote(parsed.path, safe='/%')}"


def parse_listing(html: str) -> list[ListingEntry]:
    parser = _BulletinTableParser()
    parser.feed(html)
    entries: list[ListingEntry] = []
    for row in parser.rows:
        if len(row) != 4:
            raise ValueError(
                f"Unexpected DFPD listing row with {len(row)} cells; page format changed."
            )
        title_text = row[1][0]
        upload_date = row[2][0]
        links = row[3][1]
        if len(links) != 1:
            raise ValueError(
                f"DFPD listing row for {title_text!r} does not have one PDF link."
            )
        match = MONTH_PATTERN.search(title_text)
        if match is None:
            raise ValueError(
                f"Unrecognized DFPD listing edition title: {title_text!r}."
            )
        month = MONTHS[match.group(1).lower()]
        year = int(match.group(2))
        if not 1 <= month <= 12:
            raise ValueError(f"Unrecognized DFPD listing month in {title_text!r}.")
        url = canonical_pdf_url(urljoin(LISTING_BASE_URL, links[0]))
        entries.append(
            ListingEntry(
                title=title_text,
                period_month=f"{year:04d}-{month:02d}",
                label=f"{match.group(1).title()} {year}",
                upload_date=upload_date,
                url=url,
            )
        )
    if not entries:
        raise ValueError(
            "DFPD listing contained no bulletin rows; page format may have changed."
        )
    return entries


def load_editions(config_path: Path = CONFIG_PATH) -> list[dict[str, Any]]:
    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ValueError(f"Pinned edition config is not valid JSON: {error}") from error
    editions = config.get("editions") if isinstance(config, dict) else None
    if not isinstance(editions, list) or not editions:
        raise ValueError("Pinned edition config must contain a non-empty editions list.")
    required = ("editionLabel", "periodMonth", "sourceUrl", "sha256", "bytes")
    seen_months: set[str] = set()
    validated: list[dict[str, Any]] = []
    for index, edition in enumerate(editions, start=1):
        if not isinstance(edition, dict):
            raise ValueError(f"Configured edition #{index} must be an object.")
        missing = [key for key in required if key not in edition]
        if missing:
            raise ValueError(
                f"Configured edition #{index} is missing: {', '.join(missing)}."
            )
        period_month = edition["periodMonth"]
        if not isinstance(period_month, str) or not re.fullmatch(
            r"\d{4}-(0[1-9]|1[0-2])", period_month
        ):
            raise ValueError(
                f"Configured edition #{index} has invalid periodMonth {period_month!r}."
            )
        if period_month in seen_months:
            raise ValueError(
                f"Configured edition #{index} repeats periodMonth {period_month}."
            )
        seen_months.add(period_month)
        sha256 = edition["sha256"]
        if not isinstance(sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", sha256):
            raise ValueError(
                f"Configured edition {edition['editionLabel']!r} has invalid sha256."
            )
        byte_count = edition["bytes"]
        if (
            not isinstance(byte_count, int)
            or isinstance(byte_count, bool)
            or byte_count <= 0
        ):
            raise ValueError(
                f"Configured edition {edition['editionLabel']!r} has invalid bytes."
            )
        try:
            validate_source_url(edition["sourceUrl"])
        except ValueError as error:
            raise ValueError(
                f"Configured edition {edition['editionLabel']!r} has an invalid sourceUrl: "
                f"{error}"
            ) from error
        validated.append(edition)
    return validated


def _fetch_listing_once() -> str:
    request = Request(
        LISTING_URL,
        data=urlencode(LISTING_FORM).encode("utf-8"),
        headers={
            "User-Agent": "PDS-Insight/0.1 (bulletin availability check)",
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    opener = build_opener()
    with opener.open(request, timeout=LISTING_TIMEOUT_SECONDS) as response:
        if response.status != 200:
            raise RuntimeError(
                f"Unexpected HTTP status from DFPD listing: {response.status}"
            )
        content_length = response.headers.get("Content-Length")
        if content_length and int(content_length) > LISTING_MAX_BYTES:
            raise ValueError("DFPD listing exceeded the 2 MiB size limit.")
        content = response.read(LISTING_MAX_BYTES + 1)
        if len(content) > LISTING_MAX_BYTES:
            raise ValueError("DFPD listing exceeded the 2 MiB size limit.")
        charset = response.headers.get_content_charset() or "utf-8"
        return content.decode(charset, errors="replace")


def fetch_listing_with_retries() -> str:
    last_error: BaseException | None = None
    for attempt in range(1, LISTING_ATTEMPTS + 1):
        try:
            return _fetch_listing_once()
        except RETRYABLE_NETWORK_ERRORS as error:
            last_error = error
            if attempt == LISTING_ATTEMPTS:
                break
            time.sleep(min(2 ** (attempt - 1), 4))
    raise RuntimeError(
        f"DFPD bulletin listing failed after {LISTING_ATTEMPTS} attempts "
        f"for {LISTING_URL}: {last_error}"
    ) from last_error


def check_pinned_edition(edition: dict[str, Any]) -> tuple[bool, str]:
    label = edition["editionLabel"]
    try:
        content, _status, _headers, _final_url = download_bulletin_with_retries(
            edition["sourceUrl"]
        )
        if not content.startswith(b"%PDF-"):
            raise ValueError("Response did not contain a PDF file.")
        digest = hashlib.sha256(content).hexdigest()
        verify_pinned_pdf(
            label, digest, len(content), edition["sha256"], edition["bytes"]
        )
    except Exception as error:  # report each edition, then fail once at the end
        return False, f"{label}: {error}"
    return True, (
        f"{label}: {len(content)} bytes, SHA-256 {digest} "
        "(re-downloaded and verified)"
    )


def evaluate_listing(
    editions: list[dict[str, Any]], entries: list[ListingEntry]
) -> tuple[list[str], list[str]]:
    failures: list[str] = []
    summary: list[str] = []
    configured = {edition["periodMonth"]: edition for edition in editions}
    earliest = min(configured)
    latest = max(configured)
    newest = max(entries, key=lambda entry: entry.period_month)

    for edition in sorted(editions, key=lambda item: item["periodMonth"]):
        label = edition["editionLabel"]
        period_month = edition["periodMonth"]
        candidates = [entry for entry in entries if entry.period_month == period_month]
        if not candidates:
            failures.append(
                f"Configured edition {label} ({period_month}) is absent from the "
                "DFPD listing."
            )
            continue
        expected_url = canonical_pdf_url(edition["sourceUrl"])
        if not any(candidate.url == expected_url for candidate in candidates):
            listed_urls = ", ".join(candidate.url for candidate in candidates)
            failures.append(
                f"Listing URL mismatch for configured edition {label}: pinned "
                f"{expected_url}; listing {listed_urls}."
            )
        for candidate in candidates:
            if candidate.url != expected_url:
                failures.append(
                    f"Additional DFPD listing entry for configured edition {label}: "
                    f"{candidate.title!r} ({candidate.url})."
                )

    newer_unconfigured = sorted(
        (
            entry
            for entry in entries
            if entry.period_month not in configured and entry.period_month > latest
        ),
        key=lambda entry: entry.period_month,
        reverse=True,
    )
    for entry in newer_unconfigured:
        failures.append(
            f"New DFPD edition not in config: {entry.label} "
            f"(listing title {entry.title!r}, uploaded {entry.upload_date}, "
            f"{entry.url})."
        )

    gap_unconfigured = sorted(
        (
            entry
            for entry in entries
            if entry.period_month not in configured
            and earliest < entry.period_month <= latest
        ),
        key=lambda entry: entry.period_month,
        reverse=True,
    )
    for entry in gap_unconfigured:
        failures.append(
            f"DFPD edition not in config within the pinned range: {entry.label} "
            f"(listing title {entry.title!r}, {entry.url})."
        )

    older_unconfigured = sum(
        1
        for entry in entries
        if entry.period_month not in configured and entry.period_month < earliest
    )
    summary.append(
        f"Listing: fetched {len(entries)} Food Grain Bulletin entries from DFPD; "
        f"latest is {newest.label} ({newest.upload_date})."
    )
    summary.append(
        f"Listing comparison: {len(configured)} configured editions checked; "
        f"{len(newer_unconfigured)} newer edition(s) not in config; "
        f"{len(gap_unconfigured)} unconfigured edition(s) within the pinned range; "
        f"{older_unconfigured} older unconfigured edition(s) ignored."
    )
    for entry in newer_unconfigured:
        summary.append(
            f"Unconfigured newer edition: {entry.label} | uploaded "
            f"{entry.upload_date} | {entry.url}"
        )
    return failures, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--config",
        default=str(CONFIG_PATH),
        help="Path to the pinned editions JSON file (default: config/editions.json)",
    )
    args = parser.parse_args(argv)
    try:
        editions = load_editions(Path(args.config))
    except (OSError, ValueError) as error:
        print(f"Bulletin check failed: {error}", file=sys.stderr)
        return 1

    failures: list[str] = []
    print(
        f"Checking {len(editions)} pinned DFPD editions by re-downloading each PDF "
        "and verifying its exact byte count and SHA-256."
    )
    print(
        "Network errors retry up to 3 times; byte-count or SHA-256 mismatches fail "
        "immediately and are never retried."
    )
    for edition in editions:
        ok, message = check_pinned_edition(edition)
        print(f"{'OK' if ok else 'FAIL'} {message}")
        if not ok:
            failures.append(f"Pinned edition: {message}")

    try:
        listing_html = fetch_listing_with_retries()
        entries = parse_listing(listing_html)
        listing_failures, summary = evaluate_listing(editions, entries)
    except Exception as error:  # noqa: BLE001 - report listing failure, exit 1
        failures.append(f"DFPD listing: {error}")
    else:
        for line in summary:
            print(line)
        failures.extend(listing_failures)

    if failures:
        print(f"\nBulletin check failed with {len(failures)} problem(s):")
        for failure in failures:
            print(f"- {failure}")
        return 1

    print(
        "\nBulletin check passed: all pinned PDFs match config/editions.json and "
        "the DFPD listing has no unconfigured new editions."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

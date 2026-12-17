"""Shared Cloudflare HTTP client, D1 name resolution, and numeric helpers.

Scripts in this directory keep thin module-level wrappers around these
helpers so their existing names (and monkeypatching them) keep working.
Wrappers pass their own token, account, User-Agent, and error-label variant
at call time, preserving each script's exact error messages.
"""

from __future__ import annotations

import json
import math
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

API_BASE = "https://api.cloudflare.com/client/v4"
ZERO_UUID = "00000000-0000-0000-0000-000000000000"
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


def request_json(
    url: str,
    *,
    token: str,
    user_agent: str,
    method: str | None = None,
    payload: dict[str, Any] | None = None,
    timeout: int = 60,
    detail_limit: int = 1200,
    http_label: str = "Cloudflare HTTP",
    url_label: str = "Cloudflare request failed",
    api_label: str = "Cloudflare API error",
    ensure_ascii: bool = True,
    check_success: bool = True,
    content_type: bool = True,
) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if content_type:
        headers["Content-Type"] = "application/json"
    headers["User-Agent"] = user_agent
    request = urllib.request.Request(
        url,
        data=None if payload is None else json.dumps(payload, separators=(",", ":")).encode(),
        method=method or ("POST" if payload is not None else "GET"),
        headers=headers,
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = json.load(response)
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")[:detail_limit]
        raise RuntimeError(f"{http_label} {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"{url_label}: {error.reason}") from error
    if body.get("errors") or (check_success and body.get("success") is False):
        raise RuntimeError(
            f"{api_label}: {json.dumps(body.get('errors'), ensure_ascii=ensure_ascii)[:detail_limit]}"
        )
    return body


def is_placeholder_database_id(value: str) -> bool:
    return str(value or "").strip().lower() == ZERO_UUID


def request_databases_by_name(
    name: str,
    *,
    token: str,
    account: str,
    user_agent: str,
    detail_limit: int = 800,
    quote_account: bool = True,
    api_base: str = API_BASE,
) -> list[dict[str, Any]]:
    query = urllib.parse.urlencode({"name": name, "per_page": 100})
    account_id = urllib.parse.quote(account, safe="") if quote_account else account
    body = request_json(
        f"{api_base}/accounts/{account_id}/d1/database?{query}",
        token=token,
        user_agent=user_agent,
        method="GET",
        timeout=30,
        detail_limit=detail_limit,
        http_label="Cloudflare D1 name lookup HTTP",
        url_label="Cloudflare D1 name lookup failed",
        api_label="Cloudflare D1 name lookup error",
        content_type=False,
    )
    return body.get("result") or []


def request_database_id_by_name(
    name: str, *, token: str, account: str, user_agent: str, api_base: str = API_BASE
) -> str:
    if not token or not account:
        raise RuntimeError("Cloudflare credentials are required to resolve a placeholder D1 database ID")
    rows = request_databases_by_name(name, token=token, account=account, user_agent=user_agent, api_base=api_base)
    matches = [
        str(row.get("uuid") or row.get("id") or row.get("database_id") or "").strip().lower()
        for row in rows
        if str(row.get("name") or "") == name
    ]
    matches = [value for value in matches if UUID_RE.fullmatch(value) and not is_placeholder_database_id(value)]
    if len(matches) != 1:
        raise RuntimeError(f"Expected exactly one Cloudflare D1 database named {name}, found {len(matches)}")
    return matches[0]


def resolve_database_id(name: str, configured_id: str, lookup: Any) -> str:
    database_id = str(configured_id or "").strip().lower()
    if not database_id:
        raise RuntimeError(f"D1 database {name} has no configured database_id")
    if not is_placeholder_database_id(database_id):
        if not UUID_RE.fullmatch(database_id):
            raise RuntimeError(f"D1 database {name} has an invalid database_id")
        return database_id
    resolved = str(lookup(name) or "").strip().lower()
    if not UUID_RE.fullmatch(resolved) or is_placeholder_database_id(resolved):
        raise RuntimeError(f"Cloudflare did not resolve a valid D1 database ID for {name}")
    return resolved


def int_number(value: Any) -> int:
    try:
        return max(0, int(float(value or 0)))
    except (TypeError, ValueError):
        return 0


def float_number(value: Any) -> float:
    try:
        parsed = float(value or 0)
        return max(0, parsed)
    except (TypeError, ValueError):
        return 0


def metric(value: Any) -> float:
    try:
        parsed = float(value or 0)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, parsed) if math.isfinite(parsed) else 0.0

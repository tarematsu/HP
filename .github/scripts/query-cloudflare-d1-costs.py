#!/usr/bin/env python3
"""Collect sanitized per-query D1 costs with inferred runtime ownership.

Also reconciles account-level D1 analytics totals against the per-query
union: usage present in analytics but absent from every per-query group
(export / offline full-scan suspect) is reported and gated.
"""

from __future__ import annotations

import datetime as dt
import glob
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import cloudflare_api

API = "https://api.cloudflare.com/client/v4/graphql"
D1_API = cloudflare_api.API_BASE
ZERO_UUID = cloudflare_api.ZERO_UUID
UUID_RE = cloudflare_api.UUID_RE
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
CONFIGS = tuple(x.strip() for x in os.environ.get("D1_CONFIG_GLOBS", "worker/wrangler*.jsonc").split(",") if x.strip())
LOOKBACK_MINUTES = max(15, min(31 * 24 * 60, int(os.environ.get("D1_QUERY_LOOKBACK_MINUTES", "1440"))))
LIMIT = max(1, min(100, int(os.environ.get("D1_QUERY_LIMIT", "30"))))
OUT = Path(os.environ.get("D1_QUERY_OUTPUT_DIR", "d1-query-costs"))
DB_RE = re.compile(
    r'"database_name"\s*:\s*"([^"]+)"[\s\S]{0,400}?"database_id"\s*:\s*"([0-9a-fA-F-]{36})"'
)
STRING_RE = re.compile(r"'(?:''|[^'])*'")
HEX_RE = re.compile(r"\b(?:0x)?[0-9a-fA-F]{24,}\b")

ORDERS = {
    "rowsRead": "sum_rowsRead_DESC",
    "rowsWritten": "sum_rowsWritten_DESC",
    "count": "count_DESC",
}

# Reconciliation alert thresholds. Alerts only arm when analytics rows read
# in the window exceed ANALYTICS_ALERT_MIN_ROWS_READ (per database or total);
# below that, tail queries outside the top-LIMIT union dominate the gap.
ANALYTICS_ALERT_MIN_ROWS_READ = 500_000
WARN_UNATTRIBUTED_ROWS_READ = 250_000
WARN_UNATTRIBUTED_READ_RATIO = 0.25
FAIL_UNATTRIBUTED_ROWS_READ = 1_000_000
FAIL_UNATTRIBUTED_READ_RATIO = 0.50
WARN_UNATTRIBUTED_ROWS_WRITTEN = 10_000
WARN_UNATTRIBUTED_WRITE_RATIO = 0.50

OPERATION_PATTERNS: tuple[tuple[re.Pattern[str], str, str], ...] = (
    (re.compile(r"\b(?:INSERT\s+INTO|UPDATE)\s+sh_period_boundary_evidence\b", re.I), "period-boundary-write", "sh-buddies-collector/recovery"),
    (re.compile(r"\b(?:FROM|JOIN)\s+sh_period_boundary_evidence\b", re.I), "period-boundary-read", "sh-runtime-orchestrator"),
    (re.compile(r"\bWITH\s+periods\b[\s\S]*\bsh_channel_snapshots\b", re.I), "period-boundary-fallback", "sh-runtime-orchestrator"),
    (re.compile(r"\bsh_dashboard_history_5m\b", re.I), "dashboard-history", "sh-runtime-orchestrator"),
    (re.compile(r"\bsh_stream_goal_prediction_state\b", re.I), "stream-goal-prediction", "sh-runtime-orchestrator"),
    (re.compile(r"\bsh_minute_fact_jobs\b", re.I), "minute-fact-jobs", "sh-runtime-orchestrator"),
    (re.compile(r"\bsh_minute_facts\b", re.I), "minute-facts", "sh-runtime-orchestrator"),
    (re.compile(r"\b(?:INSERT\s+INTO|UPDATE)\s+sh_track_metadata\b", re.I), "track-metadata-write", "sh-buddies-collector/recovery"),
    (re.compile(r"\bsh_track_dictionary\b|\bsh_track_metadata\b", re.I), "track-metadata-read", "sh-runtime-orchestrator"),
    (re.compile(r"\bsh_queue_current\b|\bsh_queue_items\b|\bsh_queue_snapshots\b", re.I), "queue-state", "sh-buddies-collector/recovery"),
    (re.compile(r"\bsh_channel_snapshots\b", re.I), "channel-snapshots", "shared"),
)

DATABASE_OWNER = {
    "stationhead-minute": "sh-runtime-orchestrator",
    "stationhead-other": "sh-runtime-orchestrator",
}


def graphql_document(order: str, limit: int) -> str:
    if order not in ORDERS.values():
        raise ValueError(f"Unsupported D1 query order: {order}")
    return f"""query D1QueryCosts($account: string, $filter: ZoneWorkersRequestsFilter_InputObject) {{
      viewer {{ accounts(filter: {{accountTag: $account}}) {{
        d1QueriesAdaptiveGroups(limit: {limit}, filter: $filter, orderBy: [{order}]) {{
          sum {{ queryDurationMs rowsRead rowsWritten rowsReturned }}
          avg {{ queryDurationMs rowsRead rowsWritten rowsReturned }}
          count
          dimensions {{ query }}
        }}
      }} }}
    }}"""


def query_window(now: dt.datetime, minutes: int) -> tuple[dt.datetime, dt.datetime]:
    # d1QueriesAdaptiveGroups buckets timestamps by hour. A lower bound with
    # nonzero minutes excludes the entire first bucket, including queries that
    # actually ran inside the requested lookback.
    start = (now - dt.timedelta(minutes=minutes)).replace(minute=0, second=0, microsecond=0)
    end = now.replace(minute=0, second=0, microsecond=0) + dt.timedelta(hours=1)
    return start, end


def analytics_document(limit: int = 10000) -> str:
    return f"""query D1AnalyticsTotals($account: string, $filter: ZoneWorkersRequestsFilter_InputObject) {{
      viewer {{ accounts(filter: {{accountTag: $account}}) {{
        d1AnalyticsAdaptiveGroups(limit: {limit}, filter: $filter) {{
          sum {{ rowsRead rowsWritten }}
          dimensions {{ databaseId }}
        }}
      }} }}
    }}"""


def analytics_window(start: dt.datetime, end: dt.datetime) -> tuple[dt.datetime, dt.datetime]:
    # Same start bucket as the per-query window, but end at the previous
    # complete hour: the current partial bucket ingests at different rates
    # in the two datasets. The per-query union still includes that partial
    # bucket, so the unattributed gap is a conservative lower bound.
    # A lookback shorter than one bucket has no complete hour; fall back to
    # the per-query window so the comparison stays aligned.
    analytics_end = end - dt.timedelta(hours=1)
    if analytics_end <= start:
        analytics_end = end
    return start, analytics_end


def sanitize_query(value: Any) -> str:
    query = re.sub(r"\s+", " ", str(value or "")).strip()
    query = STRING_RE.sub("'?'", query)
    query = HEX_RE.sub("?", query)
    return query[:800]


def number(value: Any) -> float:
    return cloudflare_api.float_number(value)


def is_placeholder_database_id(value: str) -> bool:
    return cloudflare_api.is_placeholder_database_id(value)


def request_database_id_by_name(name: str) -> str:
    return cloudflare_api.request_database_id_by_name(
        name, token=TOKEN, account=ACCOUNT, user_agent="github-actions-d1-query-costs", api_base=D1_API
    )


def resolve_database_id(name: str, configured_id: str, lookup: Any | None = None) -> str:
    return cloudflare_api.resolve_database_id(name, configured_id, lookup or request_database_id_by_name)


def databases(resolve_id_by_name: Any | None = None) -> dict[str, str]:
    result: dict[str, str] = {}
    for pattern in CONFIGS:
        for name in glob.glob(pattern, recursive=True):
            path = Path(name)
            if not path.is_file():
                continue
            for match in DB_RE.finditer(path.read_text(errors="replace")):
                database_name, configured_id = match.group(1), match.group(2)
                database_id = resolve_database_id(database_name, configured_id, resolve_id_by_name)
                current_name = result.get(database_id)
                if current_name and current_name != database_name:
                    raise RuntimeError(f"D1 database ID {database_id} maps to conflicting names")
                result[database_id] = database_name
    if not result:
        raise RuntimeError("D1_CONFIG_GLOBS did not resolve any database bindings")
    return result


def request(
    document: str, variables: dict[str, Any], field: str = "d1QueriesAdaptiveGroups"
) -> list[dict[str, Any]]:
    body = cloudflare_api.request_json(
        API, token=TOKEN, user_agent="github-actions-d1-query-costs",
        payload={"query": document, "variables": variables},
        http_label="Cloudflare GraphQL HTTP",
        url_label="Cloudflare GraphQL request failed",
        api_label="Cloudflare GraphQL error",
        check_success=False,
    )
    accounts = (((body.get("data") or {}).get("viewer") or {}).get("accounts") or [])
    if len(accounts) != 1:
        raise RuntimeError(f"Expected one GraphQL account row, got {len(accounts)}")
    return accounts[0].get(field) or []


def query_attribution(database: str, raw_query: str) -> tuple[str, str, str]:
    for pattern, operation, worker in OPERATION_PATTERNS:
        if pattern.search(raw_query):
            return worker, operation, "sql-pattern"
    worker = DATABASE_OWNER.get(database, "unknown")
    return worker, "unclassified", "database-default" if worker != "unknown" else "unattributed"


def normalized_row(database: str, raw: dict[str, Any]) -> dict[str, Any] | None:
    raw_query = str((raw.get("dimensions") or {}).get("query") or "").strip()
    if not raw_query:
        return None
    sums, averages = raw.get("sum") or {}, raw.get("avg") or {}
    rows_read = number(sums.get("rowsRead"))
    rows_returned = number(sums.get("rowsReturned"))
    worker, operation, attribution = query_attribution(database, raw_query)
    return {
        "database": database,
        "worker": worker,
        "operation": operation,
        "attribution": attribution,
        "fingerprint": hashlib.sha256(raw_query.encode()).hexdigest()[:12],
        "query": sanitize_query(raw_query),
        "rowsRead": round(rows_read),
        "rowsWritten": round(number(sums.get("rowsWritten"))),
        "rowsReturned": round(rows_returned),
        "totalDurationMs": round(number(sums.get("queryDurationMs")), 3),
        "avgRowsRead": round(number(averages.get("rowsRead")), 3),
        "avgRowsWritten": round(number(averages.get("rowsWritten")), 3),
        "avgDurationMs": round(number(averages.get("queryDurationMs")), 3),
        "count": round(number(raw.get("count"))),
        "efficiency": round(rows_returned / rows_read, 6) if rows_read else 0,
    }


def aggregate_analytics(
    raw_groups: list[dict[str, Any]], databases_by_id: dict[str, str]
) -> dict[str, dict[str, int]]:
    """Sum d1AnalyticsAdaptiveGroups rows per configured database name.

    Databases outside the repository configuration are ignored so the total
    covers the same scope as the per-query union. Raw database IDs never
    leave this function.
    """
    result: dict[str, dict[str, int]] = {}
    for raw in raw_groups:
        database_id = str((raw.get("dimensions") or {}).get("databaseId") or "")
        name = databases_by_id.get(database_id) or databases_by_id.get(database_id.lower())
        if not name:
            continue
        sums = raw.get("sum") or {}
        entry = result.setdefault(name, {"rowsRead": 0, "rowsWritten": 0})
        entry["rowsRead"] += round(number(sums.get("rowsRead")))
        entry["rowsWritten"] += round(number(sums.get("rowsWritten")))
    return result


def per_query_union(values: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    result: dict[str, dict[str, int]] = {}
    for row in values:
        entry = result.setdefault(row["database"], {"rowsRead": 0, "rowsWritten": 0})
        entry["rowsRead"] += row["rowsRead"]
        entry["rowsWritten"] += row["rowsWritten"]
    return result


def reconciliation_status(
    analytics_read: int, unattributed_read: int,
    analytics_written: int, unattributed_written: int,
) -> str:
    if analytics_read <= ANALYTICS_ALERT_MIN_ROWS_READ:
        return "ok"
    if unattributed_read > max(
        FAIL_UNATTRIBUTED_ROWS_READ, FAIL_UNATTRIBUTED_READ_RATIO * analytics_read
    ):
        return "fail"
    if unattributed_read > max(
        WARN_UNATTRIBUTED_ROWS_READ, WARN_UNATTRIBUTED_READ_RATIO * analytics_read
    ) or unattributed_written > max(
        WARN_UNATTRIBUTED_ROWS_WRITTEN, WARN_UNATTRIBUTED_WRITE_RATIO * analytics_written
    ):
        return "warn"
    return "ok"


def reconciliation_row(
    database: str, analytics: dict[str, int], per_query: dict[str, int]
) -> dict[str, Any]:
    analytics_read = analytics.get("rowsRead", 0)
    analytics_written = analytics.get("rowsWritten", 0)
    # Ingestion lag (or the per-query partial bucket) can put the union
    # ahead of analytics; floor the gap at zero instead of alerting.
    unattributed_read = max(0, analytics_read - per_query.get("rowsRead", 0))
    unattributed_written = max(0, analytics_written - per_query.get("rowsWritten", 0))
    return {
        "database": database,
        "analyticsRowsRead": analytics_read,
        "perQueryRowsRead": per_query.get("rowsRead", 0),
        "unattributedRowsRead": unattributed_read,
        "unattributedReadRatio": round(unattributed_read / analytics_read, 6) if analytics_read else 0,
        "analyticsRowsWritten": analytics_written,
        "perQueryRowsWritten": per_query.get("rowsWritten", 0),
        "unattributedRowsWritten": unattributed_written,
        "unattributedWriteRatio": round(unattributed_written / analytics_written, 6) if analytics_written else 0,
        "status": reconciliation_status(
            analytics_read, unattributed_read, analytics_written, unattributed_written
        ),
    }


def reconcile(
    analytics_by_database: dict[str, dict[str, int]],
    per_query_by_database: dict[str, dict[str, int]],
    database_names: list[str] | None = None,
) -> dict[str, Any]:
    names = sorted(database_names or set(analytics_by_database) | set(per_query_by_database))
    rows = [
        reconciliation_row(
            name,
            analytics_by_database.get(name, {}),
            per_query_by_database.get(name, {}),
        )
        for name in names
    ]
    total = reconciliation_row(
        "Total",
        {
            key: sum(analytics_by_database.get(name, {}).get(key, 0) for name in names)
            for key in ("rowsRead", "rowsWritten")
        },
        {
            key: sum(per_query_by_database.get(name, {}).get(key, 0) for name in names)
            for key in ("rowsRead", "rowsWritten")
        },
    )
    severity = {"ok": 0, "warn": 1, "fail": 2}
    status = max([total, *rows], key=lambda row: severity[row["status"]])["status"]
    return {
        "status": status,
        "databases": rows,
        "total": total,
        "thresholds": {
            "alertMinAnalyticsRowsRead": ANALYTICS_ALERT_MIN_ROWS_READ,
            "warnUnattributedRowsRead": WARN_UNATTRIBUTED_ROWS_READ,
            "warnUnattributedReadRatio": WARN_UNATTRIBUTED_READ_RATIO,
            "failUnattributedRowsRead": FAIL_UNATTRIBUTED_ROWS_READ,
            "failUnattributedReadRatio": FAIL_UNATTRIBUTED_READ_RATIO,
            "warnUnattributedRowsWritten": WARN_UNATTRIBUTED_ROWS_WRITTEN,
            "warnUnattributedWriteRatio": WARN_UNATTRIBUTED_WRITE_RATIO,
        },
    }


def markdown(report: dict[str, Any]) -> str:
    lines = [
        "## D1 query cost insights", "",
        f"- Window: `{report['window']['start']}` to `{report['window']['end']}`",
        "- Coverage: whole UTC hour buckets intersecting the requested lookback; the final bucket is partial.",
        f"- Databases: `{report['databaseCount']}`",
        f"- GraphQL requests: `{report['graphqlRequests']}`",
        "- Worker and operation columns are inferred from SQL signatures; Queue messages carry explicit producer metadata.", "",
    ]
    reconciliation = report.get("reconciliation")
    if reconciliation:
        window = reconciliation["window"]
        lines.extend([
            "### Unattributed D1 usage (export/full-scan suspect)", "",
            f"- Analytics window: `{window['start']}` to `{window['end']}` "
            "(whole UTC hour buckets ending at the previous complete hour).",
            "- Unattributed = analytics total minus the per-query union "
            f"(top {LIMIT} per ordering), floored at zero. The union includes the "
            "current partial hour bucket, so this is a conservative lower bound; "
            "a small gap is expected from tail queries outside the union.",
            f"- Status: `{reconciliation['status'].upper()}` — alerts arm only above "
            f"{ANALYTICS_ALERT_MIN_ROWS_READ:,} analytics rows read; warn above "
            f"max({WARN_UNATTRIBUTED_ROWS_READ:,}, {WARN_UNATTRIBUTED_READ_RATIO:.0%}) unattributed read "
            f"or max({WARN_UNATTRIBUTED_ROWS_WRITTEN:,}, {WARN_UNATTRIBUTED_WRITE_RATIO:.0%}) unattributed written; "
            f"fail above max({FAIL_UNATTRIBUTED_ROWS_READ:,}, {FAIL_UNATTRIBUTED_READ_RATIO:.0%}) unattributed read.",
            "",
            "| DB | Analytics read | Per-query read | Unattributed read | Unattributed % | Analytics written | Per-query written | Unattributed written | Status |",
            "|---|---:|---:|---:|---:|---:|---:|---:|---|",
        ])
        for row in [*reconciliation["databases"], reconciliation["total"]]:
            name = f"**{row['database']}**" if row["database"] == "Total" else row["database"]
            lines.append(
                f"| {name} | {row['analyticsRowsRead']:,} | {row['perQueryRowsRead']:,} | "
                f"{row['unattributedRowsRead']:,} | {row['unattributedReadRatio']:.1%} | "
                f"{row['analyticsRowsWritten']:,} | {row['perQueryRowsWritten']:,} | "
                f"{row['unattributedRowsWritten']:,} | `{row['status'].upper()}` |"
            )
        lines.append("")
    for key, label in (("rowsRead", "Rows read"), ("rowsWritten", "Rows written"), ("count", "Executions")):
        lines.extend([
            f"### Top by {label.lower()}", "",
            "| DB | Worker | Operation | Fingerprint | Rows read | Rows written | Runs | Avg ms | Efficiency | Query |",
            "|---|---|---|---|---:|---:|---:|---:|---:|---|",
        ])
        for row in report["top"][key][:15]:
            query = row["query"].replace("|", "\\|")
            lines.append(
                f"| {row['database']} | `{row['worker']}` | `{row['operation']}` | `{row['fingerprint']}` | "
                f"{row['rowsRead']:,} | {row['rowsWritten']:,} | {row['count']:,} | "
                f"{row['avgDurationMs']:,.3f} | {row['efficiency']:.4f} | `{query}` |"
            )
        lines.append("")
    return "\n".join(lines)


def self_test() -> int:
    now = dt.datetime(2026, 10, 10, 1, 20, 46, tzinfo=dt.timezone.utc)
    start, end = query_window(now, 60)
    assert start == dt.datetime(2026, 10, 10, 0, tzinfo=dt.timezone.utc)
    assert end == dt.datetime(2026, 10, 10, 2, tzinfo=dt.timezone.utc)
    start, end = query_window(now.replace(minute=0, second=0), 60)
    assert start.hour == 0 and end.hour == 2
    resolved_id = "9b2b4d61-2d73-4e12-9d23-0b0d9d6f1a42"
    lookup_calls: list[str] = []
    assert resolve_database_id(
        "stationhead-ohisama",
        ZERO_UUID,
        lambda name: lookup_calls.append(name) or resolved_id,
    ) == resolved_id
    assert lookup_calls == ["stationhead-ohisama"]
    assert resolve_database_id("stationhead-minute", resolved_id, lambda _name: ZERO_UUID) == resolved_id
    try:
        resolve_database_id("stationhead-ohisama", ZERO_UUID, lambda _name: "")
    except RuntimeError:
        pass
    else:
        raise AssertionError("unresolved placeholder D1 ID must fail closed")

    document = graphql_document("sum_rowsRead_DESC", 30)
    assert "d1QueriesAdaptiveGroups" in document and "sum_rowsRead_DESC" in document
    sanitized = sanitize_query(" SELECT *  FROM events WHERE token = 'secret-value' AND id = abcdef1234567890abcdef1234567890 ")
    assert "secret-value" not in sanitized and "abcdef123456" not in sanitized
    row = normalized_row("stationhead-minute", {
        "dimensions": {"query": "SELECT * FROM sh_minute_fact_jobs WHERE id = ?"},
        "sum": {"rowsRead": 10, "rowsReturned": 2, "rowsWritten": 0, "queryDurationMs": 5},
        "avg": {"rowsRead": 5, "rowsWritten": 0, "queryDurationMs": 2.5},
        "count": 2,
    })
    assert row and row["efficiency"] == 0.2 and row["count"] == 2
    assert row["worker"] == "sh-runtime-orchestrator" and row["operation"] == "minute-fact-jobs"
    write = normalized_row("stationhead-buddies", {
        "dimensions": {"query": "INSERT INTO sh_period_boundary_evidence(mode) VALUES (?)"},
        "sum": {"rowsWritten": 1},
        "avg": {},
        "count": 1,
    })
    assert write and write["worker"] == "sh-buddies-collector/recovery"
    assert write["operation"] == "period-boundary-write"

    # Analytics reconciliation: same start bucket, previous complete hour end.
    analytics_start, analytics_end = analytics_window(start, end)
    assert analytics_start == start
    assert analytics_end == dt.datetime(2026, 10, 10, 1, tzinfo=dt.timezone.utc)
    short_start, short_end = query_window(now, 15)
    assert analytics_window(short_start, short_end) == (short_start, short_end)
    assert "d1AnalyticsAdaptiveGroups" in analytics_document()
    assert "dimensions { databaseId }" in analytics_document()
    aggregated = aggregate_analytics(
        [
            {"dimensions": {"databaseId": "db-a-id"}, "sum": {"rowsRead": 10, "rowsWritten": 1}},
            {"dimensions": {"databaseId": "db-a-id"}, "sum": {"rowsRead": 5, "rowsWritten": 2}},
            {"dimensions": {"databaseId": "unconfigured-id"}, "sum": {"rowsRead": 999, "rowsWritten": 999}},
        ],
        {"db-a-id": "db-a"},
    )
    assert aggregated == {"db-a": {"rowsRead": 15, "rowsWritten": 3}}

    def usage(read: int, written: int = 0) -> dict[str, int]:
        return {"rowsRead": read, "rowsWritten": written}

    # Normal: small tail gap outside the union stays ok.
    normal = reconcile({"db-a": usage(1_000_000, 20_000)}, {"db-a": usage(950_000, 19_500)})
    assert normal["status"] == "ok" and normal["total"]["unattributedRowsRead"] == 50_000
    # Below the arming threshold even a total gap does not alert.
    quiet = reconcile({"db-a": usage(500_000)}, {"db-a": usage(0)})
    assert quiet["status"] == "ok"
    # Dec 17-like: analytics far above the per-query union fails.
    dec17 = reconcile(
        {"homepanel-data": usage(4_560_000, 30_000), "db-a": usage(800_000, 10_000)},
        {"homepanel-data": usage(900_000, 29_000), "db-a": usage(780_000, 9_800)},
    )
    assert dec17["status"] == "fail"
    assert dec17["databases"][1]["status"] == "fail"
    assert dec17["total"]["unattributedRowsRead"] == 3_680_000
    # Warn: gap above max(250k, 25%) but below the fail bar.
    warned = reconcile({"db-a": usage(2_000_000)}, {"db-a": usage(1_400_000)})
    assert warned["status"] == "warn" and warned["total"]["unattributedReadRatio"] == 0.3
    # Writes alone can warn once reads arm the alert.
    write_warned = reconcile({"db-a": usage(1_000_000, 40_000)}, {"db-a": usage(990_000, 5_000)})
    assert write_warned["status"] == "warn"
    # Ingestion lag: union ahead of analytics floors the gap at zero.
    lagged = reconcile({"db-a": usage(1_000_000, 10_000)}, {"db-a": usage(1_200_000, 12_000)})
    assert lagged["status"] == "ok"
    assert lagged["total"]["unattributedRowsRead"] == 0
    assert lagged["total"]["unattributedRowsWritten"] == 0
    assert lagged["total"]["unattributedReadRatio"] == 0

    dec17["window"] = {"start": "2026-12-17T00:00:00.000Z", "end": "2026-12-18T00:00:00.000Z"}
    summary = markdown({
        "window": {"start": "2026-12-17T00:00:00.000Z", "end": "2026-12-18T01:00:00.000Z"},
        "databaseCount": 2,
        "graphqlRequests": 7,
        "reconciliation": dec17,
        "top": {"rowsRead": [], "rowsWritten": [], "count": []},
    })
    assert "### Unattributed D1 usage (export/full-scan suspect)" in summary
    assert "homepanel-data" in summary and "`FAIL`" in summary
    assert "db-a-id" not in summary
    print("D1 query cost self-test passed")
    return 0


def main() -> int:
    if "--self-test" in sys.argv:
        return self_test()
    if not TOKEN or not ACCOUNT:
        raise RuntimeError("CLOUDFLARE_API_TOKEN and resolved CLOUDFLARE_ACCOUNT_ID are required")

    now = dt.datetime.now(dt.timezone.utc)
    start, end = query_window(now, LOOKBACK_MINUTES)
    dbs = databases()
    rows: dict[tuple[str, str], dict[str, Any]] = {}
    requests = 0
    for database_id, database_name in sorted(dbs.items(), key=lambda item: item[1]):
        filter_value = {
            "AND": [{
                "datetimeHour_geq": start.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "datetimeHour_leq": (end - dt.timedelta(hours=1)).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "databaseId": database_id,
            }]
        }
        for order in ORDERS.values():
            requests += 1
            for raw in request(graphql_document(order, LIMIT), {"account": ACCOUNT, "filter": filter_value}):
                row = normalized_row(database_name, raw)
                if row:
                    rows[(database_name, row["fingerprint"])] = row

    values = list(rows.values())
    analytics_start, analytics_end = analytics_window(start, end)
    requests += 1
    analytics_groups = request(
        analytics_document(),
        {
            "account": ACCOUNT,
            "filter": {
                "AND": [{
                    "datetimeHour_geq": analytics_start.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                    "datetimeHour_leq": (analytics_end - dt.timedelta(hours=1)).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                }]
            },
        },
        field="d1AnalyticsAdaptiveGroups",
    )
    reconciliation = reconcile(
        aggregate_analytics(analytics_groups, dbs),
        per_query_union(values),
        sorted(dbs.values()),
    )
    reconciliation["window"] = {
        "start": analytics_start.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "end": analytics_end.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "granularity": "hour",
        "endsAtPreviousCompleteHour": analytics_end == end - dt.timedelta(hours=1),
    }
    reconciliation["note"] = (
        "Analytics totals (d1AnalyticsAdaptiveGroups by databaseId) minus the "
        "per-query union, floored at zero. The per-query union includes the "
        "current partial hour bucket while analytics ends at the previous "
        "complete hour, so unattributed usage is a conservative lower bound. "
        "Usage in analytics with no matching per-query group indicates an "
        "export or offline full scan."
    )
    report = {
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "window": {
            "start": start.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "end": end.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "minutes": LOOKBACK_MINUTES,
            "granularity": "hour",
            "observedThrough": now.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        },
        "databaseCount": len(dbs),
        "graphqlRequests": requests,
        "queryCount": len(values),
        "top": {
            key: sorted(values, key=lambda row: row[key], reverse=True)[:LIMIT]
            for key in ("rowsRead", "rowsWritten", "count")
        },
        "reconciliation": reconciliation,
        "attribution": "Queue producer metadata is explicit. D1 worker ownership is inferred from SQL patterns because the D1 analytics dataset does not expose the calling Worker.",
        "privacy": "Bound parameters are omitted by Cloudflare; SQL string literals and long hex values are additionally redacted.",
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "query-costs.json").write_text(json.dumps(report, indent=2) + "\n")
    summary = markdown(report)
    (OUT / "summary.md").write_text(summary + "\n")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            output.write(summary + "\n")
    print(summary)
    # Report files and the step summary are already written, so a fail here
    # still publishes the evidence through the workflow's gate plumbing.
    # Warn is summary/annotation only and does not fail the step.
    if reconciliation["status"] in ("warn", "fail"):
        total = reconciliation["total"]
        level = "error" if reconciliation["status"] == "fail" else "warning"
        print(
            f"::{level} title=Unattributed D1 usage::"
            f"{total['unattributedRowsRead']:,} rows read "
            f"({total['unattributedReadRatio']:.1%} of analytics) and "
            f"{total['unattributedRowsWritten']:,} rows written have no matching "
            "per-query group; export/full-scan suspect. See the D1 query cost summary."
        )
    return 1 if reconciliation["status"] == "fail" else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"::error title=D1 query cost collection::{str(error).replace(chr(10), ' ')[:1000]}")
        raise

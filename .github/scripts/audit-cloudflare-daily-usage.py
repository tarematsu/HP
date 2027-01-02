#!/usr/bin/env python3
"""Project UTC partial-day Worker, D1, and Queue usage to 24 hours and enforce budgets."""

from __future__ import annotations

import datetime as dt
import glob
import json
import math
import os
import re
import sys
from pathlib import Path
from typing import Any

import cloudflare_api

API = "https://api.cloudflare.com/client/v4"
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
WORKERS = tuple(x.strip() for x in os.environ.get("CLOUDFLARE_WORKERS", "").split(",") if x.strip())
CONFIGS = tuple(x.strip() for x in os.environ.get("D1_CONFIG_GLOBS", "").split(",") if x.strip())
REQUEST_RESERVE = max(0, int(os.environ.get("DAILY_REQUEST_RESERVE", "0")))
LIMITS = {
    "requests": int(os.environ.get("DAILY_REQUEST_BUDGET", "0")),
    "rowsRead": int(os.environ.get("DAILY_D1_READ_BUDGET", "0")),
    "rowsWritten": int(os.environ.get("DAILY_D1_WRITE_BUDGET", "0")),
    "queueOperations": int(os.environ.get("DAILY_QUEUE_BUDGET", "0")),
}
OUT = Path(os.environ.get("DAILY_USAGE_OUTPUT_DIR", "daily-usage"))
CPU_EXCEEDED_LIMIT = 0  # any exceededCpu event is actionable
DB_RE = re.compile(r'"database_id"\s*:\s*"([0-9a-fA-F-]{36})"')
QUEUE_RE = re.compile(r'"(?:queue|dead_letter_queue)"\s*:\s*"([^"]+)"')
DAY_SECONDS = 24 * 60 * 60
PROJECTION_MIN_ELAPSED_SECONDS = max(
    0,
    min(DAY_SECONDS, int(os.environ.get("DAILY_PROJECTION_MIN_ELAPSED_SECONDS", "3600"))),
)


def api(url: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    return cloudflare_api.request_json(
        url, token=TOKEN, user_agent="github-actions-cloudflare-budget", payload=payload
    )


def configured_resources() -> tuple[set[str], set[str]]:
    database_ids: set[str] = set()
    queue_names: set[str] = set()
    files = 0
    for pattern in CONFIGS:
        for name in glob.glob(pattern, recursive=True):
            path = Path(name)
            if not path.is_file():
                continue
            files += 1
            source = path.read_text(errors="replace")
            database_ids.update(match.group(1).lower() for match in DB_RE.finditer(source))
            queue_names.update(match.group(1) for match in QUEUE_RE.finditer(source))
    if not files or not database_ids:
        raise RuntimeError("D1_CONFIG_GLOBS did not resolve any database_id")
    if not queue_names:
        raise RuntimeError("D1_CONFIG_GLOBS did not resolve any Queue resources")
    return database_ids, queue_names


def paginated(account: str, path: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    page = 1
    while True:
        separator = "&" if "?" in path else "?"
        body = api(f"{API}/accounts/{account}/{path}{separator}per_page=100&page={page}")
        batch = body.get("result") or []
        rows.extend(batch)
        info = body.get("result_info") or {}
        if page >= int(info.get("total_pages") or 1) or not batch:
            return rows
        page += 1


def configured_queue_ids(account: str, names: set[str]) -> set[str]:
    rows = paginated(account, "queues")
    ids = {
        str(row.get("queue_id") or row.get("id"))
        for row in rows
        if str(row.get("queue_name") or row.get("name") or "") in names
        and (row.get("queue_id") or row.get("id"))
    }
    resolved_names = {
        str(row.get("queue_name") or row.get("name") or "")
        for row in rows
    }
    missing = names - resolved_names
    if missing:
        raise RuntimeError(f"Configured Queues missing from Cloudflare: {', '.join(sorted(missing))}")
    if not ids:
        raise RuntimeError("No configured Cloudflare Queue IDs were resolved")
    return ids


def query(workers: tuple[str, ...]) -> tuple[str, dict[str, str]]:
    definitions = ["$account: string", "$start: string", "$end: string", "$date: Date!"]
    variables: dict[str, str] = {}
    fields = []
    for index, worker in enumerate(workers):
        key = f"w{index}"
        definitions.append(f"${key}: string")
        variables[key] = worker
        fields.append(
            f"""{key}: workersInvocationsAdaptive(limit: 1, filter: {{
              scriptName: ${key}, datetime_geq: $start, datetime_leq: $end
            }}) {{ sum {{ requests errors }} }}"""
        )
    return f"""query DailyBudget({', '.join(definitions)}) {{
      viewer {{ accounts(filter: {{accountTag: $account}}) {{
        {' '.join(fields)}
        d1: d1AnalyticsAdaptiveGroups(
          limit: 10000, filter: {{date_geq: $date, date_leq: $date}}
        ) {{ sum {{rowsRead rowsWritten}} dimensions {{databaseId}} }}
        queues: queueMessageOperationsAdaptiveGroups(
          limit: 10000, filter: {{date_geq: $date, date_leq: $date}}
        ) {{ sum {{billableOperations}} dimensions {{queueId}} }}
      }} }}
    }}""", variables


def number(value: Any) -> int:
    return cloudflare_api.int_number(value)


def exceeded_cpu_payload(start: dt.datetime, end: dt.datetime, workers: tuple[str, ...]) -> dict[str, Any]:
    return {
        "queryId": "github-actions-daily-exceeded-cpu-by-worker",
        "dry": True,
        "view": "calculations",
        "limit": 2000,
        "ignoreSeries": True,
        "timeframe": {"from": int(start.timestamp() * 1000), "to": int(end.timestamp() * 1000)},
        "parameters": {
            "view": "calculations", "limit": 2000, "datasets": [],
            "filterCombination": "and",
            "filters": [
                {"kind": "group", "filterCombination": "or", "filters": [
                    {"kind": "filter", "key": "$workers.scriptName", "operation": "eq", "type": "string", "value": worker}
                    for worker in workers
                ]},
                {"kind": "filter", "key": "$workers.outcome", "operation": "eq", "type": "string", "value": "exceededCpu"},
            ],
            "calculations": [{"operator": "count", "alias": "exceeded_cpu_events"}],
            "groupBys": [{"type": "string", "value": "$workers.scriptName"}],
        },
    }


def exceeded_cpu_counts(data: dict[str, Any], workers: tuple[str, ...]) -> dict[str, int]:
    counts = {worker: 0 for worker in workers}
    for calculation in (((data.get("result") or {}).get("calculations")) or []):
        if not isinstance(calculation, dict) or calculation.get("alias") != "exceeded_cpu_events":
            continue
        for aggregate_row in calculation.get("aggregates") or []:
            if not isinstance(aggregate_row, dict):
                continue
            groups = aggregate_row.get("groups") or {}
            if isinstance(groups, list):
                groups = {str(item.get("key")): item.get("value") for item in groups if isinstance(item, dict)}
            worker = str(groups.get("$workers.scriptName") or "") if isinstance(groups, dict) else ""
            if worker in counts:
                value = aggregate_row.get("value", aggregate_row.get("count", 0))
                counts[worker] += number(value)
    return counts


def fetch_exceeded_cpu(account: str, start: dt.datetime, end: dt.datetime, workers: tuple[str, ...]) -> dict[str, int]:
    endpoint = f"{API}/accounts/{account}/workers/observability/telemetry/query"
    data = cloudflare_api.request_json(
        endpoint, token=TOKEN, user_agent="github-actions-daily-exceeded-cpu",
        method="POST", payload=exceeded_cpu_payload(start, end, workers),
        timeout=45, detail_limit=2000,
    )
    return exceeded_cpu_counts(data, workers)


def aggregate(
    row: dict[str, Any],
    workers: tuple[str, ...],
    dbs: set[str],
    queue_ids: set[str],
) -> dict[str, Any]:
    per_worker = {}
    errors = {}
    for index, worker in enumerate(workers):
        groups = row.get(f"w{index}") or []
        per_worker[worker] = sum(number((x.get("sum") or {}).get("requests")) for x in groups)
        errors[worker] = sum(number((x.get("sum") or {}).get("errors")) for x in groups)
    reads = writes = queue_operations = 0
    for group in row.get("d1") or []:
        dimensions = group.get("dimensions") or {}
        if str(dimensions.get("databaseId") or "").lower() not in dbs:
            continue
        sums = group.get("sum") or {}
        reads += number(sums.get("rowsRead"))
        writes += number(sums.get("rowsWritten"))
    for group in row.get("queues") or []:
        dimensions = group.get("dimensions") or {}
        if str(dimensions.get("queueId") or "") not in queue_ids:
            continue
        queue_operations += number((group.get("sum") or {}).get("billableOperations"))
    measured = sum(per_worker.values())
    return {
        "requests": measured,
        "measuredRequests": measured,
        "requestReserve": 0,
        "rowsRead": reads,
        "rowsWritten": writes,
        "queueOperations": queue_operations,
        "perWorkerRequests": per_worker,
        "perWorkerErrors": errors,
        "databaseCount": len(dbs),
        "queueCount": len(queue_ids),
    }


def projection_metadata(now: dt.datetime) -> dict[str, Any]:
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elapsed = max(1, min(DAY_SECONDS, int((now - start).total_seconds())))
    return {
        "method": "linear-from-utc-midnight",
        "periodSeconds": DAY_SECONDS,
        "elapsedSeconds": elapsed,
        "factor": DAY_SECONDS / elapsed,
        "minimumEnforcementSeconds": PROJECTION_MIN_ELAPSED_SECONDS,
        "enforceProjected": elapsed >= PROJECTION_MIN_ELAPSED_SECONDS,
    }


def project_daily_usage(actual: dict[str, Any], projection: dict[str, Any], reserve: int) -> dict[str, Any]:
    factor = float(projection["factor"])
    result = dict(actual)
    result["measuredRequests"] = math.ceil(number(actual.get("measuredRequests")) * factor)
    result["requestReserve"] = max(0, reserve)
    result["requests"] = result["measuredRequests"] + result["requestReserve"]
    for key in ("rowsRead", "rowsWritten", "queueOperations"):
        result[key] = math.ceil(number(actual.get(key)) * factor)
    return result


def measured_value(actual: dict[str, Any], key: str) -> int:
    return number(actual.get("measuredRequests" if key == "requests" else key))


def evaluate(
    actual: dict[str, Any],
    usage: dict[str, Any],
    limits: dict[str, int],
    enforce_projected: bool,
) -> tuple[list[str], dict[str, str]]:
    violations: list[str] = []
    sources: dict[str, str] = {}
    for key in ("requests", "rowsRead", "rowsWritten", "queueOperations"):
        if measured_value(actual, key) >= limits[key]:
            violations.append(key)
            sources[key] = "actual"
        elif enforce_projected and usage[key] >= limits[key]:
            violations.append(key)
            sources[key] = "projected"
    return violations, sources


def self_test() -> int:
    text, variables = query(("a", "b"))
    assert text.count("workersInvocationsAdaptive") == 2
    assert "queueMessageOperationsAdaptiveGroups" in text
    assert variables == {"w0": "a", "w1": "b"}
    cpu_payload = exceeded_cpu_payload(
        dt.datetime(2026, 7, 23, tzinfo=dt.timezone.utc),
        dt.datetime(2026, 7, 24, tzinfo=dt.timezone.utc), ("a", "b"),
    )
    assert cpu_payload["parameters"]["calculations"] == [{"operator": "count", "alias": "exceeded_cpu_events"}]
    cpu_counts = exceeded_cpu_counts({"result": {"calculations": [{
        "alias": "exceeded_cpu_events", "aggregates": [
            {"groups": {"$workers.scriptName": "a"}, "value": 3},
            {"groups": [{"key": "$workers.scriptName", "value": "b"}], "count": 1},
        ],
    }]}}, ("a", "b"))
    assert cpu_counts == {"a": 3, "b": 1}
    actual = aggregate(
        {
            "w0": [{"sum": {"requests": 10, "errors": 1}}],
            "w1": [{"sum": {"requests": 20, "errors": 0}}],
            "d1": [
                {"dimensions": {"databaseId": "x"}, "sum": {"rowsRead": 50, "rowsWritten": 2}},
                {"dimensions": {"databaseId": "other"}, "sum": {"rowsRead": 999, "rowsWritten": 999}},
            ],
            "queues": [
                {"dimensions": {"queueId": "q"}, "sum": {"billableOperations": 40}},
                {"dimensions": {"queueId": "other"}, "sum": {"billableOperations": 999}},
            ],
        },
        ("a", "b"),
        {"x"},
        {"q"},
    )
    projection = projection_metadata(dt.datetime(2026, 7, 23, 6, 0, tzinfo=dt.timezone.utc))
    usage = project_daily_usage(actual, projection, 5)
    assert projection["factor"] == 4
    assert projection["enforceProjected"] is True
    assert actual["measuredRequests"] == 30 and usage["measuredRequests"] == 120
    assert usage["requests"] == 125
    assert usage["rowsRead"] == 200 and usage["rowsWritten"] == 8
    assert usage["queueOperations"] == 160
    violations, sources = evaluate(
        actual,
        usage,
        {"requests": 126, "rowsRead": 201, "rowsWritten": 9, "queueOperations": 161},
        projection["enforceProjected"],
    )
    assert violations == [] and sources == {}
    violations, sources = evaluate(
        actual,
        usage,
        {"requests": 125, "rowsRead": 200, "rowsWritten": 8, "queueOperations": 160},
        projection["enforceProjected"],
    )
    assert violations == ["requests", "rowsRead", "rowsWritten", "queueOperations"]
    assert set(sources.values()) == {"projected"}

    warmup = projection_metadata(dt.datetime(2026, 7, 23, 0, 5, tzinfo=dt.timezone.utc))
    warmup_usage = project_daily_usage(actual, warmup, 5)
    assert warmup["factor"] == 288
    assert warmup["enforceProjected"] is False
    limits = {"requests": 126, "rowsRead": 201, "rowsWritten": 9, "queueOperations": 161}
    violations, sources = evaluate(actual, warmup_usage, limits, warmup["enforceProjected"])
    assert violations == [] and sources == {}
    actual_breach = {**actual, "rowsRead": 201}
    violations, sources = evaluate(actual_breach, warmup_usage, limits, warmup["enforceProjected"])
    assert violations == ["rowsRead"] and sources == {"rowsRead": "actual"}

    print("daily projected budget self-test passed")
    return 0


def main() -> int:
    if "--self-test" in sys.argv:
        return self_test()
    if not TOKEN or not ACCOUNT or not WORKERS or not CONFIGS or any(value <= 0 for value in LIMITS.values()):
        raise RuntimeError("Cloudflare token, account ID, Workers, config globs and positive budgets are required")

    dbs, queue_names = configured_resources()
    queue_ids = configured_queue_ids(ACCOUNT, queue_names)
    now = dt.datetime.now(dt.timezone.utc)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    date = start.date().isoformat()
    document, worker_variables = query(WORKERS)
    body = api(
        f"{API}/graphql",
        {
            "query": document,
            "variables": {
                "account": ACCOUNT,
                "start": start.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "end": now.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "date": date,
                **worker_variables,
            },
        },
    )
    accounts = (((body.get("data") or {}).get("viewer") or {}).get("accounts") or [])
    if len(accounts) != 1:
        raise RuntimeError(f"Expected one GraphQL account row, got {len(accounts)}")
    actual = aggregate(accounts[0], WORKERS, dbs, queue_ids)
    today_cpu = fetch_exceeded_cpu(ACCOUNT, start, now, WORKERS)
    yesterday_start = start - dt.timedelta(days=1)
    yesterday_end = start - dt.timedelta(milliseconds=1)
    yesterday_cpu = fetch_exceeded_cpu(ACCOUNT, yesterday_start, yesterday_end, WORKERS)
    today_cpu_total = sum(today_cpu.values())
    yesterday_cpu_total = sum(yesterday_cpu.values())
    projection = projection_metadata(now)
    usage = project_daily_usage(actual, projection, REQUEST_RESERVE)
    violations, violation_sources = evaluate(actual, usage, LIMITS, projection["enforceProjected"])
    report = {
        "date": date,
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "actualUsage": actual,
        "usage": usage,
        "projection": projection,
        "limits": LIMITS,
        "violations": violations + (["exceededCpu"] if today_cpu_total else []),
        "violationSources": violation_sources,
        "cpuExceeded": {
            "todayUtc": today_cpu_total,
            "previousDayUtc": yesterday_cpu_total,
            "perWorkerTodayUtc": today_cpu,
            "perWorkerPreviousDayUtc": yesterday_cpu,
            "limit": CPU_EXCEEDED_LIMIT,
        },
        "source": "Cloudflare GraphQL usage query plus configured Queue metadata lookup",
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "daily-usage.json").write_text(json.dumps(report, indent=2) + "\n")

    labels = {
        "requests": "Worker and Pages requests",
        "rowsRead": "D1 rows read",
        "rowsWritten": "D1 rows written",
        "queueOperations": "Queue billable operations",
    }
    if projection["enforceProjected"]:
        enforcement = "active"
    else:
        enforcement = (
            f"warm-up until {projection['minimumEnforcementSeconds']:,} observed seconds; "
            "actual limit breaches still fail immediately"
        )
    lines = [
        "## Cloudflare projected UTC daily budgets", "",
        f"- Date: `{date}`",
        f"- Observed UTC seconds: `{projection['elapsedSeconds']:,}` / `{projection['periodSeconds']:,}`",
        f"- Projection: `{projection['method']}` (`{projection['factor']:.3f}x`)",
        f"- Projection enforcement: `{enforcement}`",
        f"- D1 databases: `{len(dbs)}`",
        f"- Queues: `{len(queue_ids)}`",
        f"- Actual Worker requests so far: `{actual['measuredRequests']:,}`",
        f"- Projected additional request reserve: `{usage['requestReserve']:,}`", "",
        "| Metric | Actual to now | Projected 24h | Limit | Headroom | Status |",
        "|---|---:|---:|---:|---:|---|",
    ]
    for key in ("requests", "rowsRead", "rowsWritten", "queueOperations"):
        actual_value = measured_value(actual, key)
        projected_value, limit = usage[key], LIMITS[key]
        source = violation_sources.get(key)
        if source:
            status = f"VIOLATION ({source})"
        elif not projection["enforceProjected"] and projected_value >= limit:
            status = "WARMUP"
        else:
            status = "OK"
        lines.append(
            f"| {labels[key]} | {actual_value:,} | {projected_value:,} | {limit:,} | "
            f"{max(0, limit - projected_value):,} | {status} |"
        )
    summary = "\n".join(lines) + "\n"
    cpu_delta = today_cpu_total - yesterday_cpu_total
    cpu_rows = [
        "", "### Workers CPU exceeded resources (UTC day)", "",
        f"- Limit: **0/day** · today: **{today_cpu_total:,}** · previous day: **{yesterday_cpu_total:,}** · delta: **{cpu_delta:+,}** · status: **{'WARNING' if today_cpu_total else 'OK'}**",
        "", "| Worker | Today UTC | Previous day UTC | Change |", "|---|---:|---:|---:|",
    ]
    for worker in WORKERS:
        today_value = today_cpu.get(worker, 0)
        previous_value = yesterday_cpu.get(worker, 0)
        cpu_rows.append(f"| `{worker}` | {today_value:,} | {previous_value:,} | {today_value - previous_value:+,} |")
    summary += "\n".join(cpu_rows) + "\n"
    (OUT / "summary.md").write_text(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            output.write(summary)
    print("DAILY_USAGE=" + json.dumps(report, separators=(",", ":")))
    if today_cpu_total:
        print(f"::warning title=Cloudflare CPU exceeded events::todayUtc={today_cpu_total} previousDayUtc={yesterday_cpu_total} delta={today_cpu_total - yesterday_cpu_total}")
    for key in violations:
        source = violation_sources[key]
        actual_value = measured_value(actual, key)
        value = actual_value if source == "actual" else usage[key]
        print(
            f"::error title=Cloudflare daily budget exceeded::"
            f"{labels[key]}={value} {source} limit={LIMITS[key]} "
            f"actual={actual_value} projected={usage[key]}"
        )
    return 1 if violations or today_cpu_total else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"::error title=Cloudflare daily budget audit::{str(error).replace(chr(10), ' ')[:1000]}")
        raise

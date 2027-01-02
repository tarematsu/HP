"""Account-wide Cloudflare included-usage audit and daily projection."""

from __future__ import annotations

import datetime as dt
import glob
import json
import math
import os
from pathlib import Path
from typing import Any, Iterable

import cloudflare_api


def csv_env(name: str, default: str = "") -> tuple[str, ...]:
    return tuple(value.strip() for value in os.environ.get(name, default).split(",") if value.strip())


API = "https://api.cloudflare.com/client/v4"
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
WORKER = os.environ.get("CLOUDFLARE_RUNTIME_WORKER", "sh-runtime-orchestrator").strip()
CONFIGS = csv_env("CLOUDFLARE_CONFIG_GLOBS")
EXTRA_BUCKETS = csv_env("CLOUDFLARE_STORAGE_BUCKETS")
DO_BINDINGS = csv_env("CLOUDFLARE_DO_BINDINGS", "BUDDIES_COLLECTOR_COORDINATOR")
OUT = Path(os.environ.get("FREE_TIER_USAGE_OUTPUT_DIR", "free-tier-usage"))
GB = 1_000_000_000

LIMITS = {
    "queueOperations": 10_000,
    "doRequests": 100_000,
    "doActiveGbSeconds": 13_000.0,
    "doRowsRead": 5_000_000,
    "doRowsWritten": 100_000,
    "doStoredBytes": 5 * GB,
    "r2ClassAOperations": 1_000_000,
    "r2ClassBOperations": 10_000_000,
    "r2StoredBytes": 10 * GB,
    "kvReads": 100_000,
    "kvWrites": 1_000,
    "kvDeletes": 1_000,
    "kvLists": 1_000,
    "kvStoredBytes": 1_000_000_000,
}
R2_CLASS_A = frozenset(value.lower() for value in (
    "ListBuckets", "PutBucket", "ListObjects", "PutObject", "CopyObject",
    "CompleteMultipartUpload", "CreateMultipartUpload", "LifecycleStorageTierTransition",
    "ListMultipartUploads", "UploadPart", "UploadPartCopy", "ListParts",
    "PutBucketEncryption", "PutBucketCors", "PutBucketLifecycleConfiguration",
))
R2_CLASS_B = frozenset(value.lower() for value in (
    "HeadBucket", "HeadObject", "GetObject", "UsageSummary", "GetBucketEncryption",
    "GetBucketLocation", "GetBucketCors", "GetBucketLifecycleConfiguration",
))
_ACCOUNT_SCOPE = "account"
_DAY_SECONDS = 24 * 60 * 60
_PROJECTION_METHOD = "linear-from-utc-midnight"
_PROJECTION_MIN_ELAPSED_SECONDS = max(
    0,
    int(os.environ.get("FREE_TIER_PROJECTION_MIN_ELAPSED_SECONDS", "3600")),
)
_DAILY_RATE_METRICS = (
    "queueOperations", "doRequests", "doActiveGbSeconds", "doRowsRead",
    "doRowsWritten", "kvReads", "kvWrites", "kvDeletes", "kvLists",
)
_MONTHLY_OR_STATE_METRICS = tuple(key for key in LIMITS if key not in _DAILY_RATE_METRICS)


def _request(url: str, *, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    return cloudflare_api.request_json(
        url, token=TOKEN, user_agent="github-actions-cloudflare-free-tier-budget", payload=payload
    )


def api(payload: dict[str, Any]) -> dict[str, Any]:
    return _request(f"{API}/graphql", payload=payload)


def queue_names_by_id() -> tuple[dict[str, str], str | None]:
    names: dict[str, str] = {}
    try:
        page = 1
        while True:
            body = _request(f"{API}/accounts/{ACCOUNT}/queues?page={page}&per_page=50")
            rows = body.get("result") or []
            for row in rows:
                queue_id = str(row.get("queue_id") or row.get("id") or "").strip()
                queue_name = str(row.get("queue_name") or row.get("name") or "").strip()
                if queue_id and queue_name:
                    names[queue_id] = queue_name
            info = body.get("result_info") or {}
            total_pages = int(info.get("total_pages") or 1)
            if not rows or page >= total_pages:
                break
            page += 1
        return names, None
    except (RuntimeError, TypeError, ValueError) as error:
        # Queue-name lookup is diagnostic enrichment. Budget enforcement must
        # continue with opaque queue IDs when this endpoint is unavailable.
        return {}, str(error)[:500]


def configured_resources() -> tuple[set[str], set[str]]:
    queues: set[str] = set()
    buckets = set(EXTRA_BUCKETS)
    files = 0
    for pattern in CONFIGS:
        for name in glob.glob(pattern, recursive=True):
            path = Path(name)
            if not path.is_file():
                continue
            files += 1
            config = json.loads(path.read_text(encoding="utf-8"))
            queue_config = config.get("queues") or {}
            consumers = queue_config.get("consumers") or []
            queues.update(str(row["queue"]) for row in consumers if row.get("queue"))
            queues.update(str(row["dead_letter_queue"]) for row in consumers if row.get("dead_letter_queue"))
            queues.update(str(row["queue"]) for row in queue_config.get("producers") or [] if row.get("queue"))
            buckets.update(str(row["bucket_name"]) for row in config.get("r2_buckets") or [] if row.get("bucket_name"))
    if not files or not queues or not buckets:
        raise RuntimeError("CLOUDFLARE_CONFIG_GLOBS did not resolve repository Queue and R2 resources")
    return queues, buckets


def graphql_document() -> str:
    return """query FreeTierBudget($account: string, $day: Date!, $now: Time!, $monthStart: Time!, $storageDay: Date!) {
      viewer { accounts(filter: {accountTag: $account}) {
        queues: queueMessageOperationsAdaptiveGroups(limit: 10000, filter: {date_geq: $day, date_leq: $day}) {
          sum { billableOperations }
          dimensions { queueID actionType consumerType }
        }
        r2ops: r2OperationsAdaptiveGroups(limit: 10000, filter: {datetime_geq: $monthStart, datetime_leq: $now}) {
          sum { requests } dimensions { actionType }
        }
        r2storage: r2StorageAdaptiveGroups(limit: 10000, filter: {datetime_geq: $monthStart, datetime_leq: $now}, orderBy: [datetime_DESC]) {
          max { payloadSize metadataSize } dimensions { bucketName datetime }
        }
        doInvocations: durableObjectsInvocationsAdaptiveGroups(limit: 10000, filter: {date_geq: $day, date_leq: $day}) {
          sum { requests }
        }
        doPeriodic: durableObjectsPeriodicGroups(limit: 10000, filter: {date_geq: $day, date_leq: $day}) {
          sum { duration rowsRead rowsWritten }
        }
        doStorage: durableObjectsSqlStorageGroups(limit: 10000, filter: {date_geq: $storageDay, date_leq: $day}, orderBy: [datetime_DESC]) {
          max { storedBytes } dimensions { namespaceId datetime }
        }
        kvOperations: kvOperationsAdaptiveGroups(limit: 10000, filter: {date_geq: $day, date_leq: $day}) {
          sum { requests } dimensions { actionType }
        }
        kvStorage: kvStorageAdaptiveGroups(limit: 10000, filter: {date_geq: $storageDay, date_leq: $day}, orderBy: [date_DESC]) {
          max { keyCount byteCount } dimensions { date }
        }
      }}
    }"""


def metric(value: Any) -> float:
    return cloudflare_api.metric(value)


def count(value: Any) -> int:
    return int(metric(value))


def storage_bytes(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    return int(parsed) if math.isfinite(parsed) and parsed >= 0 else None


def latest_size(groups: Any, time_key: str, *size_keys: str) -> int | None:
    latest: tuple[str, int] | None = None
    for group in groups or []:
        observed_at = str((group.get("dimensions") or {}).get(time_key) or "")
        values = [storage_bytes((group.get("max") or {}).get(key)) for key in size_keys]
        if not observed_at or any(value is None for value in values):
            continue
        candidate = (observed_at, sum(values))
        if latest is None or candidate > latest:
            latest = candidate
    return latest[1] if latest is not None else None


def r2_storage_snapshot(groups: Any, expected_buckets: Iterable[str] = ()) -> dict[str, Any]:
    # Gauges are bucket-level. Select each bucket's latest complete sample, then
    # sum those samples; the newest account-wide row is not an account total.
    by_bucket: dict[str, list[dict[str, Any]]] = {}
    for group in groups or []:
        bucket = str((group.get("dimensions") or {}).get("bucketName") or "")
        if bucket:
            by_bucket.setdefault(bucket, []).append(group)
    rows = []
    missing = []
    for bucket in sorted(set(by_bucket) | set(expected_buckets)):
        valid = [row for row in by_bucket.get(bucket, [])
                 if latest_size([row], "datetime", "payloadSize", "metadataSize") is not None]
        if not valid:
            missing.append(bucket)
            continue
        latest = max(valid, key=lambda row: (row.get("dimensions") or {}).get("datetime", ""))
        rows.append({"bucket": bucket, "observedAt": latest["dimensions"]["datetime"],
                     "bytes": latest_size([latest], "datetime", "payloadSize", "metadataSize")})
    return {"bytes": sum(row["bytes"] for row in rows) if rows and not missing else None,
            "buckets": rows, "missingBuckets": missing}


def do_storage_snapshot(groups: Any) -> dict[str, Any]:
    # The included 5GB allowance is SQLite storage. The legacy KV dataset can
    # legitimately be empty while these namespaces retain several MB of data.
    namespaces: dict[str, tuple[str, int]] = {}
    missing: set[str] = set()
    for group in groups or []:
        dimensions = group.get("dimensions") or {}
        namespace = str(dimensions.get("namespaceId") or "")
        observed_at = str(dimensions.get("datetime") or "")
        size = storage_bytes((group.get("max") or {}).get("storedBytes"))
        if not namespace:
            continue
        if not observed_at or size is None:
            missing.add(namespace)
            continue
        candidate = (observed_at, size)
        if candidate > namespaces.get(namespace, ("", 0)):
            namespaces[namespace] = candidate
    missing -= namespaces.keys()
    times = [sample[0] for sample in namespaces.values()]
    return {"bytes": sum(sample[1] for sample in namespaces.values()) if namespaces and not missing else None,
            "namespaceCount": len(namespaces), "missingNamespaceCount": len(missing),
            "observedFrom": min(times) if times else None, "observedTo": max(times) if times else None}


def display_usage(value: Any) -> str:
    return "UNKNOWN" if value is None else f"{value:,}"


def queue_operation_breakdown(
    groups: Any,
    names_by_id: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    names = names_by_id or {}
    combined: dict[tuple[str, str, str], int] = {}
    for group in groups or []:
        dimensions = group.get("dimensions") or {}
        queue_id = str(dimensions.get("queueID") or "unknown").strip() or "unknown"
        action_type = str(dimensions.get("actionType") or "unknown").strip() or "unknown"
        consumer_type = str(dimensions.get("consumerType") or "").strip()
        key = (queue_id, action_type, consumer_type)
        combined[key] = combined.get(key, 0) + count(
            (group.get("sum") or {}).get("billableOperations")
        )
    rows = [
        {
            "queueId": queue_id,
            "queueName": names.get(queue_id),
            "actionType": action_type,
            "consumerType": consumer_type or None,
            "actualOperations": operations,
        }
        for (queue_id, action_type, consumer_type), operations in combined.items()
        if operations > 0
    ]
    return sorted(
        rows,
        key=lambda row: (
            -int(row["actualOperations"]),
            str(row["queueName"] or row["queueId"]),
            str(row["actionType"]),
            str(row["consumerType"] or ""),
        ),
    )


def projected_queue_breakdown(
    rows: list[dict[str, Any]],
    projection: dict[str, Any],
) -> list[dict[str, Any]]:
    factor = float(projection["factor"])
    return [
        {
            **row,
            "projectedOperations": math.ceil(metric(row.get("actualOperations")) * factor),
        }
        for row in rows
    ]


def _durable_object_duration_gb_seconds(groups: Any) -> float:
    duration = active_microseconds = 0.0
    has_duration = False
    for group in groups or []:
        sums = group.get("sum") or {}
        if "duration" in sums:
            has_duration = True
            duration += metric(sums.get("duration"))
        else:
            active_microseconds += metric(sums.get("activeTime"))
    return round(duration if has_duration else active_microseconds / 1_000_000 * 0.128, 3)


def aggregate(row: dict[str, Any], expected_buckets: Iterable[str] = ()) -> dict[str, Any]:
    usage: dict[str, Any] = {key: 0 for key in LIMITS}
    usage["queueOperations"] = sum(
        count((group.get("sum") or {}).get("billableOperations"))
        for group in row.get("queues") or []
    )

    unknown_r2: set[str] = set()
    for group in row.get("r2ops") or []:
        action = str((group.get("dimensions") or {}).get("actionType") or "").lower()
        requests = count((group.get("sum") or {}).get("requests"))
        if action in R2_CLASS_B:
            usage["r2ClassBOperations"] += requests
        else:
            usage["r2ClassAOperations"] += requests
            if action and action not in R2_CLASS_A:
                unknown_r2.add(action)
    usage["r2StoredBytes"] = r2_storage_snapshot(row.get("r2storage"), expected_buckets)["bytes"]

    usage["doRequests"] = sum(
        count((group.get("sum") or {}).get("requests"))
        for group in row.get("doInvocations") or []
    )
    usage["doActiveGbSeconds"] = _durable_object_duration_gb_seconds(row.get("doPeriodic"))
    for group in row.get("doPeriodic") or []:
        sums = group.get("sum") or {}
        usage["doRowsRead"] += count(sums.get("rowsRead"))
        usage["doRowsWritten"] += count(sums.get("rowsWritten"))
    usage["doStoredBytes"] = do_storage_snapshot(row.get("doStorage"))["bytes"]

    operation_keys = {"read": "kvReads", "write": "kvWrites", "delete": "kvDeletes", "list": "kvLists"}
    for group in row.get("kvOperations") or []:
        action = str((group.get("dimensions") or {}).get("actionType") or "").lower()
        if key := operation_keys.get(action):
            usage[key] += count((group.get("sum") or {}).get("requests"))
    usage["kvStoredBytes"] = latest_size(row.get("kvStorage"), "date", "byteCount")
    usage["unknownR2ActionsChargedAsClassA"] = sorted(unknown_r2)
    return usage


def projection_metadata(now: dt.datetime) -> dict[str, Any]:
    elapsed = int((now - now.replace(hour=0, minute=0, second=0, microsecond=0)).total_seconds())
    elapsed = max(1, min(_DAY_SECONDS, elapsed))
    return {
        "method": _PROJECTION_METHOD,
        "periodSeconds": _DAY_SECONDS,
        "elapsedSeconds": elapsed,
        "factor": _DAY_SECONDS / elapsed,
        "minimumEnforcementSeconds": _PROJECTION_MIN_ELAPSED_SECONDS,
        "enforceProjected": elapsed >= _PROJECTION_MIN_ELAPSED_SECONDS,
        "projectedMetrics": list(_DAILY_RATE_METRICS),
    }


def project_daily_allowances(actual: dict[str, Any], projection: dict[str, Any]) -> dict[str, Any]:
    projected = dict(actual)
    factor = float(projection["factor"])
    for key in _DAILY_RATE_METRICS:
        value = metric(actual.get(key)) * factor
        projected[key] = round(value, 3) if key == "doActiveGbSeconds" else math.ceil(value)
    return projected


def evaluate(
    actual: dict[str, Any],
    usage: dict[str, Any],
    enforce_projected: bool,
) -> list[str]:
    return [
        key for key, limit in LIMITS.items()
        if actual.get(key) is not None and usage.get(key) is not None
        and (float(actual[key]) >= float(limit)
             or (enforce_projected and float(usage[key]) >= float(limit)))
    ]


def usage_basis(key: str) -> str:
    if key in _DAILY_RATE_METRICS:
        return "24h projection"
    return "month-to-date" if key in {"r2ClassAOperations", "r2ClassBOperations"} else "observed state"


def self_test() -> int:
    document = graphql_document()
    assert "kvStorage: kvStorageAdaptiveGroups(limit: 10000, filter: {date_geq: $storageDay, date_leq: $day}" in document
    for resource_identifier in ("queueId",):
        assert resource_identifier not in document
    assert "dimensions { bucketName datetime }" in document
    assert "dimensions { namespaceId datetime }" in document
    assert "durableObjectsSqlStorageGroups" in document
    assert "pipelineId" not in document and "activeTime" not in document
    assert "sum { duration rowsRead rowsWritten }" in document
    assert "dimensions { queueID actionType consumerType }" in document

    queue_groups = [
        {
            "dimensions": {
                "queueID": "queue-a",
                "actionType": "WriteMessage",
                "consumerType": None,
            },
            "sum": {"billableOperations": 10},
        },
        {
            "dimensions": {
                "queueID": "queue-a",
                "actionType": "ReadMessage",
                "consumerType": "worker",
            },
            "sum": {"billableOperations": 12},
        },
        {
            "dimensions": {
                "queueID": "queue-a",
                "actionType": "DeleteMessage",
                "consumerType": "worker",
            },
            "sum": {"billableOperations": 8},
        },
    ]
    actual = aggregate({
        "queues": queue_groups,
        "r2ops": [
            {"dimensions": {"actionType": "PutObject"}, "sum": {"requests": 2}},
            {"dimensions": {"actionType": "GetObject"}, "sum": {"requests": 5}},
        ],
        "r2storage": [{"dimensions": {"bucketName": "bucket-a", "datetime": "2026-07-23T00:00:00Z"}, "max": {"payloadSize": 100, "metadataSize": 5}}],
        "doInvocations": [{"sum": {"requests": 10}}],
        "doPeriodic": [{"sum": {"duration": 2.5, "rowsRead": 2, "rowsWritten": 1}}],
        "doStorage": [{"dimensions": {"namespaceId": "namespace-a", "datetime": "2026-07-23T00:00:00Z"}, "max": {"storedBytes": 50}}],
        "kvOperations": [
            {"dimensions": {"actionType": "read"}, "sum": {"requests": 7}},
            {"dimensions": {"actionType": "write"}, "sum": {"requests": 1}},
        ],
        "kvStorage": [{"dimensions": {"date": "2026-07-23"}, "max": {"byteCount": 200}}],
    })
    breakdown = queue_operation_breakdown(queue_groups, {"queue-a": "stationhead-test"})
    assert sum(row["actualOperations"] for row in breakdown) == actual["queueOperations"] == 30
    assert breakdown[0]["queueName"] == "stationhead-test"
    assert {row["actionType"] for row in breakdown} == {
        "WriteMessage", "ReadMessage", "DeleteMessage",
    }

    projection = projection_metadata(dt.datetime(2026, 7, 23, 6, 0, tzinfo=dt.timezone.utc))
    projected = project_daily_allowances(actual, projection)
    projected_breakdown = projected_queue_breakdown(breakdown, projection)
    assert projection["factor"] == 4
    assert projected["queueOperations"] == 120 and projected["doRequests"] == 40
    assert sum(row["projectedOperations"] for row in projected_breakdown) == 120
    assert projected["doActiveGbSeconds"] == 10.0
    assert projected["doRowsRead"] == 8 and projected["doRowsWritten"] == 4
    assert projected["kvReads"] == 28 and projected["kvWrites"] == 4
    for key in _MONTHLY_OR_STATE_METRICS:
        assert projected[key] == actual[key], key
    assert actual["r2ClassAOperations"] == 2 and actual["r2ClassBOperations"] == 5
    assert actual["r2StoredBytes"] == 105 and actual["doStoredBytes"] == 50
    assert actual["kvStoredBytes"] == 200 and evaluate(actual, actual, True) == []
    warmup = projection_metadata(dt.datetime(2026, 7, 23, 0, 15, tzinfo=dt.timezone.utc))
    warmup_actual = {**actual, "queueOperations": 200}
    warmup_usage = project_daily_allowances(warmup_actual, warmup)
    assert warmup["enforceProjected"] is False
    assert warmup_usage["queueOperations"] > LIMITS["queueOperations"]
    assert evaluate(warmup_actual, warmup_usage, warmup["enforceProjected"]) == []
    actual_breach = {**actual, "queueOperations": LIMITS["queueOperations"]}
    assert evaluate(actual_breach, warmup_usage, warmup["enforceProjected"]) == ["queueOperations"]
    assert _durable_object_duration_gb_seconds([{"sum": {"activeTime": 1_000_000}}]) == 0.128
    print("account-wide discovery-free audit self-test passed")
    return 0


def main() -> int:
    if not all((TOKEN, ACCOUNT, CONFIGS, WORKER, DO_BINDINGS)):
        raise RuntimeError(
            "Cloudflare token, resolved account ID, runtime Worker, config globs, and DO bindings are required"
        )

    configured_queue_names, buckets = configured_resources()
    now = dt.datetime.now(dt.timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    body = api({
        "query": graphql_document(),
        "variables": {
            "account": ACCOUNT,
            "day": day_start.date().isoformat(),
            # Storage gauges can arrive after UTC midnight; retain the prior day.
            "storageDay": (day_start - dt.timedelta(days=1)).date().isoformat(),
            "now": now.isoformat().replace("+00:00", "Z"),
            "monthStart": day_start.replace(day=1).isoformat().replace("+00:00", "Z"),
        },
    })
    accounts = (((body.get("data") or {}).get("viewer") or {}).get("accounts") or [])
    if len(accounts) != 1:
        raise RuntimeError(f"Expected one GraphQL account row, got {len(accounts)}")

    account_row = accounts[0]
    actual = aggregate(account_row, buckets)
    unavailable = [key for key in LIMITS if actual[key] is None]
    storage = r2_storage_snapshot(account_row.get("r2storage"), buckets)
    do_storage = do_storage_snapshot(account_row.get("doStorage"))
    projection = projection_metadata(now)
    usage = project_daily_allowances(actual, projection)
    violations = evaluate(actual, usage, projection["enforceProjected"])

    names_by_id, queue_name_lookup_error = queue_names_by_id()
    queue_rows = projected_queue_breakdown(
        queue_operation_breakdown(account_row.get("queues"), names_by_id),
        projection,
    )
    breakdown_actual = sum(int(row["actualOperations"]) for row in queue_rows)
    unresolved_configured = sorted(configured_queue_names - set(names_by_id.values())) if names_by_id else []
    queue_breakdown = {
        "actualTotal": breakdown_actual,
        "accountTotal": int(actual["queueOperations"]),
        "difference": int(actual["queueOperations"]) - breakdown_actual,
        "queueNameLookupError": queue_name_lookup_error,
        "unresolvedConfiguredQueues": unresolved_configured,
        "rows": queue_rows,
    }

    report = {
        "generatedAt": now.isoformat().replace("+00:00", "Z"),
        "worker": WORKER,
        "scope": _ACCOUNT_SCOPE,
        "usageKind": "mixed-daily-projection-and-period-actual",
        "actualUsage": actual,
        "unavailableMetrics": unavailable,
        "r2StorageSnapshot": storage,
        "doStorageSnapshot": do_storage,
        "usage": usage,
        "projection": projection,
        "queueOperationsBreakdown": queue_breakdown,
        "resourceCounts": {
            "queues": len(configured_queue_names),
            "durableObjectNamespaces": len(DO_BINDINGS),
            "r2Buckets": len(buckets),
        },
        "limits": LIMITS,
        "violations": violations,
        "policy": (
            "Account-wide usage capped at 100% of Cloudflare free/no-charge allowances; "
            "daily operation meters are linearly projected from UTC midnight while "
            "monthly and stored-state meters remain unprojected"
        ),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "free-tier-usage.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    lines = [
        "## Account-wide Cloudflare free-tier 100% budgets",
        "",
        f"- Generated: `{report['generatedAt']}`",
        f"- Elapsed UTC day: `{projection['elapsedSeconds']:,}` seconds",
        f"- Daily 24-hour projection factor: `{projection['factor']:.3g}x`",
        (
            "- Projection enforcement: `active`"
            if projection["enforceProjected"]
            else f"- Projection enforcement: `warm-up until {projection['minimumEnforcementSeconds']:,} elapsed seconds`; actual breaches still fail immediately"
        ),
        "- Daily meters: projected from 00:00 UTC to 24 hours",
        "- Monthly and storage meters: unprojected observed values",
        "",
        "| Metric | Actual to date | Budget value | Usage | Previous-day delta | Basis | Limit | Status |",
        "|---|---:|---:|---:|---:|---|---:|---|",
    ]
    for key, limit in LIMITS.items():
        budget_value = usage[key]
        usage_percent = "UNKNOWN" if key in unavailable else f"{100 * float(budget_value) / float(limit):.2f}%"
        status = (
            "UNKNOWN" if key in unavailable else "VIOLATION" if key in violations
            else "WARNING" if float(budget_value) >= float(limit) * 0.8
            else ("WARMUP" if key in _DAILY_RATE_METRICS and not projection["enforceProjected"] and float(budget_value) >= float(limit) else "OK")
        )
        lines.append(
            f"| {key} | {display_usage(actual[key])} | {display_usage(budget_value)} | {usage_percent} | unavailable (no daily history query) | {usage_basis(key)} | "
            f"{limit:,} | {status} |"
        )

    lines.extend(["", "### R2 storage measurement coverage", "",
                  "Latest complete sample per bucket; values are summed across buckets.", "",
                  "| Bucket | Observed at | Bytes |", "|---|---|---:|"])
    for item in storage["buckets"]:
        lines.append(f"| {item['bucket']} | {item['observedAt']} | {item['bytes']:,} |")
    for bucket in storage["missingBuckets"]:
        lines.append(f"| {bucket} | unavailable | UNKNOWN |")
    lines.extend(["", "### SQLite Durable Object storage coverage", "",
                  f"- Namespaces with complete samples: {do_storage['namespaceCount']}",
                  f"- Sample window: {do_storage['observedFrom'] or 'unavailable'} to {do_storage['observedTo'] or 'unavailable'}",
                  f"- Missing namespace samples: {do_storage['missingNamespaceCount']}"])
    lines.extend([
        "", "### Free-tier metrics unavailable", "",
        "| Metric | Allowance | Current | Usage | Previous-day delta | Reason |",
        "|---|---:|---:|---:|---:|---|",
        "| Workers AI Neurons | 10,000/day | unavailable | unavailable | unavailable | No Workers AI usage field is exposed by the analytics query used by this audit; this run does not have a verified AI usage endpoint contract. |",
        "| Pages builds | 500/month | unavailable | unavailable | unavailable | Pages build usage is not returned by the Workers/D1 GraphQL analytics query; deployment workflow run count is not equivalent to Cloudflare Pages builds. |",
        "| Pages requests | plan-dependent | unavailable | unavailable | unavailable | Pages request analytics are separate from the configured Worker invocation dataset used here. |",
    ])
    if unavailable:
        lines.append("\nUnavailable storage metrics: " + ", ".join(unavailable))

    lines.extend([
        "",
        "### Queue operation breakdown",
        "",
        f"- Breakdown coverage: `{breakdown_actual:,}` / `{int(actual['queueOperations']):,}` actual operations",
    ])
    if queue_name_lookup_error:
        lines.append(f"- Queue-name lookup unavailable; displaying queue IDs: `{queue_name_lookup_error}`")
    if unresolved_configured:
        lines.append(f"- Configured queue names not returned by the API: `{', '.join(unresolved_configured)}`")
    lines.extend([
        "",
        "| Queue | Queue ID | Action | Consumer | Actual | Projected 24h |",
        "|---|---|---|---|---:|---:|",
    ])
    for row in queue_rows[:50]:
        lines.append(
            f"| {row['queueName'] or 'unresolved'} | `{row['queueId']}` | "
            f"{row['actionType']} | {row['consumerType'] or '-'} | "
            f"{int(row['actualOperations']):,} | {int(row['projectedOperations']):,} |"
        )
    if not queue_rows:
        lines.append("| - | - | - | - | 0 | 0 |")

    summary = "\n".join(lines) + "\n"
    (OUT / "summary.md").write_text(summary, encoding="utf-8")
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as output:
            output.write(summary)

    print("FREE_TIER_USAGE=" + json.dumps(report, separators=(",", ":")))
    if queue_breakdown["difference"] != 0:
        print(
            "::warning title=Cloudflare Queue breakdown coverage::"
            f"account={queue_breakdown['accountTotal']} breakdown={queue_breakdown['actualTotal']} "
            f"difference={queue_breakdown['difference']}"
        )
    for key in violations:
        print(
            f"::error title=Cloudflare free-tier budget exceeded::{key} "
            f"actual={actual[key]} budgetValue={usage[key]} "
            f"basis={usage_basis(key)} limit={LIMITS[key]}"
        )
    for key, limit in LIMITS.items():
        if key not in unavailable and key not in violations and float(usage[key]) >= float(limit) * 0.8:
            print(
                f"::warning title=Cloudflare free-tier budget at 80%::{key} "
                f"usage={usage[key]} limit={limit}"
            )
    for key in unavailable:
        print(f"::error title=Cloudflare storage measurement unavailable::{key}: no complete storage sample")
    return 1 if violations or unavailable else 0

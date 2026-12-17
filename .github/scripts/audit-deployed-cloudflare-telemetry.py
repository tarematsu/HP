#!/usr/bin/env python3
"""Audit active Worker versions and currently registered Cron triggers."""

from __future__ import annotations

import datetime as dt
import importlib.util
import json
import math
import os
import sys
import urllib.parse
from pathlib import Path
from typing import Any, Iterable

SCRIPT_DIR = Path(__file__).resolve().parent
AUDIT_PATH = SCRIPT_DIR / "audit-cloudflare-telemetry.py"
SPEC = importlib.util.spec_from_file_location("cloudflare_telemetry_audit", AUDIT_PATH)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError(f"Could not load telemetry audit from {AUDIT_PATH}")
audit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(audit)

DEPLOYMENT_COVERAGE_GRACE_SECONDS = max(
    0,
    int(os.environ.get("DEPLOYMENT_COVERAGE_GRACE_SECONDS", "900")),
)

# Cloudflare telemetry reports Cron Trigger invocations as eventType=scheduled.
# Normalize that representation so Cron recovery and CPU policy are applied to
# the invocation class that actually produced the event. Keep the default Cron
# budget identical to the declared HTTP/Cron policy; an explicit environment
# override remains available when Cloudflare policy intentionally differs.
_CRON_CPU_BUDGET_MS = float(os.environ.get(
    "CRON_CPU_BUDGET_MS",
    str(audit.STATELESS_CPU_BUDGET_MS),
))
_original_invocation_class = audit.invocation_class
_original_cpu_budget_ms = audit.cpu_budget_ms


def _invocation_class(event: dict[str, object]) -> str:
    metadata, workers = audit.fields(event)
    event_type = str(workers.get("eventType") or metadata.get("origin") or "").strip().lower()
    if event_type == "scheduled":
        return "cron"
    return _original_invocation_class(event)


def _cpu_budget_ms(event: dict[str, object]) -> float:
    if audit.invocation_class(event) == "cron":
        return _CRON_CPU_BUDGET_MS
    return _original_cpu_budget_ms(event)


audit.invocation_class = _invocation_class
audit.cpu_budget_ms = _cpu_budget_ms

_CRON_INGESTION_GRACE_SECONDS = max(
    0,
    int(os.environ.get("CRON_COVERAGE_INGESTION_GRACE_SECONDS", "300")),
)
_active_schedules: dict[str, set[str] | None] = {}
_active_deployments: dict[str, dict[str, object]] = {}
_activity_requests: dict[str, int] | None = None
_activity_failures: dict[str, str] = {}
_coverage_missing_workers: list[str] = []
_telemetry_window: tuple[dt.datetime, dt.datetime] | None = None
_original_query_events = audit.query_events


def deployment_versions(response: dict[str, Any]) -> tuple[str, set[str], str]:
    result = response.get("result") if isinstance(response, dict) else None
    deployments = result.get("deployments") if isinstance(result, dict) else None
    if not isinstance(deployments, list) or not deployments:
        raise RuntimeError("Cloudflare returned no active Worker deployment")
    deployment = deployments[0]
    if not isinstance(deployment, dict):
        raise RuntimeError("Cloudflare returned an invalid active Worker deployment")
    active = {
        str(item.get("version_id") or "")
        for item in deployment.get("versions") or []
        if isinstance(item, dict)
        and float(item.get("percentage") or 0) > 0
        and str(item.get("version_id") or "")
    }
    if not active:
        raise RuntimeError("Cloudflare active Worker deployment has no traffic-bearing version")
    created_on = str(deployment.get("created_on") or deployment.get("created_at") or "")
    return str(deployment.get("id") or ""), active, created_on


def schedule_values(response: dict[str, Any]) -> set[str]:
    result = response.get("result") if isinstance(response, dict) else None
    schedules = result.get("schedules") if isinstance(result, dict) else None
    if not isinstance(schedules, list):
        raise RuntimeError("Cloudflare returned invalid Worker Cron schedules")
    return {
        str(item.get("cron") or "").strip()
        for item in schedules
        if isinstance(item, dict) and str(item.get("cron") or "").strip()
    }


def failure_detail(error: Exception) -> str:
    return " ".join(str(error).split())[:500]


def active_worker_state(
    account: str,
) -> tuple[
    dict[str, set[str]],
    dict[str, dict[str, Any]],
    dict[str, set[str] | None],
    dict[str, str],
]:
    versions: dict[str, set[str]] = {}
    metadata: dict[str, dict[str, Any]] = {}
    schedules: dict[str, set[str] | None] = {}
    failures: dict[str, str] = {}
    for worker in audit.WORKERS:
        encoded = urllib.parse.quote(worker, safe="")
        worker_metadata: dict[str, Any] = {"deployment_id": "", "created_on": ""}
        try:
            response = audit.request_json(
                f"{audit.API_BASE}/accounts/{account}/workers/scripts/{encoded}/deployments"
            )
            deployment_id, active, created_on = deployment_versions(response)
            versions[worker] = active
            worker_metadata.update({"deployment_id": deployment_id, "created_on": created_on})
        except Exception as error:
            detail = failure_detail(error)
            versions[worker] = set()
            worker_metadata["error"] = detail
            failures[f"{worker}:deployment"] = detail
        try:
            response = audit.request_json(
                f"{audit.API_BASE}/accounts/{account}/workers/scripts/{encoded}/schedules"
            )
            schedules[worker] = schedule_values(response)
        except Exception as error:
            detail = failure_detail(error)
            schedules[worker] = None
            worker_metadata["schedule_error"] = detail
            failures[f"{worker}:schedules"] = detail
        metadata[worker] = worker_metadata
    return versions, metadata, schedules, failures


def deployment_payload(
    active: dict[str, set[str]],
    metadata: dict[str, dict[str, Any]],
    schedules: dict[str, set[str] | None],
) -> dict[str, dict[str, Any]]:
    payload: dict[str, dict[str, Any]] = {}
    for worker in audit.WORKERS:
        worker_metadata = metadata.get(worker, {})
        versions = sorted(active.get(worker, set()))
        cron_values = schedules.get(worker)
        item: dict[str, Any] = {
            "status": "active" if versions else "unavailable",
            "deployment_id": worker_metadata.get("deployment_id", ""),
            "version_ids": versions,
            "created_on": worker_metadata.get("created_on", ""),
            "cron_triggers": sorted(cron_values) if cron_values is not None else None,
        }
        for key in ("error", "schedule_error"):
            value = worker_metadata.get(key, "")
            if value:
                item[key] = value
        payload[worker] = item
    return payload


def cron_expression(event: dict[str, Any]) -> str:
    metadata, workers = audit.fields(event)
    worker_event = workers.get("event") if isinstance(workers.get("event"), dict) else {}
    source = event.get("source") if isinstance(event.get("source"), dict) else {}
    candidates = (
        worker_event.get("cron"),
        worker_event.get("schedule"),
        metadata.get("cron"),
        metadata.get("message"),
        source.get("message"),
    )
    # Only five-field Cron expressions are eligible for schedule reconciliation.
    # Application error messages must never be mistaken for removed Cron triggers.
    for value in candidates:
        text = " ".join(str(value or "").split())
        if text:
            return text if len(text.split()) == 5 else ""
    return ""


def recovery_key(event: dict[str, Any]) -> tuple[str, str, str] | None:
    if audit.invocation_class(event) != "cron":
        return None
    expression = cron_expression(event)
    if not expression:
        return None
    return audit.worker_name(event), audit.version_id(event), expression


def mark_recovered_cron_errors(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    latest_success: dict[tuple[str, str, str], float] = {}
    for event in events:
        key = recovery_key(event)
        if key is None or audit.error_event(event):
            continue
        latest_success[key] = max(latest_success.get(key, 0), audit.timestamp_ms(event))

    result: list[dict[str, Any]] = []
    for event in events:
        key = recovery_key(event)
        recoverable = (
            key is not None
            and audit.error_event(event)
            and not audit.cpu_limit_outcome(event)
            and latest_success.get(key, 0) > audit.timestamp_ms(event)
        )
        if recoverable:
            copied = dict(event)
            copied["_diagnostic_recovered"] = True
            result.append(copied)
        else:
            result.append(event)
    return result


def deployed_current_events(
    persisted: list[dict[str, Any]],
    live: list[dict[str, Any]],
    active: dict[str, set[str]],
    schedules: dict[str, set[str] | None],
) -> tuple[list[dict[str, Any]], dict[str, str], int]:
    selected_persisted: list[dict[str, Any]] = []
    selected_live: list[dict[str, Any]] = []
    persisted_invocations = 0
    selected_invocations = 0
    inactive_cron_events = 0

    def include(event: dict[str, Any], *, persisted_event: bool) -> bool:
        nonlocal persisted_invocations, selected_invocations, inactive_cron_events
        worker = audit.worker_name(event)
        cpu_ms = audit.detail(event)["cpu_ms"]
        if persisted_event and cpu_ms is not None:
            persisted_invocations += 1
        if worker not in audit.WORKERS:
            return False
        active_versions = active.get(worker, set())
        if not active_versions:
            return False
        version = audit.version_id(event)
        if persisted_event and (not version or version not in active_versions):
            return False
        if not persisted_event and version and version not in active_versions:
            return False
        if audit.invocation_class(event) == "cron":
            registered = schedules.get(worker)
            expression = cron_expression(event)
            if registered is not None and expression and expression not in registered:
                inactive_cron_events += 1
                return False
        if persisted_event and cpu_ms is not None:
            selected_invocations += 1
        return True

    for event in persisted:
        if include(event, persisted_event=True):
            selected_persisted.append(event)
    for event in live:
        if include(event, persisted_event=False):
            selected_live.append(event)

    if inactive_cron_events:
        print(f"INACTIVE_CRON_EVENTS_EXCLUDED count={inactive_cron_events}")
    merged = audit.merge_events(selected_persisted, selected_live)
    recovered = mark_recovered_cron_errors(merged)
    recovered_items = [audit.detail(event) for event in recovered if event.get("_diagnostic_recovered")]
    for item in recovered_items[:20]:
        print(
            "::warning title=Recovered Cloudflare Worker error::"
            f"worker={item['worker']} version={item['version']} outcome={item['outcome']} "
            f"event={item['event_type']} message={item['message']}"
        )
    labels = {worker: ",".join(sorted(active.get(worker, set()))) for worker in audit.WORKERS}
    return recovered, labels, persisted_invocations - selected_invocations


def deployment_time(value: str) -> dt.datetime | None:
    if not value:
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def coverage_after_grace(
    missing: Iterable[str],
    truncated: bool,
    grace_workers: set[str],
) -> tuple[list[str], list[str], bool]:
    missing_set = set(missing)
    pending = sorted(missing_set & grace_workers)
    remaining = sorted(missing_set - grace_workers)
    return remaining, pending, not truncated and not remaining

def _field_values(field: str, lower: int, upper: int, *, day_of_week: bool = False) -> set[int]:
    values: set[int] = set()
    for token in field.split(","):
        token = token.strip()
        if not token:
            raise ValueError("empty Cron field token")
        base, separator, step_text = token.partition("/")
        step = int(step_text) if separator else 1
        if step <= 0:
            raise ValueError("Cron step must be positive")
        if base == "*":
            start, end = lower, upper
        elif "-" in base:
            start_text, end_text = base.split("-", 1)
            start, end = int(start_text), int(end_text)
        else:
            start = end = int(base)
        if start < lower or end > upper or start > end:
            raise ValueError("Cron field is out of range")
        for value in range(start, end + 1, step):
            values.add(0 if day_of_week and value == 7 else value)
    return values


def _next_cron_time(expression: str, after: dt.datetime) -> dt.datetime | None:
    parts = expression.split()
    if len(parts) != 5:
        return None
    try:
        minutes = _field_values(parts[0], 0, 59)
        hours = _field_values(parts[1], 0, 23)
        month_days = _field_values(parts[2], 1, 31)
        months = _field_values(parts[3], 1, 12)
        week_days = _field_values(parts[4], 0, 7, day_of_week=True)
    except (TypeError, ValueError):
        return None

    current = after
    if current.tzinfo is None:
        current = current.replace(tzinfo=dt.timezone.utc)
    current = current.astimezone(dt.timezone.utc)
    candidate = current.replace(second=0, microsecond=0) + dt.timedelta(minutes=1)
    end = candidate + dt.timedelta(days=370)
    month_day_wildcard = parts[2] == "*"
    week_day_wildcard = parts[4] == "*"
    while candidate <= end:
        cron_week_day = (candidate.weekday() + 1) % 7
        month_day_match = candidate.day in month_days
        week_day_match = cron_week_day in week_days
        if month_day_wildcard:
            day_match = week_day_match
        elif week_day_wildcard:
            day_match = month_day_match
        else:
            day_match = month_day_match or week_day_match
        if (
            candidate.minute in minutes
            and candidate.hour in hours
            and candidate.month in months
            and day_match
        ):
            return candidate
        candidate += dt.timedelta(minutes=1)
    return None


def _worker_grace_seconds(
    created: dt.datetime,
    schedules: set[str] | None,
    base_seconds: int,
) -> int:
    grace = max(0, base_seconds)
    next_runs = [
        next_run
        for expression in schedules or set()
        if (next_run := _next_cron_time(expression, created)) is not None
    ]
    if next_runs:
        first_run = min(next_runs)
        scheduled_grace = math.ceil((first_run - created).total_seconds()) + _CRON_INGESTION_GRACE_SECONDS
        grace = max(grace, scheduled_grace)
    return grace


def _active_worker_state(account: str):
    result = active_worker_state(account)
    _active_deployments.clear()
    _active_deployments.update(result[1])
    _active_schedules.clear()
    _active_schedules.update(result[2])
    return result


def _capture_query_events(account: str, start_ms: int, end_ms: int):
    global _telemetry_window
    _telemetry_window = (
        dt.datetime.fromtimestamp(start_ms / 1000, tz=dt.timezone.utc),
        dt.datetime.fromtimestamp(end_ms / 1000, tz=dt.timezone.utc),
    )
    return _original_query_events(account, start_ms, end_ms)


def _coverage_grace_workers(
    metadata: dict[str, dict[str, object]],
    now: dt.datetime | None = None,
    grace_seconds: int = DEPLOYMENT_COVERAGE_GRACE_SECONDS,
) -> set[str]:
    current = now or dt.datetime.now(dt.timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=dt.timezone.utc)
    current = current.astimezone(dt.timezone.utc)
    pending: set[str] = set()
    for worker in audit.WORKERS:
        created = deployment_time(str((metadata.get(worker) or {}).get("created_on") or ""))
        if created is None:
            continue
        worker_grace = _worker_grace_seconds(created, _active_schedules.get(worker), grace_seconds)
        age = (current - created).total_seconds()
        if 0 <= age < worker_grace:
            pending.add(worker)
            if worker_grace > grace_seconds:
                expressions = ",".join(sorted(_active_schedules.get(worker) or set()))
                print(
                    "CPU_COVERAGE_CRON_GRACE "
                    f"worker={worker} grace_seconds={worker_grace} schedules={expressions}"
                )
    return pending


def _iso(value: dt.datetime) -> str:
    return value.astimezone(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _deployment_activity_window(
    worker: str,
    start: dt.datetime,
    end: dt.datetime,
) -> tuple[dt.datetime, dt.datetime]:
    created = deployment_time(
        str((_active_deployments.get(worker) or {}).get("created_on") or "")
    )
    if created is None:
        return start, end
    return max(start, min(created, end)), end


def _activity_window(worker: str) -> tuple[dt.datetime, dt.datetime]:
    if _telemetry_window is not None:
        start, end = _telemetry_window
    else:
        end = dt.datetime.now(dt.timezone.utc)
        start = audit.parse_start(end)
    return _deployment_activity_window(worker, start, end)


def _load_activity_requests() -> dict[str, int]:
    global _activity_requests
    if _activity_requests is not None:
        return _activity_requests

    query = """
      query WorkerMetrics($accountTag: string, $datetimeStart: string, $datetimeEnd: string, $scriptName: string) {
        viewer {
          accounts(filter: {accountTag: $accountTag}) {
            workersInvocationsAdaptive(limit: 1, filter: {
              scriptName: $scriptName,
              datetime_geq: $datetimeStart,
              datetime_leq: $datetimeEnd
            }) {
              sum { requests }
            }
          }
        }
      }
    """
    activity: dict[str, int] = {}
    windows: dict[str, dict[str, str]] = {}
    failures: dict[str, str] = {}
    for worker in audit.WORKERS:
        start, end = _activity_window(worker)
        windows[worker] = {"from": _iso(start), "to": _iso(end)}
        try:
            response = audit.request_json(
                f"{audit.API_BASE}/graphql",
                method="POST",
                payload={
                    "query": query,
                    "variables": {
                        "accountTag": audit.ACCOUNT_ID,
                        "datetimeStart": _iso(start),
                        "datetimeEnd": _iso(end),
                        "scriptName": worker,
                    },
                },
            )
            accounts = (((response.get("data") or {}).get("viewer") or {}).get("accounts") or [])
            rows = (accounts[0].get("workersInvocationsAdaptive") or []) if accounts else []
            sums = (rows[0].get("sum") or {}) if rows else {}
            activity[worker] = int(sums.get("requests") or 0)
        except Exception as error:
            failures[worker] = " ".join(str(error).split())[:500]
    _activity_requests = activity
    _activity_failures.clear()
    _activity_failures.update(failures)
    print("WORKER_ACTIVITY_WINDOWS=" + json.dumps(windows, separators=(",", ":")))
    print("WORKER_ACTIVITY_REQUESTS=" + json.dumps(activity, separators=(",", ":")))
    for worker, detail in failures.items():
        print(
            "::warning title=Cloudflare Worker activity unavailable::"
            f"worker={worker} detail={detail}"
        )
    return activity


def _coverage_after_activity(
    remaining: list[str],
    pending: list[str],
    truncated: bool,
    activity: dict[str, int],
    schedules: dict[str, set[str] | None],
) -> tuple[list[str], list[str], list[str], bool]:
    idle = sorted(
        worker
        for worker in remaining
        if activity.get(worker) == 0 and schedules.get(worker) == set()
    )
    unresolved = sorted(set(remaining) - set(idle))
    return unresolved, pending, idle, not truncated and not unresolved


def _coverage_after_grace(
    missing,
    truncated: bool,
    grace_workers: set[str],
):
    global _coverage_missing_workers
    remaining, pending, _coverage = coverage_after_grace(
        missing,
        truncated,
        grace_workers,
    )
    unresolved, pending, idle, coverage = _coverage_after_activity(
        remaining,
        pending,
        truncated,
        _load_activity_requests(),
        _active_schedules,
    )
    _coverage_missing_workers = unresolved
    if idle:
        print(
            "CPU_COVERAGE_IDLE "
            f"workers={','.join(idle)} reason=no-current-deployment-invocations-and-no-cron"
        )
    return unresolved, pending, coverage


def _rewrite_missing_coverage_summary() -> None:
    if not _coverage_missing_workers:
        return
    summary_path = str(os.environ.get("GITHUB_STEP_SUMMARY") or "").strip()
    if not summary_path:
        return
    path = Path(summary_path)
    if not path.exists():
        return
    text = path.read_text(encoding="utf-8")
    text = text.replace("- CPU coverage: `MISSING`", "- CPU coverage failure: `MISSING`")
    text += "- CPU coverage missing workers: `" + "`, `".join(_coverage_missing_workers) + "`\n"
    path.write_text(text, encoding="utf-8")

audit.query_events = _capture_query_events

def self_test() -> int:
    deployment = {
        "result": {
            "deployments": [{
                "id": "deployment-1",
                "created_on": "2026-07-23T12:34:56.000Z",
                "versions": [
                    {"version_id": "v2", "percentage": 100},
                    {"version_id": "v1", "percentage": 0},
                ],
            }]
        }
    }
    deployment_id, active, created_on = deployment_versions(deployment)
    assert deployment_id == "deployment-1"
    assert active == {"v2"}
    assert created_on == "2026-07-23T12:34:56.000Z"
    assert schedule_values({"result": {"schedules": [{"cron": "* * * * *"}]}}) == {"* * * * *"}

    def event(identifier: str, timestamp: str, cron: str, outcome: str) -> dict[str, Any]:
        return {
            "timestamp": timestamp,
            "$metadata": {"id": identifier, "service": "a", "requestId": identifier},
            "$workers": {
                "scriptVersion": {"id": "v2"},
                "cpuTimeMs": 2,
                "outcome": outcome,
                "eventType": "cron",
                "executionModel": "stateless",
                "event": {"cron": cron},
            },
        }

    inactive = event("inactive", "2026-07-23T12:00:00Z", "*/12 * * * *", "exception")
    failed = event("failed", "2026-07-23T12:01:00Z", "* * * * *", "exception")
    recovered = event("recovered", "2026-07-23T12:02:00Z", "* * * * *", "ok")
    original_workers = audit.WORKERS
    audit.WORKERS = ("a",)
    try:
        selected, labels, excluded = deployed_current_events(
            [inactive, failed, recovered],
            [],
            {"a": {"v2"}},
            {"a": {"* * * * *"}},
        )
        assert labels == {"a": "v2"}
        assert excluded == 1
        assert {audit.event_key(item) for item in selected} == {"failed", "recovered"}
        assert any(item.get("_diagnostic_recovered") for item in selected)
        original_error_event = audit.error_event
        audit.error_event = lambda item: False if item.get("_diagnostic_recovered") else original_error_event(item)
        try:
            violations, _, errors, samples, missing, coverage = audit.evaluate(selected, False)
        finally:
            audit.error_event = original_error_event
        assert not violations and not errors
        assert samples["a"] == [2.0, 2.0]
        assert not missing and coverage
    finally:
        audit.WORKERS = original_workers
    print("active-deployment and Cron-aware telemetry audit self-test passed")
    return 0

def _self_test_schedule_grace() -> None:
    created = dt.datetime(2026, 7, 26, 19, 0, 6, tzinfo=dt.timezone.utc)
    assert _next_cron_time("0 * * * *", created) == dt.datetime(
        2026, 7, 26, 20, 0, tzinfo=dt.timezone.utc
    )
    assert _next_cron_time("*/5 * * * *", created) == dt.datetime(
        2026, 7, 26, 19, 5, tzinfo=dt.timezone.utc
    )
    assert _worker_grace_seconds(created, {"0 * * * *"}, 900) == 3894
    scheduled_event = {
        "$metadata": {"service": "scheduled-test"},
        "$workers": {"eventType": "scheduled", "cpuTimeMs": 41},
    }
    assert audit.invocation_class(scheduled_event) == "cron"
    assert audit.cpu_budget_ms(scheduled_event) == _CRON_CPU_BUDGET_MS
    original_workers = audit.WORKERS
    audit.WORKERS = ("hourly",)
    _active_schedules.clear()
    _active_schedules["hourly"] = {"0 * * * *"}
    metadata = {"hourly": {"created_on": "2026-07-26T19:00:06Z"}}
    try:
        assert _coverage_grace_workers(
            metadata,
            now=dt.datetime(2026, 7, 26, 19, 26, tzinfo=dt.timezone.utc),
        ) == {"hourly"}
        assert not _coverage_grace_workers(
            metadata,
            now=dt.datetime(2026, 7, 26, 20, 5, tzinfo=dt.timezone.utc),
        )
    finally:
        audit.WORKERS = original_workers
        _active_schedules.clear()

    window_start = dt.datetime(2026, 7, 26, 19, 0, tzinfo=dt.timezone.utc)
    window_end = dt.datetime(2026, 7, 26, 20, 0, tzinfo=dt.timezone.utc)
    _active_deployments["new"] = {"created_on": "2026-07-26T19:45:00Z"}
    _active_deployments["future"] = {"created_on": "2026-07-26T20:05:00Z"}
    try:
        assert _deployment_activity_window("new", window_start, window_end) == (
            dt.datetime(2026, 7, 26, 19, 45, tzinfo=dt.timezone.utc),
            window_end,
        )
        assert _deployment_activity_window("unknown", window_start, window_end) == (
            window_start,
            window_end,
        )
        assert _deployment_activity_window("future", window_start, window_end) == (
            window_end,
            window_end,
        )
    finally:
        _active_deployments.clear()

    unresolved, pending, idle, coverage = _coverage_after_activity(
        ["idle", "active"],
        ["new"],
        False,
        {"idle": 0, "active": 2},
        {"new": set(), "idle": set(), "active": set()},
    )
    assert unresolved == ["active"]
    assert pending == ["new"]
    assert idle == ["idle"]
    assert not coverage
    unresolved, pending, idle, coverage = _coverage_after_activity(
        ["scheduled"],
        [],
        False,
        {"scheduled": 0},
        {"scheduled": {"0 * * * *"}},
    )
    assert unresolved == ["scheduled"] and not pending and not idle and not coverage
    unresolved, pending, idle, coverage = _coverage_after_activity(
        ["idle"],
        [],
        False,
        {"idle": 0},
        {"idle": set()},
    )
    assert not unresolved and not pending and idle == ["idle"] and coverage
    print("schedule-aware, deployment-aware, and activity-aware coverage self-test passed")

def main() -> int:
    if "--self-test" in sys.argv:
        return self_test()
    if not audit.TOKEN or not audit.ACCOUNT_ID or not audit.WORKERS:
        raise RuntimeError("Cloudflare token, account ID, and Worker list are required")

    active, deployment_metadata, schedules, state_failures = _active_worker_state(audit.ACCOUNT_ID)
    payload = deployment_payload(active, deployment_metadata, schedules)
    output_path = str(os.environ.get("ACTIVE_WORKER_DEPLOYMENTS_OUTPUT") or "").strip()
    if output_path:
        target = Path(output_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print("ACTIVE_WORKER_DEPLOYMENTS=" + json.dumps(payload, separators=(",", ":")))
    for target, detail_text in state_failures.items():
        print(f"::error title=Cloudflare Worker state unavailable::target={target} detail={detail_text}")

    grace_workers = _coverage_grace_workers(deployment_metadata)
    original_current_events = audit.current_events
    original_evaluate = audit.evaluate
    original_error_event = audit.error_event

    def evaluate_with_deployment_grace(
        events: list[dict[str, Any]],
        truncated: bool,
    ) -> tuple[
        list[dict[str, Any]],
        list[dict[str, Any]],
        list[dict[str, Any]],
        dict[str, list[float]],
        list[str],
        bool,
    ]:
        violations, exempted, errors, samples, missing, _coverage = original_evaluate(events, truncated)
        remaining, pending, coverage = _coverage_after_grace(missing, truncated, grace_workers)
        if pending:
            print(
                "CPU_COVERAGE_GRACE "
                f"workers={','.join(pending)} grace_seconds={DEPLOYMENT_COVERAGE_GRACE_SECONDS}"
            )
        return violations, exempted, errors, samples, remaining, coverage

    audit.current_events = lambda persisted, live: deployed_current_events(
        persisted,
        live,
        active,
        schedules,
    )
    audit.error_event = lambda event: (
        False if event.get("_diagnostic_recovered") else original_error_event(event)
    )
    audit.evaluate = evaluate_with_deployment_grace
    try:
        audit_result = audit.main()
    finally:
        audit.current_events = original_current_events
        audit.evaluate = original_evaluate
        audit.error_event = original_error_event
    return 1 if state_failures or audit_result else 0


if __name__ == "__main__":
    try:
        if "--self-test" in sys.argv:
            _self_test_schedule_grace()
        result = main()
        _rewrite_missing_coverage_summary()
        if "--self-test" in sys.argv:
            print("deployed telemetry audit self-test passed")
        raise SystemExit(result)
    except Exception as error:
        print(
            "::error title=Cloudflare deployed-version telemetry audit::"
            + str(error).replace("\n", " ")[:1000]
        )
        raise

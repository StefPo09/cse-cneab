"""Turns the samples into percentiles, a verdict per stage and a readable file."""

import math

from loadtest.engine import Sample

# What a stage must stay under (95th percentile) to count as comfortable.
BUDGET_MS = {"read": 500, "write": 1000, "page": 1500}


def percentile(values: list[float], fraction: float) -> float:
    """Nearest rank: always one of the measured values."""
    ordered = sorted(values)
    return ordered[max(0, math.ceil(fraction * len(ordered)) - 1)]


def summarize(samples: list[Sample]) -> dict:
    times = [sample.milliseconds for sample in samples]
    statuses: dict[str, int] = {}
    for sample in samples:
        statuses[str(sample.status)] = statuses.get(str(sample.status), 0) + 1
    errors = sum(not sample.expected for sample in samples)
    return {
        "requests": len(samples),
        "errors": errors,
        "error_rate": round(errors / len(samples), 4),
        "p50_ms": round(percentile(times, 0.50), 1),
        "p95_ms": round(percentile(times, 0.95), 1),
        "p99_ms": round(percentile(times, 0.99), 1),
        "max_ms": round(max(times), 1),
        "statuses": statuses,
    }


def summarize_stage(samples: list[Sample], seconds: float) -> dict:
    names = sorted({sample.name for sample in samples})
    within = not any(not sample.expected for sample in samples)
    for kind, budget in BUDGET_MS.items():
        times = [sample.milliseconds for sample in samples if sample.kind == kind]
        if times and percentile(times, 0.95) > budget:
            within = False
    return {
        **summarize(samples),
        "seconds": round(seconds, 1),
        "requests_per_second": round(len(samples) / seconds, 1),
        "within_budget": within,
        "routes": {
            name: summarize([sample for sample in samples if sample.name == name]) for name in names
        },
    }


def markdown(report: dict) -> str:
    environment = report["environment"]
    lines = [
        f"# Load test: {report['profile']}",
        "",
        f"Result: **{'passed' if not report['failures'] else 'FAILED'}**",
        "",
        f"- Machine: {environment['platform']}, {environment['cpus']} CPUs, "
        f"Python {environment['python']}, SQLite {environment['sqlite']}",
        f"- Configuration: one API process, think time {report['config']['think_seconds']} s, "
        f"cap {report['config']['max_rps']} requests/s, frontend {report['config']['frontend']}",
        "- Dataset: " + ", ".join(f"{value} {name}" for name, value in report["dataset"].items()),
        "",
        "## Stages",
        "",
        "| Users | Requests | Req/s | Errors | p50 ms | p95 ms | p99 ms | Within budget |",
        "|---:|---:|---:|---:|---:|---:|---:|---|",
    ]
    for stage in report["stages"]:
        lines.append(
            f"| {stage['users']} | {stage['requests']} | {stage['requests_per_second']} "
            f"| {stage['errors']} | {stage['p50_ms']} | {stage['p95_ms']} | {stage['p99_ms']} "
            f"| {'yes' if stage['within_budget'] else 'no'} |"
        )
    slowest = report["stages"][-1]
    lines += [
        "",
        f"## Routes at {slowest['users']} users",
        "",
        "| Route | Requests | Errors | p50 ms | p95 ms | p99 ms |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for name, route in sorted(slowest["routes"].items(), key=lambda item: -item[1]["p95_ms"]):
        lines.append(
            f"| {name} | {route['requests']} | {route['errors']} | {route['p50_ms']} "
            f"| {route['p95_ms']} | {route['p99_ms']} |"
        )
    cold = report["cold"]
    server = report["server"]
    lines += [
        "",
        "## Cold start",
        "",
        f"First pass, one user: {cold['requests']} requests, p50 {cold['p50_ms']} ms, "
        f"max {cold['max_ms']} ms.",
        "",
        "## Server",
        "",
        f"- CPU time {server['cpu_seconds']} s, peak memory {server['peak_memory_mb']} MB",
        f"- Database {report['database_mb']} MB, busy/locked errors {server['busy_errors']}",
        f"- E-mails: {report['emails_sent']} accepted by the fake server, "
        f"{report['emails_waiting']} still queued (one batch every "
        f"{report['config']['email_worker_interval_seconds']} s)",
        "",
        "Statements by total time (as the application sees it, waiting included):",
        "",
        "| Count | Total ms | Max ms | Statement |",
        "|---:|---:|---:|---|",
    ]
    for item in server["slow_statements"]:
        lines.append(
            f"| {item['count']} | {item['total_ms']} | {item['max_ms']} "
            f"| `{item['statement'][:120].replace('|', '/')}` |"
        )
    if server["busy_statements"]:
        lines += ["", "Statements that gave up waiting for the database:", ""]
        lines += [
            f"- {count} × `{statement[:120]}`"
            for statement, count in server["busy_statements"].items()
        ]
    lines += ["", "## Concurrent writes", ""]
    lines += [
        f"- {'ok' if rule['passed'] else 'FAILED'}: {rule['name']} {rule['statuses']}"
        for rule in report["rules"]
    ]
    if report["failures"]:
        lines += ["", "## Failures", ""] + [f"- {failure}" for failure in report["failures"]]
    return "\n".join(lines) + "\n"

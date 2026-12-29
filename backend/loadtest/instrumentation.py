"""What the throwaway server measures about itself."""

import sys
from time import perf_counter, process_time

from sqlalchemy import event


class DatabaseStats:
    def __init__(self) -> None:
        self.busy_errors = 0
        self.busy_statements: dict[str, int] = {}
        self.statements: dict[str, list[float]] = {}  # count, total ms, slowest ms

    def attach(self, engine) -> None:
        """`engine` is the synchronous engine behind the async one."""
        event.listen(engine, "before_cursor_execute", self._before)
        event.listen(engine, "after_cursor_execute", self._after)
        event.listen(engine, "handle_error", self._error)

    def _before(self, connection, *_) -> None:
        connection.info["loadtest_started"] = perf_counter()

    def _after(self, connection, _cursor, statement, *_) -> None:
        duration = (perf_counter() - connection.info["loadtest_started"]) * 1000
        # Only the SQL text: values are bound parameters and are never recorded.
        entry = self.statements.setdefault(" ".join(statement.split()), [0, 0.0, 0.0])
        entry[0] += 1
        entry[1] += duration
        entry[2] = max(entry[2], duration)

    def _error(self, context) -> None:
        message = str(context.original_exception).lower()
        if "locked" in message or "busy" in message:
            self.busy_errors += 1
            statement = " ".join((context.statement or "COMMIT").split())[:240]
            self.busy_statements[statement] = self.busy_statements.get(statement, 0) + 1

    def slowest(self, limit: int = 8) -> list[dict]:
        ranked = sorted(self.statements.items(), key=lambda item: item[1][1], reverse=True)[:limit]
        return [
            {
                "statement": statement[:240],
                "count": int(count),
                "total_ms": round(total, 1),
                "max_ms": round(slowest, 1),
            }
            for statement, (count, total, slowest) in ranked
        ]


def peak_memory_bytes() -> int:
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
                (name, ctypes.c_size_t)
                for name in (
                    "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                    "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage",
                    "PagefileUsage", "PeakPagefileUsage",
                )
            ]

        kernel32 = ctypes.WinDLL("kernel32")
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        kernel32.K32GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD,
        ]
        counters = Counters(cb=ctypes.sizeof(Counters))
        kernel32.K32GetProcessMemoryInfo(
            kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb
        )
        return counters.PeakWorkingSetSize
    import resource

    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return peak if sys.platform == "darwin" else peak * 1024


def process_stats(database: DatabaseStats) -> dict:
    return {
        "cpu_seconds": round(process_time(), 2),
        "peak_memory_mb": round(peak_memory_bytes() / 1024 / 1024, 1),
        "busy_errors": database.busy_errors,
        "busy_statements": database.busy_statements,
        "slow_statements": database.slowest(),
    }

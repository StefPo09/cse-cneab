"""Keeps the load test away from everything it did not create itself.

There is deliberately no option to choose a target. On the production host the
API listens on loopback too, so a hostname check would not be enough: only the
ports of the servers started by this run are accepted.
"""

from collections.abc import Collection, Mapping
from urllib.parse import urlsplit

HOST = "127.0.0.1"

# What a child process needs from the shell. Everything else is left out, so no
# setting (database, mail server, secrets) can leak into a run.
_KEPT = {
    "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR",
    "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "LANG", "LC_ALL", "VIRTUAL_ENV",
}


class UnsafeTarget(RuntimeError):
    pass


def require_own_server(url: str, ports: Collection[int]) -> None:
    parts = urlsplit(url)
    try:
        port = parts.port
    except ValueError:
        port = None
    if parts.scheme != "http" or parts.hostname != HOST or "@" in parts.netloc or port not in ports:
        raise UnsafeTarget(
            f"Refusing to send a request to {parts.scheme}://{parts.netloc}: "
            "the load test only drives the servers it started itself."
        )


def child_environment(source: Mapping[str, str], **settings: str) -> dict[str, str]:
    kept = {name: value for name, value in source.items() if name.upper() in _KEPT}
    return {**kept, **settings}

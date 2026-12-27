import ipaddress
import json
import os
import threading
from pathlib import Path

from app.core.config import settings

_file_lock = threading.RLock()


def _ban_file() -> Path:
    return Path(settings.ip_ban_file)


def load_banned_ips() -> set[str]:
    """Read the persistent JSON list on every request so manual edits take effect."""
    path = _ban_file()
    try:
        raw = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return set()

    payload = json.loads(raw)
    if not isinstance(payload, list):
        raise ValueError("IP ban file must contain a JSON array of IP addresses.")

    banned: set[str] = set()
    for value in payload:
        if not isinstance(value, str):
            raise ValueError("IP ban file contains a non-string entry.")
        banned.add(ipaddress.ip_address(value).compressed)
    return banned


def is_ip_banned(address: str | ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    normalized = ipaddress.ip_address(str(address)).compressed
    return normalized in load_banned_ips()


def permanently_ban_ip(address: str | ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """Atomically add an address to the editable persistent JSON ban list."""
    normalized = ipaddress.ip_address(str(address)).compressed
    path = _ban_file()
    with _file_lock:
        banned = load_banned_ips()
        if normalized in banned:
            return False

        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary_path = path.with_name(f"{path.name}.tmp")
        temporary_path.write_text(
            json.dumps(sorted((*banned, normalized)), indent=2) + "\n",
            encoding="utf-8",
        )
        try:
            os.chmod(temporary_path, 0o600)
        except OSError:
            pass
        temporary_path.replace(path)
        try:
            os.chmod(path.parent, 0o700)
        except OSError:
            pass
        return True

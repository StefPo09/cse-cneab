"""Check how a deployed site sends its files (see reference/asset-delivery.md).

    python3 scripts/delivery_check.py https://site.example

Only anonymous GET requests, and only the headers a browser relies on, so it
works with any host or proxy. Redirects are not followed: none is expected.
Uses the standard library alone.
"""

import gzip
import http.client
import re
import socket
import ssl
import sys
from urllib.parse import urlsplit

TIMEOUT_SECONDS = 20
ASSET = re.compile(r"""/_next/static/[^"'\\\s<>)?]+\.(?:js|css|woff2)""")
# Formats that are compressed already.
STORED = (".woff2", ".png")
PAGES = ("/", "/admin/login", "/sondaje")
MUTABLE_FILES = ("/sw.js", "/offline.html")


class Site:
    def __init__(self, base_url: str) -> None:
        parts = urlsplit(base_url)
        self.scheme = parts.scheme
        self.host = parts.hostname or ""
        self.port = parts.port
        self.failures: list[str] = []

    def get(self, path: str, encoding: str = "gzip", scheme: str = ""):
        secure = (scheme or self.scheme) == "https"
        connect = http.client.HTTPSConnection if secure else http.client.HTTPConnection
        connection = connect(self.host, None if scheme else self.port, timeout=TIMEOUT_SECONDS)
        try:
            connection.request("GET", path, headers={"Accept-Encoding": encoding})
            response = connection.getresponse()
            headers = {name.lower(): value for name, value in response.getheaders()}
            return response.status, headers, response.read()
        finally:
            connection.close()

    def expect(self, condition: bool, message: str) -> None:
        if not condition:
            self.failures.append(message)


def _directives(headers: dict[str, str]) -> dict[str, str]:
    pairs = (part.strip().partition("=") for part in headers.get("cache-control", "").lower().split(","))
    return {name: value for name, _, value in pairs if name}


def _seconds(directives: dict[str, str], name: str) -> int:
    value = directives.get(name, "")
    return int(value) if value.isdigit() else 0


def _kept_without_asking(headers: dict[str, str]) -> bool:
    """Whether some cache may reuse the answer without asking the server."""
    cache = _directives(headers)
    if "no-store" in cache or "no-cache" in cache:
        return False
    return "immutable" in cache or _seconds(cache, "max-age") > 0 or _seconds(cache, "s-maxage") > 0


def _varies_on_encoding(headers: dict[str, str]) -> bool:
    return "accept-encoding" in headers.get("vary", "").lower()


def _compressed(site: Site, path: str, plain: bytes) -> None:
    status, headers, body = site.get(path)
    site.expect(status == 200, f"{path}: {status} with gzip")
    if headers.get("content-encoding") != "gzip":
        site.failures.append(f"{path}: not compressed for a browser that accepts gzip")
        return
    site.expect(_varies_on_encoding(headers), f"{path}: compressed without Vary: Accept-Encoding")
    site.expect(len(body) < len(plain), f"{path}: compression does not make it smaller")
    site.expect(gzip.decompress(body) == plain or path in PAGES, f"{path}: compressed body differs")


def check_pages(site: Site) -> set[str]:
    assets: set[str] = set()
    for path in PAGES:
        status, headers, plain = site.get(path, "identity")
        if status != 200:
            site.failures.append(f"{path}: {status} instead of 200")
            continue
        site.expect(not _kept_without_asking(headers), f"{path}: HTML may be reused after a deploy "
                    f"(Cache-Control: {headers.get('cache-control')})")
        site.expect("x-powered-by" not in headers, f"{path}: sends X-Powered-By")
        _compressed(site, path, plain)
        assets.update(ASSET.findall(plain.decode("utf-8", "replace")))
    return assets


def check_assets(site: Site, assets: set[str]) -> None:
    for suffix in (".js", ".css"):
        site.expect(any(a.endswith(suffix) for a in assets), f"the pages name no {suffix} file")
    for path in sorted(assets):
        status, headers, plain = site.get(path, "identity")
        if status != 200:
            site.failures.append(f"{path}: named by a page but answers {status}")
            continue
        cache = _directives(headers)
        site.expect(
            "immutable" in cache and _seconds(cache, "max-age") >= 31536000,
            f"{path}: not cached as immutable (Cache-Control: {headers.get('cache-control')})",
        )
        if path.endswith(STORED):
            _, compressed, _ = site.get(path, "br, gzip")
            site.expect("content-encoding" not in compressed, f"{path}: compressed a second time")
        else:
            _compressed(site, path, plain)


def check_mutable(site: Site) -> None:
    for path in MUTABLE_FILES:
        status, headers, _ = site.get(path)
        site.expect(status == 200, f"{path}: {status} instead of 200")
        site.expect(not _kept_without_asking(headers), f"{path}: must be revalidated on every use")
    status, headers, _ = site.get("/icon-192.png", "br, gzip")
    cache = _directives(headers)
    site.expect(status == 200, f"/icon-192.png: {status} instead of 200")
    site.expect("immutable" not in cache and _seconds(cache, "max-age") <= 86400,
                "/icon-192.png: an unversioned picture is kept for more than a day")
    site.expect("content-encoding" not in headers, "/icon-192.png: compressed a second time")


def check_private(site: Site) -> None:
    # A missing file must not be remembered, and source maps are not published.
    missing = ["/_next/static/chunks/fisier-inexistent.js"]
    for path in missing:
        status, headers, _ = site.get(path)
        site.expect(status == 404, f"{path}: {status} instead of 404")
        site.expect(not _kept_without_asking(headers), f"{path}: the error may be cached")
    # The manifest is for signed-in staff; the API answers for one person.
    for path, expected in (("/pwa/manifest", 404), ("/api/v1/auth/me", 401), ("/api/v1/health/ready", 200)):
        status, headers, _ = site.get(path)
        site.expect(status == expected, f"{path}: {status} instead of {expected}")
        site.expect("no-store" in _directives(headers),
                    f"{path}: must be no-store (Cache-Control: {headers.get('cache-control')})")


def check_source_maps(site: Site, assets: set[str]) -> None:
    for path in sorted(a for a in assets if not a.endswith(".woff2")):
        status, _, _ = site.get(f"{path}.map")
        site.expect(status == 404, f"{path}.map: source map is public ({status})")


def check_security(site: Site) -> None:
    for path in PAGES:
        _, headers, _ = site.get(path)
        for name, wanted in (
            ("x-content-type-options", "nosniff"),
            ("x-frame-options", "sameorigin"),
            ("referrer-policy", "strict-origin-when-cross-origin"),
            ("content-security-policy", "frame-ancestors 'self'"),
        ):
            site.expect(wanted in headers.get(name, "").lower(),
                        f"{path}: {name} is not {wanted} ({headers.get(name)})")


def check_https(site: Site) -> None:
    _, headers, _ = site.get("/")
    site.expect("strict-transport-security" in headers, "/: no Strict-Transport-Security")
    if site.port not in (None, 443):
        return
    status, headers, _ = site.get("/sondaje", scheme="http")
    site.expect(status in (301, 308) and headers.get("location") == f"https://{site.host}/sondaje",
                f"http does not redirect straight to https ({status} {headers.get('location')})")


def report(site: Site, assets: set[str]) -> None:
    """What the host decides: shown, never a failure."""
    script = next((a for a in sorted(assets) if a.endswith(".js")), None)
    if script:
        _, headers, _ = site.get(script, "br")
        print(f"   Brotli: {'yes' if headers.get('content-encoding') == 'br' else 'no (gzip only)'}")
    if site.scheme == "https":
        context = ssl.create_default_context()
        context.set_alpn_protocols(["h2", "http/1.1"])
        with socket.create_connection((site.host, site.port or 443), TIMEOUT_SECONDS) as raw:
            with context.wrap_socket(raw, server_hostname=site.host) as secured:
                print(f"   Protocol: {secured.selected_alpn_protocol() or 'http/1.1'}, {secured.version()}")


def main(arguments: list[str]) -> int:
    if len(arguments) != 1 or not re.match(r"https?://[^/]+/?$", arguments[0]):
        print("Usage: python3 scripts/delivery_check.py https://site.example", file=sys.stderr)
        return 2
    site = Site(arguments[0])
    try:
        assets = check_pages(site)
        check_assets(site, assets)
        check_source_maps(site, assets)
        check_mutable(site)
        check_private(site)
        check_security(site)
        if site.scheme == "https":
            check_https(site)
        report(site, assets)
    except (OSError, http.client.HTTPException) as error:
        print(f"Could not reach {arguments[0]}: {error}", file=sys.stderr)
        return 1
    for failure in site.failures:
        print(f"FAIL {failure}", file=sys.stderr)
    if site.failures:
        return 1
    print(f"OK asset delivery ({len(assets)} build files)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

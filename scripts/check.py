"""Every check of this project, run the same way locally and in GitHub Actions.

    python scripts/check.py            all checks
    python scripts/check.py <group>    one group (what each CI job calls)
    python scripts/check.py --list     the group names

The groups below are the only place that says which tests run where. The
`coverage` group fails if a test would be skipped or a group is missing in CI.
"""

import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"

ENVIRONMENT = {
    # Same retry and `.only` rules as on GitHub (see playwright.config.ts).
    "CI": "1",
    # The build bakes this into the `/api/v1` rewrite, so it is the browser
    # tests' stub (e2e/stub-backend.mjs), never a developer's backend.
    "BACKEND_URL": f"http://127.0.0.1:{os.environ.get('E2E_STUB_PORT', '3011')}",
    # For browser tests that run a script: `python` on PATH may not start.
    "PYTHON": sys.executable,
    "SITE_URL": "https://cse-cneab.adv.ro",
    "NEXT_TELEMETRY_DISABLED": "1",
    # Empty on both sides, whatever a developer's .env.local says.
    "PRIVACY_CONTACT_EMAIL": "",
}

_REGRESSION_FILES = ("auth", "security", "staff_permissions")
_DATABASE_FILES = ("backup", "concurrency", "maintenance", "plans")
BACKEND_GROUPS = {
    "auth": ["app/tests/test_auth_regression.py"],
    "bans": ["app/tests/test_security_regression.py"],
    "permissions": ["app/tests/test_staff_permissions_regression.py"],
    "polls": ["app/tests/test_health.py", "-k", "poll"],
    "passkeys": ["app/tests/test_passkeys.py"],
    "database": [f"app/tests/test_database_{name}.py" for name in _DATABASE_FILES],
    "backend-core": [
        *(f"--ignore=app/tests/test_{name}_regression.py" for name in _REGRESSION_FILES),
        "--ignore=app/tests/test_passkeys.py",
        *(f"--ignore=app/tests/test_database_{name}.py" for name in _DATABASE_FILES),
        "-k",
        "not poll",
    ],
}

# Browser tests are selected by title; the last group takes everything else.
_TITLES = {
    "fonts": [
        "pages preload and download only the two Montserrat font files",
        "Romanian diacritics are drawn in Montserrat in headings, text and controls",
        "moving between pages downloads no font a second time",
        "text stays readable while the web font is still loading",
    ],
    "light-mode": ["app stays in light mode and exposes no theme switcher"],
    "palette": ["approved brand palette stays identical across the whole app"],
    "login-errors": ["admin login reports rejected credentials accessibly"],
    "navigation": ["admin panel navigation matches each staff role"],
    "two-factor": [
        "two-factor login asks for a code and reports a wrong one accessibly",
        "two-factor login sends an e-mail code only when chosen and allows a recovery code",
        "two-factor setup shows the QR code and downloads the recovery codes once",
        "two-factor settings need a confirmed identity and protect the last method",
        "security section asks for the second factor and lists two-factor activity",
        "administrator resets the second step after confirming identity",
    ],
    "asset-delivery": [
        "delivery: the post-deploy check passes on the production build",
        "delivery: the post-deploy check names what a badly set up host gets wrong",
        "delivery: no page is kept by a shared cache past a deploy",
        "delivery: pictures are kept for a day and text is compressed once",
        "delivery: the API is one hop away on reused connections",
    ],
    "ban-routes": [
        "fifth failed-window login attempt redirects immediately to the block notice",
        "banned IP is redirected from the authentication page to the block notice",
        "banned IP is also redirected when opening the admin workspace directly",
        "login displays the one-attempt-remaining warning after the fourth failed attempt",
    ],
    "render-efficiency": [
        "render efficiency: a poll countdown renders neither its card nor the other polls",
        "render efficiency: choosing and voting render only that poll",
        "render efficiency: typing in the news search does not render the cards again",
        "render efficiency: filtering events keeps the cards already shown",
        "render efficiency: searching the FAQ keeps open answers without rendering them again",
        "render efficiency: a document preview renders only its own card",
        "render efficiency: admin polling renders only what changed and keeps typed text",
        "render efficiency: a new notification does not render the open section again",
    ],
    "admin-polling": [
        "polling pauses in a hidden tab and refreshes when it is shown again",
        "polling never overlaps a request that is still on its way",
        "polling backs off after failures and keeps the loaded data",
        "polling gives up on a read that never answers and tries again",
        "polling stops for closed sections and after signing out",
    ],
    "passkey-login": [
        "a passkey added in the panel signs in with a virtual authenticator",
        "a cancelled passkey prompt leaves password login usable",
        "passkey login reports server rejection and network failure",
        "a browser without passkeys is told to use the password",
        "the security section manages passkeys and sessions after confirmation",
        "the administrator removes another account's passkeys",
    ],
    "javascript-delivery": [
        "public pages download no staff code, also after their links come into view",
        "the staff code is still delivered to the sign-in page",
        "install button and service worker for staff",
        "install button and service worker for accounts without a staff role",
        "install button and service worker for anonymous visitors",
    ],
    "monitoring": [
        "monitoring: a production page reports its Web Vitals without personal data",
        "monitoring: each page of a visit is measured under its own kind",
        "monitoring: without soft navigations a slow click still counts where it happened",
        "monitoring: a failing collector does not disturb the page",
        "monitoring: an automated browser is not counted as a visitor",
        "monitoring: the administrator sees alerts, the e-mail queue and the measurements",
        "monitoring: the privacy page says what is measured",
        "performance: JavaScript stays within the bundle budgets",
        "performance: a regression names the page, the size and the limit",
        "performance: / loads and stays still",
        "performance: /noutati loads and stays still",
        "performance: /evenimente loads and stays still",
        "performance: /admin/login loads and stays still",
    ],
}
BROWSER_GROUPS = {name: ["--grep", "|".join(titles)] for name, titles in _TITLES.items()}
BROWSER_GROUPS["public-site"] = [
    "--grep-invert",
    "|".join(title for titles in _TITLES.values() for title in titles),
]

OTHER_GROUPS = ("lint-build", "coverage")
# A short load test of a throwaway API and the built pages (reference/load-testing.md).
LOAD_GROUP = "load-smoke"
ALL_GROUPS = (*OTHER_GROUPS[::-1], *BACKEND_GROUPS, *BROWSER_GROUPS, LOAD_GROUP)


class CheckFailed(Exception):
    pass


def _tool(name: str) -> str:
    path = shutil.which(name)
    if path is None:
        raise CheckFailed(f"`{name}` is not installed or not on PATH.")
    return path


def _run(command: list[str], cwd: Path, *, capture: bool = False) -> str:
    result = subprocess.run(
        command,
        cwd=cwd,
        env={**os.environ, **ENVIRONMENT},
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.STDOUT if capture else None,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        if capture:
            print(result.stdout)
        raise CheckFailed(f"`{' '.join(command[1:])}` exited with {result.returncode}.")
    return result.stdout or ""


_done: set[str] = set()


def _once(step):
    """Install and build steps run one time, however many groups need them."""

    def wrapper() -> None:
        if step.__name__ not in _done:
            step()
            _done.add(step.__name__)

    return wrapper


@_once
def _sync_backend() -> None:
    _run([_tool("uv"), "sync", "--no-install-project", "--locked", "--group", "dev"], BACKEND)


@_once
def _install_frontend() -> None:
    """`npm ci`, skipped while package-lock.json is unchanged since the last one."""
    lock = (FRONTEND / "package-lock.json").read_bytes().replace(b"\r\n", b"\n")
    digest = hashlib.sha256(lock).hexdigest()
    stamp = FRONTEND / "node_modules" / ".check-lock-hash"
    if stamp.is_file() and stamp.read_text(encoding="ascii") == digest:
        return
    _run([_tool("npm"), "ci"], FRONTEND)
    stamp.write_text(digest, encoding="ascii")


@_once
def _build_frontend() -> None:
    _install_frontend()
    _run([_tool("npm"), "run", "build"], FRONTEND)


@_once
def _install_browser() -> None:
    # System libraries can only be installed on the throwaway GitHub runner.
    extra = ["--with-deps"] if os.environ.get("GITHUB_ACTIONS") else []
    _run(_playwright("install", *extra, "chromium"), FRONTEND)


def _playwright(*arguments: str) -> list[str]:
    # Through node, not npx: on Windows npx.cmd would read "|" as a shell pipe.
    return [_tool("node"), "node_modules/@playwright/test/cli.js", *arguments]


def _pytest_tests(arguments: list[str]) -> list[str]:
    output = _run(
        [_tool("uv"), "run", "pytest", "--collect-only", "-q", *arguments], BACKEND, capture=True
    )
    return [line.strip() for line in output.splitlines() if "::" in line]


def _browser_tests(arguments: list[str]) -> list[str]:
    output = _run(_playwright("test", "--list", *arguments), FRONTEND, capture=True)
    return [line.strip() for line in output.splitlines() if " › " in line]


def _partition(label: str, every: list[str], groups: dict[str, list[str]]) -> list[str]:
    problems = []
    if not every:
        problems.append(f"No {label} tests were found.")
    selected: dict[str, list[str]] = {}
    for name, tests in groups.items():
        if not tests:
            problems.append(f"Group `{name}` selects no test.")
        for test in tests:
            selected.setdefault(test, []).append(name)
    problems += [f"In no group, so GitHub would skip it: {test}" for test in every if test not in selected]
    problems += [
        f"In several groups ({', '.join(names)}): {test}"
        for test, names in selected.items()
        if len(names) > 1
    ]
    return problems


def _workflow_problems() -> list[str]:
    text = WORKFLOW.read_text(encoding="utf-8")
    listed = re.findall(r"^\s+group: ([a-z-]+)\s*$", text, re.MULTILINE)
    listed += re.findall(r"check\.py ([a-z][a-z-]*)", text)
    problems = [f"Group `{name}` is not run by ci.yml." for name in ALL_GROUPS if name not in listed]
    problems += [f"ci.yml runs unknown group `{name}`." for name in listed if name not in ALL_GROUPS]
    problems += [
        f"ci.yml runs group `{name}` more than once."
        for name in ALL_GROUPS
        if listed.count(name) > 1
    ]
    return problems


counts: dict[str, int] = {}


def _coverage() -> None:
    _sync_backend()
    _install_frontend()
    backend = {name: _pytest_tests(args) for name, args in BACKEND_GROUPS.items()}
    browser = {name: _browser_tests(args) for name, args in BROWSER_GROUPS.items()}
    every_backend, every_browser = _pytest_tests([]), _browser_tests([])
    problems = (
        _partition("backend", every_backend, backend)
        + _partition("browser", every_browser, browser)
        + _workflow_problems()
    )
    # A renamed test must not leave a stale title behind.
    for name, titles in _TITLES.items():
        for title in titles:
            if not any(title in test for test in every_browser):
                problems.append(f"Group `{name}` names a test that does not exist: {title}")
    if problems:
        raise CheckFailed("\n".join(problems))
    counts.update({name: len(tests) for name, tests in {**backend, **browser}.items()})
    print(f"All {len(every_backend)} backend and {len(every_browser)} browser tests are in one group each.")


def run_group(name: str) -> None:
    if name == "coverage":
        _coverage()
    elif name == "lint-build":
        _install_frontend()
        _run([_tool("npm"), "run", "lint"], FRONTEND)
        _build_frontend()
    elif name == LOAD_GROUP:
        _sync_backend()
        _build_frontend()
        _run([_tool("uv"), "run", "python", "-m", "loadtest", "--frontend"], BACKEND)
    elif name in BACKEND_GROUPS:
        _sync_backend()
        if name == "backend-core":
            _run([_tool("bash"), "-n", "scripts/deployment-smoke-check.sh"], ROOT)
        _run([_tool("uv"), "run", "pytest", "-q", *BACKEND_GROUPS[name]], BACKEND)
    else:
        _build_frontend()
        _install_browser()
        _run(_playwright("test", *BROWSER_GROUPS[name]), FRONTEND)


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(errors="replace", line_buffering=True)
    requested = sys.argv[1:]
    if requested == ["--list"]:
        print("\n".join(ALL_GROUPS))
        return 0
    unknown = [name for name in requested if name not in ALL_GROUPS]
    if unknown:
        print(f"Unknown group: {', '.join(unknown)}. Use --list.")
        return 2

    results = []
    for name in requested or ALL_GROUPS:
        print(f"\n=== {name} ===")
        started = time.monotonic()
        try:
            run_group(name)
            outcome = "passed"
        except CheckFailed as error:
            print(error)
            outcome = "FAILED"
        results.append((name, outcome, time.monotonic() - started))

    print("\ngroup          tests  result  seconds")
    for name, outcome, seconds in results:
        print(f"{name:<14} {counts.get(name, '-')!s:>5}  {outcome}  {seconds:7.0f}")
    return 1 if any(outcome == "FAILED" for _, outcome, _ in results) else 0


if __name__ == "__main__":
    sys.exit(main())

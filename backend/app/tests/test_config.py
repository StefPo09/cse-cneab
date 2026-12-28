import os
from pathlib import Path
import subprocess
import sys

import pytest

BACKEND = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("environment, expected", [("test", "CȘE CNEAB API"), ("development", "din-env")])
def test_dot_env_is_read_except_in_tests(tmp_path: Path, environment: str, expected: str) -> None:
    (tmp_path / ".env").write_text("APP_NAME=din-env\n", encoding="utf-8")
    env = {key: value for key, value in os.environ.items() if key != "APP_NAME"}
    env.update(ENVIRONMENT=environment, PYTHONPATH=str(BACKEND), PYTHONIOENCODING="utf-8")

    result = subprocess.run(
        [sys.executable, "-c", "from app.core.config import settings; print(settings.app_name)"],
        cwd=tmp_path,
        env=env,
        capture_output=True,
        encoding="utf-8",
        check=True,
    )

    assert result.stdout.strip() == expected

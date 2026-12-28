from datetime import datetime, timedelta, timezone


def _last_sunday(year: int, month: int) -> datetime:
    last = datetime(year, month, 31, 1, tzinfo=timezone.utc)
    return last - timedelta(days=(last.weekday() + 1) % 7)


def to_romanian_time(value: datetime) -> datetime:
    """Romanian wall-clock time without a zone, without needing a time zone
    database on Windows. A value without a zone is taken to be UTC."""
    value = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
    summer = _last_sunday(value.year, 3) <= value < _last_sunday(value.year, 10)
    return (value + timedelta(hours=3 if summer else 2)).replace(tzinfo=None)


def romanian_now() -> datetime:
    return to_romanian_time(datetime.now(timezone.utc))

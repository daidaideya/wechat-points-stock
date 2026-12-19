"""Timezone helpers for consistent China-local wall time in Docker and bare metal.

Project convention for *display* and user-facing schedules (Bark push time,
"today" unreported, ql last sync shown in UI): Asia/Shanghai.

Historical rows often store naive datetimes written via datetime.utcnow().
API serialization always attaches an explicit offset/Z so browsers don't
mis-parse naive ISO strings as local when the container was UTC.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

# Windows Python installations do not always ship with the IANA timezone
# database.  Keep the explicit zone when it is available, but fall back to
# China's fixed UTC+08:00 offset so dashboard and scheduled-job requests do
# not fail at import time in a bare virtualenv.
try:
    APP_TZ = ZoneInfo("Asia/Shanghai")
except ZoneInfoNotFoundError:
    APP_TZ = timezone(timedelta(hours=8), name="Asia/Shanghai")
UTC = timezone.utc


def now_local() -> datetime:
    """Current wall clock in Asia/Shanghai (tz-aware)."""
    return datetime.now(APP_TZ)


def now_utc() -> datetime:
    return datetime.now(UTC)


def local_today_str() -> str:
    return now_local().strftime("%Y-%m-%d")


def to_aware_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Treat naive values as UTC (historical utcnow writes)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def to_local(dt: Optional[datetime]) -> Optional[datetime]:
    aware = to_aware_utc(dt)
    if aware is None:
        return None
    return aware.astimezone(APP_TZ)


def local_date(dt: Optional[datetime]) -> Optional[date]:
    """Return the Asia/Shanghai calendar date for a stored timestamp.

    Naive timestamps follow the project's legacy convention and are treated
    as UTC, matching :func:`to_local` and the database timestamp columns.
    """
    local = to_local(dt)
    return local.date() if local is not None else None


def script_wall_time_to_utc_naive(dt: Optional[datetime]) -> Optional[datetime]:
    """Convert a script-supplied timestamp to the DB's naive-UTC convention.

    QingLong scripts send ``execution_time`` as Asia/Shanghai wall time without
    an offset (``time.strftime("%Y-%m-%d %H:%M:%S")``).  Stored timestamps are
    naive UTC, so naive inputs are localised to Asia/Shanghai before conversion;
    aware values are converted directly.  ``None`` passes through.
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=APP_TZ)
    return dt.astimezone(UTC).replace(tzinfo=None)


def iso_for_api(dt: Optional[datetime]) -> Optional[str]:
    """Serialize for frontend Date parsing.

    - naive: assumed UTC (legacy utcnow storage) → append Z
    - aware: ISO with offset
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.isoformat(timespec="seconds") + "Z"
    return dt.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def local_display(dt: Optional[datetime]) -> Optional[str]:
    """Human-readable Asia/Shanghai string for settings UI (no ambiguity)."""
    local = to_local(dt)
    if local is None:
        return None
    return local.strftime("%Y-%m-%d %H:%M:%S")


def utcnow_naive() -> datetime:
    """Naive UTC timestamp for DB columns that remain timezone-unaware."""
    return datetime.utcnow()


def local_hhmm() -> str:
    return now_local().strftime("%H:%M")


def is_same_local_day(dt: Optional[datetime], other: Optional[datetime] = None) -> bool:
    if not dt:
        return False
    left = to_local(dt)
    right = to_local(other) if other is not None else now_local()
    if left is None or right is None:
        return False
    return left.date() == right.date()

"""Shift stored points report times from Asia/Shanghai wall time to UTC.

Why
---
QingLong scripts send ``execution_time`` as local wall time
(``time.strftime("%Y-%m-%d %H:%M:%S")`` in the Asia/Shanghai container) and the
ingest used to store it verbatim, while the app treats naive database timestamps
as UTC.  Points report times were therefore displayed 8 hours ahead (and the
"today" checks were shifted).

New reports are normalised at ingest (see ``app.timeutil`` /
``qinglong_service``); this script shifts existing rows in
``points_history.report_time`` and ``current_point_balances.last_report_time``
by -8 hours.

Detection compares the newest points timestamp with a UTC marker written at
ingest time (``current_point_balances.updated_at`` or
``stock_history.change_time``):

* marker + 6~10h  → rows still hold local wall time → shift
* within ±2h      → rows already UTC → no-op (idempotent)
* anything else   → abort, inspect manually

Usage
-----
    python /app/scripts/migrate_points_report_time_to_utc.py --dry-run
    python /app/scripts/migrate_points_report_time_to_utc.py
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timedelta

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import func  # noqa: E402

from app import models  # noqa: E402
from app.database import SessionLocal  # noqa: E402

SHANGHAI_OFFSET = timedelta(hours=8)
LOCAL_MIN_DELTA = timedelta(hours=6)
LOCAL_MAX_DELTA = timedelta(hours=10)
UTC_TOLERANCE = timedelta(hours=2)


def _utc_marker(db):
    """Latest timestamp known to be stored in UTC (written at ingest time)."""
    balance_updated = db.query(func.max(models.CurrentPointBalance.updated_at)).scalar()
    stock_change = db.query(func.max(models.StockHistory.change_time)).scalar()
    candidates = [value for value in (balance_updated, stock_change) if value is not None]
    return max(candidates) if candidates else None


def detect_state(db) -> str:
    """Return ``local`` (needs shift), ``utc`` (already shifted), ``empty`` or ``unknown``."""
    latest = db.query(func.max(models.PointsHistory.report_time)).scalar()
    if latest is None:
        return "empty"
    marker = _utc_marker(db)
    if marker is None:
        return "unknown"
    delta = latest - marker
    if LOCAL_MIN_DELTA <= delta <= LOCAL_MAX_DELTA:
        return "local"
    if abs(delta) <= UTC_TOLERANCE:
        return "utc"
    return "unknown"


def shift_to_utc(db, hours: int = 8):
    """Shift every stored points report timestamp back by ``hours``."""
    delta = timedelta(hours=hours)
    history_rows = (
        db.query(models.PointsHistory)
        .filter(models.PointsHistory.report_time.isnot(None))
        .all()
    )
    for row in history_rows:
        row.report_time = row.report_time - delta
    balance_rows = (
        db.query(models.CurrentPointBalance)
        .filter(models.CurrentPointBalance.last_report_time.isnot(None))
        .all()
    )
    for row in balance_rows:
        row.last_report_time = row.last_report_time - delta
    return len(history_rows), len(balance_rows)


def migrate(dry_run: bool = False) -> None:
    db = SessionLocal()
    try:
        state = detect_state(db)
        latest = db.query(func.max(models.PointsHistory.report_time)).scalar()
        marker = _utc_marker(db)
        print(f"最新积分上报时间: {latest} | UTC 参考时间: {marker} | 判定: {state}")

        if state == "empty":
            print("没有积分历史数据，无需迁移")
            return
        if state == "utc":
            print("积分上报时间已是 UTC，无需迁移")
            return
        if state != "local":
            raise SystemExit("无法判断积分时间是否为本地时间，已中止；请人工核对后再执行。")

        history_count, balance_count = shift_to_utc(db)
        print(
            f"将回退 {SHANGHAI_OFFSET}：points_history {history_count} 行，"
            f"current_point_balances {balance_count} 行"
        )
        if dry_run:
            db.rollback()
            print("--dry-run: 已回滚，未写入数据库")
        else:
            db.commit()
            print("已提交")
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="只打印计划，不写数据库")
    args = parser.parse_args()
    migrate(dry_run=args.dry_run)


if __name__ == "__main__":
    main()

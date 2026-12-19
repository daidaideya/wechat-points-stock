"""Report timestamps: scripts send Asia/Shanghai wall time, the DB stores naive UTC.

QingLong scripts report ``execution_time`` with ``time.strftime("%Y-%m-%d %H:%M:%S")``
(local wall time, no offset).  The ingest must normalise that to the database's
naive-UTC convention, otherwise the UI shows report times 8 hours ahead and the
"today" checks drift across midnight.
"""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models, schemas, timeutil
from app.database import Base
from app.services import qinglong_service

SHANGHAI = timezone(timedelta(hours=8), name="Asia/Shanghai")
UTC = timezone.utc


@pytest.fixture()
def report_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    db.add(models.MiniProgram(program_id="program-1", program_name="程序一"))
    db.commit()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


def _freeze_prune(monkeypatch):
    monkeypatch.setattr(
        qinglong_service.cleanup_service,
        "get_or_create_settings",
        lambda _db: SimpleNamespace(max_log_entries=10000, max_retention_days=0),
    )


def _points_report(execution_time):
    payload = {
        "script_id": "time-test",
        "data": {
            "wechat_accounts": [
                {
                    "wechat_id": "wxid_time_test",
                    "points_data": [
                        {"program_id": "program-1", "program_name": "程序一", "current_points": 10}
                    ],
                }
            ]
        },
    }
    if execution_time is not None:
        payload["execution_time"] = execution_time
    return schemas.PointsReportRequest.model_validate(payload)


def test_script_wall_time_is_normalized_to_utc_naive():
    assert timeutil.script_wall_time_to_utc_naive(datetime(2026, 12, 19, 21, 19, 25)) == datetime(
        2026, 12, 19, 13, 19, 25
    )
    assert timeutil.script_wall_time_to_utc_naive(
        datetime(2026, 12, 19, 21, 19, 25, tzinfo=SHANGHAI)
    ) == datetime(2026, 12, 19, 13, 19, 25)
    assert timeutil.script_wall_time_to_utc_naive(
        datetime(2026, 12, 19, 13, 19, 25, tzinfo=UTC)
    ) == datetime(2026, 12, 19, 13, 19, 25)
    assert timeutil.script_wall_time_to_utc_naive(None) is None


def test_naive_execution_time_is_stored_as_utc(report_db, monkeypatch):
    _freeze_prune(monkeypatch)

    qinglong_service.process_points_report(report_db, _points_report("2026-12-19 21:19:25"))

    history = report_db.query(models.PointsHistory).one()
    balance = report_db.query(models.CurrentPointBalance).one()
    assert history.report_time == datetime(2026, 12, 19, 13, 19, 25)
    assert balance.last_report_time == datetime(2026, 12, 19, 13, 19, 25)


def test_offset_and_utc_execution_times_store_the_same_instant(report_db, monkeypatch):
    _freeze_prune(monkeypatch)

    qinglong_service.process_points_report(report_db, _points_report("2026-12-19T21:19:25+08:00"))
    qinglong_service.process_points_report(report_db, _points_report("2026-12-19T13:19:25Z"))

    rows = report_db.query(models.PointsHistory).order_by(models.PointsHistory.id).all()
    assert [row.report_time for row in rows] == [
        datetime(2026, 12, 19, 13, 19, 25),
        datetime(2026, 12, 19, 13, 19, 25),
    ]


def test_missing_execution_time_falls_back_to_utc_now(report_db, monkeypatch):
    _freeze_prune(monkeypatch)
    before = datetime.utcnow()

    qinglong_service.process_points_report(report_db, _points_report(None))

    after = datetime.utcnow()
    history = report_db.query(models.PointsHistory).one()
    assert before - timedelta(seconds=1) <= history.report_time <= after + timedelta(seconds=1)


def test_stock_report_normalizes_naive_last_updated(report_db, monkeypatch):
    _freeze_prune(monkeypatch)
    report = schemas.StockReportRequest.model_validate({
        "program_id": "program-1",
        "products": [
            {
                "product_id": "p1",
                "product_name": "商品一",
                "stock": 3,
                "points": 100,
                "last_updated": "2026-12-19 21:19:25",
            }
        ],
    })

    qinglong_service.process_stock_report(report_db, report)

    program = report_db.query(models.MiniProgram).filter_by(program_id="program-1").one()
    stock_history = report_db.query(models.StockHistory).one()
    assert program.stock_snapshot_at == datetime(2026, 12, 19, 13, 19, 25)
    assert stock_history.change_time == datetime(2026, 12, 19, 13, 19, 25)

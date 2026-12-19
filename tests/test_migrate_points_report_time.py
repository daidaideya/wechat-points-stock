"""Migration that shifts stored points report times from local wall time to UTC."""

import importlib.util
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.database import Base


def _load_migration():
    script_path = Path(models.__file__).resolve().parents[1] / "scripts" / "migrate_points_report_time_to_utc.py"
    spec = importlib.util.spec_from_file_location("migrate_points_report_time_to_utc", script_path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


@pytest.fixture()
def migration_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


def test_detects_local_timestamps_and_shifts_them_to_utc(migration_db):
    migration = _load_migration()
    migration_db.add_all([
        models.MiniProgram(program_id="program-1", program_name="程序一"),
        models.PointsHistory(
            wechat_id="wxid_a",
            program_id="program-1",
            points=10,
            report_time=datetime(2026, 12, 19, 21, 19, 25),
        ),
        models.CurrentPointBalance(
            wechat_id="wxid_a",
            program_id="program-1",
            points=10,
            last_report_time=datetime(2026, 12, 19, 21, 19, 25),
            updated_at=datetime(2026, 12, 19, 13, 19, 26),
        ),
        models.StockHistory(
            program_id="program-1",
            product_id="p1",
            old_stock=0,
            new_stock=3,
            change_time=datetime(2026, 12, 19, 13, 19, 26),
        ),
    ])
    migration_db.commit()

    assert migration.detect_state(migration_db) == "local"

    history_count, balance_count = migration.shift_to_utc(migration_db)
    migration_db.commit()

    assert (history_count, balance_count) == (1, 1)
    history = migration_db.query(models.PointsHistory).one()
    balance = migration_db.query(models.CurrentPointBalance).one()
    assert history.report_time == datetime(2026, 12, 19, 13, 19, 25)
    assert balance.last_report_time == datetime(2026, 12, 19, 13, 19, 25)
    # 再跑一次检测应判定为 UTC，避免重复回退
    assert migration.detect_state(migration_db) == "utc"


def test_empty_database_is_reported_as_empty(migration_db):
    migration = _load_migration()

    assert migration.detect_state(migration_db) == "empty"


def test_unknown_state_is_not_shifted_automatically(migration_db):
    migration = _load_migration()
    migration_db.add_all([
        models.MiniProgram(program_id="program-1", program_name="程序一"),
        models.PointsHistory(
            wechat_id="wxid_a",
            program_id="program-1",
            points=10,
            report_time=datetime(2026, 12, 10, 21, 0, 0),
        ),
        models.CurrentPointBalance(
            wechat_id="wxid_a",
            program_id="program-1",
            points=10,
            last_report_time=datetime(2026, 12, 10, 21, 0, 0),
            updated_at=datetime(2026, 12, 19, 13, 0, 0),
        ),
    ])
    migration_db.commit()

    assert migration.detect_state(migration_db) == "unknown"

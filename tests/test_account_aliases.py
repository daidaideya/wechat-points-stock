"""Account alias resolution: external panel ids must not create duplicate users.

YYB-Go reports accounts under its own numeric id instead of the wxid.  These
tests pin the behaviour that keeps the user list wxid-keyed:

* a report keyed by an alias updates the wxid account (no new account),
* unknown ids still create an account (unchanged ingest contract),
* alias management validates collisions and never leaves stale rows,
* the repair migration's mapping table is self-consistent.
"""

from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models, schemas
from app.database import Base
from app.routers import web
from app.services import qinglong_service

WXID = "wxid_target"


@pytest.fixture()
def alias_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    db.add_all([
        models.MiniProgram(program_id="program-1", program_name="程序一"),
        models.WechatAccount(
            wechat_id=WXID,
            nickname="目标账号",
            phone="19900000000",
            sort_order=0,
        ),
        models.WechatAccountAlias(alias="2", wechat_id=WXID),
    ])
    db.commit()

    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


def _report(wechat_id: str, points: float = 100.0) -> schemas.PointsReportRequest:
    return schemas.PointsReportRequest.model_validate({
        "script_id": "alias-test",
        "execution_time": datetime.utcnow().replace(microsecond=0).isoformat(),
        "data": {
            "wechat_accounts": [{
                "wechat_id": wechat_id,
                "points_data": [{
                    "program_id": "program-1",
                    "program_name": "程序一",
                    "current_points": points,
                }],
            }],
        },
    })


def _freeze_prune(monkeypatch):
    monkeypatch.setattr(
        qinglong_service.cleanup_service,
        "get_or_create_settings",
        lambda _db: SimpleNamespace(max_log_entries=10000, max_retention_days=0),
    )


def test_report_with_alias_updates_the_wxid_account(alias_db, monkeypatch):
    _freeze_prune(monkeypatch)

    result = qinglong_service.process_points_report(alias_db, _report("2", 123.0))

    assert result["status"] == "success"
    assert [row.wechat_id for row in alias_db.query(models.WechatAccount).all()] == [WXID]
    history = alias_db.query(models.PointsHistory).one()
    assert history.wechat_id == WXID
    assert history.points == 123.0
    balance = alias_db.query(models.CurrentPointBalance).one()
    assert balance.wechat_id == WXID
    assert balance.points == 123.0


def test_report_with_alias_reuses_existing_wxid_history(alias_db, monkeypatch):
    _freeze_prune(monkeypatch)
    alias_db.add(models.PointsHistory(
        wechat_id=WXID,
        program_id="program-1",
        points=50.0,
        report_time=datetime(2026, 1, 1, 12, 0, 0),
    ))
    alias_db.commit()

    qinglong_service.process_points_report(alias_db, _report("2", 80.0))

    rows = (
        alias_db.query(models.PointsHistory)
        .order_by(models.PointsHistory.report_time.asc())
        .all()
    )
    assert [row.wechat_id for row in rows] == [WXID, WXID]
    assert [row.points for row in rows] == [50.0, 80.0]


def test_report_with_unknown_id_still_creates_account(alias_db, monkeypatch):
    _freeze_prune(monkeypatch)

    qinglong_service.process_points_report(alias_db, _report("wxid_brand_new", 10.0))

    ids = [row.wechat_id for row in alias_db.query(models.WechatAccount).order_by(models.WechatAccount.id).all()]
    assert ids == [WXID, "wxid_brand_new"]
    history = (
        alias_db.query(models.PointsHistory)
        .filter(models.PointsHistory.wechat_id == "wxid_brand_new")
        .one()
    )
    assert history.points == 10.0


def test_alias_lookup_trims_whitespace(alias_db):
    assert qinglong_service.resolve_account_alias(alias_db, " 2 ") == WXID
    assert qinglong_service.resolve_account_alias(alias_db, "unknown") == "unknown"
    assert qinglong_service.resolve_account_alias(alias_db, "") == ""


def test_update_account_replaces_aliases_and_keeps_them_when_omitted(alias_db):
    web.update_account(WXID, web.AccountUpdate(nickname="改名", aliases=["2", "pcmgr:1"]), alias_db)
    assert web._aliases_by_wechat_id(alias_db, [WXID]) == {WXID: ["2", "pcmgr:1"]}

    web.update_account(WXID, web.AccountUpdate(device="设备"), alias_db)
    assert web._aliases_by_wechat_id(alias_db, [WXID]) == {WXID: ["2", "pcmgr:1"]}

    web.update_account(WXID, web.AccountUpdate(aliases=[]), alias_db)
    assert web._aliases_by_wechat_id(alias_db, [WXID]) == {}


def test_alias_cannot_collide_with_other_account(alias_db):
    alias_db.add(models.WechatAccount(wechat_id="wxid_other", nickname="另一个"))
    alias_db.commit()

    with pytest.raises(HTTPException) as excinfo:
        web.update_account(WXID, web.AccountUpdate(aliases=["wxid_other"]), alias_db)
    assert excinfo.value.status_code == 409
    alias_db.rollback()

    alias_db.add(models.WechatAccountAlias(alias="7", wechat_id="wxid_other"))
    alias_db.commit()
    with pytest.raises(HTTPException) as excinfo:
        web.update_account(WXID, web.AccountUpdate(aliases=["7"]), alias_db)
    assert excinfo.value.status_code == 409
    alias_db.rollback()


def test_alias_cannot_equal_own_wechat_id_or_be_too_long(alias_db):
    with pytest.raises(HTTPException) as excinfo:
        web.update_account(WXID, web.AccountUpdate(aliases=[WXID]), alias_db)
    assert excinfo.value.status_code == 422
    alias_db.rollback()

    with pytest.raises(HTTPException) as excinfo:
        web.update_account(WXID, web.AccountUpdate(aliases=["x" * 101]), alias_db)
    assert excinfo.value.status_code == 422
    alias_db.rollback()


def test_delete_account_removes_its_aliases(alias_db):
    web.delete_account(WXID, alias_db)

    assert alias_db.query(models.WechatAccount).count() == 0
    assert alias_db.query(models.WechatAccountAlias).count() == 0


def test_accounts_payload_includes_aliases(alias_db):
    payload = web.get_accounts(alias_db)
    assert payload["items"][0]["wechat_id"] == WXID
    assert payload["items"][0]["aliases"] == ["2"]

    detail = web.get_account(WXID, alias_db)
    assert detail["account"]["aliases"] == ["2"]


def _load_migration_module():
    import importlib.util
    from pathlib import Path

    script_path = Path(models.__file__).resolve().parents[1] / "scripts" / "migrate_yyb_account_identity.py"
    spec = importlib.util.spec_from_file_location("migrate_yyb_account_identity", script_path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def test_yyb_identity_migration_mapping_is_self_consistent():
    import json

    migration = _load_migration_module()
    with open(migration.EXAMPLE_MAP_FILE, encoding="utf-8") as handle:
        raw = json.load(handle)
    fleets = migration.load_mapping(migration.EXAMPLE_MAP_FILE)
    targets = migration._alias_targets(fleets)
    wxids = {fleet["wxid"] for fleet in fleets}

    # Every reported YYB-Go id resolves to exactly one wxid account.
    for yyb_id in raw["reported_yyb_ids"]:
        assert targets[yyb_id] in wxids

    # No identifier is claimed by two fleets, and wxid/phone pairs are unique.
    assert len(targets) == sum(
        len(fleet["yyb_ids"]) + len(fleet["yyb_openids"]) for fleet in fleets
    )
    assert len(wxids) == len(fleets)
    assert len({fleet["phone"] for fleet in fleets}) == len(fleets)


def test_yyb_identity_migration_requires_a_local_mapping_file():
    migration = _load_migration_module()

    with pytest.raises(SystemExit):
        migration.load_mapping("/nonexistent/yyb_account_map.json")

    with pytest.raises(SystemExit):
        migration.load_mapping(migration.EXAMPLE_MAP_FILE + ".missing")

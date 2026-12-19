"""Program card metrics: in-stock product count and redeemable product count.

The card's 可兑换 number must follow the same rule as the stock center and the
stock dialog: a product counts when it is in stock (not hidden, not unlisted),
its points price fits the program's best account balance, and its optional cash
part fits that account's best cash balance.
"""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.database import Base
from app.routers import web


@pytest.fixture()
def metrics_db():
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


def seed_programs(db):
    db.add_all([
        models.MiniProgram(program_id="program-a", program_name="程序A"),
        models.MiniProgram(program_id="program-b", program_name="程序B"),
        models.WechatAccount(wechat_id="wxid_a", nickname="账号A"),
        models.CurrentPointBalance(wechat_id="wxid_a", program_id="program-a", points=500, cash=10),
        # 可兑换：纯积分，积分足够
        models.Product(
            program_id="program-a", product_id="points-ok", product_name="纯积分可兑",
            points=300, cash=0, stock=3,
        ),
        # 可兑换：积分 + 现金都够
        models.Product(
            program_id="program-a", product_id="mixed-ok", product_name="积分现金可兑",
            points=100, cash=8, stock=2,
        ),
        # 不可兑换：积分不足
        models.Product(
            program_id="program-a", product_id="points-short", product_name="积分不足",
            points=800, cash=0, stock=5,
        ),
        # 不可兑换：现金不足
        models.Product(
            program_id="program-a", product_id="cash-short", product_name="现金不足",
            points=100, cash=20, stock=5,
        ),
        # 不可兑换：无库存
        models.Product(
            program_id="program-a", product_id="out-of-stock", product_name="无货",
            points=10, cash=0, stock=0,
        ),
        # 不计入在架商品：已隐藏 / 已下架
        models.Product(
            program_id="program-a", product_id="hidden", product_name="已隐藏",
            points=10, cash=0, stock=5, is_hidden=1,
        ),
        models.Product(
            program_id="program-a", product_id="unlisted", product_name="已下架",
            points=10, cash=0, stock=5, is_unlisted=1,
        ),
        # 没有余额上报的程序：有在架商品，但可兑换数为 0
        models.Product(
            program_id="program-b", product_id="b-product", product_name="程序B商品",
            points=10, cash=0, stock=1,
        ),
    ])
    db.commit()


def test_stock_summary_counts_redeemable_products(metrics_db):
    seed_programs(metrics_db)

    summary = web.get_program_stock_summary_map(metrics_db, ["program-a", "program-b"])

    assert summary["program-a"] == {"product_count": 5, "redeemable_count": 2}
    assert summary["program-b"] == {"product_count": 1, "redeemable_count": 0}
    assert web.get_program_stock_summary_map(metrics_db, []) == {}


def test_redeemable_requires_cash_balance_when_product_costs_cash(metrics_db):
    seed_programs(metrics_db)

    # 只有积分、没有现金余额时，积分+现金商品不可兑换
    summary = web.get_program_stock_summary_map(
        metrics_db,
        ["program-a"],
        {"program-a": 500},
        {},
    )
    assert summary["program-a"]["redeemable_count"] == 1


def test_program_payload_exposes_redeemable_product_count(metrics_db):
    seed_programs(metrics_db)
    program = metrics_db.query(models.MiniProgram).filter_by(program_id="program-a").one()
    max_points = web.get_program_max_user_points_map(metrics_db, ["program-a"])
    max_cash = web.get_program_max_user_cash_map(metrics_db, ["program-a"])
    summary = web.get_program_stock_summary_map(metrics_db, ["program-a"], max_points, max_cash)

    payload = web.build_program_payload(
        program,
        {},
        web.get_program_has_stock_map(metrics_db, ["program-a"]),
        summary,
        {},
        max_points,
        max_cash,
    )

    assert payload["product_count"] == 5
    assert payload["redeemable_product_count"] == 2
    assert payload["max_user_points"] == 500.0
    assert payload["max_user_cash"] == 10.0


def test_programs_list_payload_includes_redeemable_product_count(metrics_db):
    seed_programs(metrics_db)

    payload = web.get_programs_api(page=1, size=10, kind="all", status="all", db=metrics_db)

    items = {item["program_id"]: item for item in payload["items"]}
    assert items["program-a"]["redeemable_product_count"] == 2
    assert items["program-b"]["redeemable_product_count"] == 0

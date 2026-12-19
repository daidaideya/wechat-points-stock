"""Bind YYB-Go account ids to the existing wxid-keyed users and repair the data.

Why
---
After the WeChat auth panel was switched from wool to YYB-Go, the QingLong
scripts started reporting ``wechat_id`` as the YYB-Go account id (``2``, ``4``,
``7`` ...) instead of the wxid.  The ingest endpoint auto-created numeric-keyed
placeholder users, so the user list showed sequence numbers and the real wxid
accounts stopped receiving points.

What this script does
---------------------
1. Moves ``points_history`` / ``current_point_balances`` rows that were reported
   under a YYB-Go numeric id onto the matching wxid account.  The mapping is
   read from a local ``yyb_account_map.json`` (not committed; see below) and was
   verified through the login phone number each account uses (the scripts log
   ``手机号`` per account and the wxid account already stores that phone).
2. Registers every YYB-Go identifier of a mapped account (numeric id *and*
   channel openid) in ``wechat_account_aliases``, so future reports keyed by a
   YYB-Go id keep updating the wxid user instead of creating a new one.
3. Deletes the numeric-keyed placeholder accounts.

Rows reported before ``LEGACY_BEFORE`` come from an older YYB-Go test run whose
accounts no longer exist (the YYB-Go database was recreated on 2026-12-18), so
their identity cannot be recovered; they are removed instead of being
attributed to the wrong wxid account.

The script is idempotent: running it again finds nothing left to move and only
re-asserts the aliases.  Use ``--dry-run`` to print the plan without writing.

The mapping file
----------------
``scripts/yyb_account_map.json`` (gitignored) holds the deployment-specific
identifiers, so they never enter the repository.  Copy
``scripts/yyb_account_map.example.json`` to ``scripts/yyb_account_map.json`` and
fill in the real accounts; ``YYB_ACCOUNT_MAP_FILE`` can point elsewhere.

Usage
-----
    # inside the web container
    python /app/scripts/migrate_yyb_account_identity.py --dry-run
    python /app/scripts/migrate_yyb_account_identity.py
    python /app/scripts/migrate_yyb_account_identity.py --map /path/to/map.json
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import models  # noqa: E402
from app.database import SessionLocal  # noqa: E402
from app.services import cleanup_service  # noqa: E402

# Reports before this local time belong to the previous YYB-Go account set.
LEGACY_BEFORE = datetime(2026, 12, 18, 20, 0, 0)

# The account mapping (real wxid / phone / YYB-Go openid) is deployment data,
# so it lives in a local JSON file that is not committed.  Copy
# ``yyb_account_map.example.json`` to ``yyb_account_map.json`` next to this
# script and fill in the real accounts, or point ``YYB_ACCOUNT_MAP_FILE`` at an
# existing file.  ``phone`` is the login phone number the scripts log for the
# account (it is also stored on the wxid account), which is how the mapping was
# verified: the YYB-Go nickname labels are not reliable (two fleets are labelled
# with another account's WeChat nickname).
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_MAP_FILE = os.path.join(SCRIPT_DIR, "yyb_account_map.json")
EXAMPLE_MAP_FILE = os.path.join(SCRIPT_DIR, "yyb_account_map.example.json")


def load_mapping(map_file=None):
    """Load the YYB-Go fleet mapping from a local JSON file."""
    path = os.path.abspath(map_file or os.getenv("YYB_ACCOUNT_MAP_FILE") or DEFAULT_MAP_FILE)
    if not os.path.isfile(path):
        raise SystemExit(
            f"找不到账号映射文件 {path}。\n"
            f"请参考 {EXAMPLE_MAP_FILE} 创建该文件，或用 YYB_ACCOUNT_MAP_FILE 指定路径。"
        )
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    fleets = data.get("fleets") if isinstance(data, dict) else data
    if not isinstance(fleets, list) or not fleets:
        raise SystemExit(f"账号映射文件 {path} 格式不正确: 需要非空的 fleets 列表。")
    normalized = []
    for fleet in fleets:
        if not isinstance(fleet, dict):
            raise SystemExit(f"账号映射文件 {path} 格式不正确: fleets 的每一项必须是对象。")
        wxid = str(fleet.get("wxid") or "").strip()
        yyb_ids = [str(value).strip() for value in (fleet.get("yyb_ids") or []) if str(value).strip()]
        yyb_openids = [str(value).strip() for value in (fleet.get("yyb_openids") or []) if str(value).strip()]
        if not wxid or not (yyb_ids or yyb_openids):
            raise SystemExit(f"账号映射文件 {path} 格式不正确: 每项至少需要 wxid 以及 yyb_ids/yyb_openids。")
        normalized.append({
            "wxid": wxid,
            "phone": str(fleet.get("phone") or "").strip() or None,
            "yyb_label": fleet.get("yyb_label"),
            "yyb_ids": yyb_ids,
            "yyb_openids": yyb_openids,
        })
    return normalized



def _log(message: str) -> None:
    print(message, flush=True)


def _alias_targets(fleets):
    """Return ``{alias: wxid}`` for every identifier a YYB-Go report can carry."""
    targets = {}
    for fleet in fleets:
        for alias in (*fleet["yyb_ids"], *fleet["yyb_openids"]):
            targets[alias] = fleet["wxid"]
    return targets


def _numeric_accounts(db, targets):
    return (
        db.query(models.WechatAccount)
        .filter(models.WechatAccount.wechat_id.in_(sorted(targets)))
        .order_by(models.WechatAccount.id.asc())
        .all()
    )


def migrate(dry_run: bool = False, map_file=None) -> dict:
    fleets = load_mapping(map_file)
    summary = {
        "moved_history": 0,
        "removed_legacy_history": 0,
        "moved_balances": 0,
        "merged_balances": 0,
        "removed_legacy_balances": 0,
        "aliases": 0,
        "deleted_accounts": [],
        "skipped_aliases": [],
    }

    db = SessionLocal()
    try:
        cleanup_service.ensure_current_balance_table(db)
        cleanup_service.ensure_account_alias_table(db)
        targets = _alias_targets(fleets)

        accounts_by_wxid = {
            row.wechat_id: row
            for row in db.query(models.WechatAccount)
            .filter(models.WechatAccount.wechat_id.in_(sorted(set(targets.values()))))
            .all()
        }
        missing_targets = sorted(set(targets.values()) - set(accounts_by_wxid))
        if missing_targets:
            raise SystemExit(f"目标 wxid 账号不存在，已中止: {missing_targets}")

        numeric_accounts = _numeric_accounts(db, targets)
        _log(f"发现 {len(numeric_accounts)} 个 YYB-Go 序号占位账号: "
             f"{[acc.wechat_id for acc in numeric_accounts]}")

        for account in numeric_accounts:
            numeric_id = account.wechat_id
            target_wxid = targets[numeric_id]

            # 1. points_history
            legacy_history = (
                db.query(models.PointsHistory)
                .filter(
                    models.PointsHistory.wechat_id == numeric_id,
                    models.PointsHistory.report_time < LEGACY_BEFORE,
                )
                .delete(synchronize_session=False)
            )
            summary["removed_legacy_history"] += legacy_history

            moved_history = (
                db.query(models.PointsHistory)
                .filter(
                    models.PointsHistory.wechat_id == numeric_id,
                    models.PointsHistory.report_time >= LEGACY_BEFORE,
                )
                .update({models.PointsHistory.wechat_id: target_wxid}, synchronize_session=False)
            )
            summary["moved_history"] += moved_history
            _log(
                f"  {numeric_id} -> {target_wxid}: 迁移积分历史 {moved_history} 行, "
                f"删除切换前测试数据 {legacy_history} 行"
            )

            # 2. current_point_balances (unique per wechat_id + program_id)
            numeric_balances = (
                db.query(models.CurrentPointBalance)
                .filter(models.CurrentPointBalance.wechat_id == numeric_id)
                .all()
            )
            for balance in numeric_balances:
                if balance.last_report_time and balance.last_report_time < LEGACY_BEFORE:
                    db.delete(balance)
                    summary["removed_legacy_balances"] += 1
                    continue
                existing = (
                    db.query(models.CurrentPointBalance)
                    .filter(
                        models.CurrentPointBalance.wechat_id == target_wxid,
                        models.CurrentPointBalance.program_id == balance.program_id,
                    )
                    .first()
                )
                if existing is None:
                    balance.wechat_id = target_wxid
                    summary["moved_balances"] += 1
                    continue
                numeric_time = balance.last_report_time or datetime.min
                existing_time = existing.last_report_time or datetime.min
                if numeric_time > existing_time:
                    existing.points = balance.points
                    existing.cash = balance.cash
                    existing.last_report_time = balance.last_report_time
                    existing.history_id = balance.history_id
                    existing.updated_at = balance.updated_at
                db.delete(balance)
                summary["merged_balances"] += 1

            # 3. placeholder account itself
            db.flush()
            db.delete(account)
            summary["deleted_accounts"].append(numeric_id)

        db.flush()

        # 4. aliases so future YYB-Go reports keep landing on the wxid account
        for alias, wxid in sorted(targets.items()):
            row = (
                db.query(models.WechatAccountAlias)
                .filter(models.WechatAccountAlias.alias == alias)
                .first()
            )
            if row is None:
                db.add(models.WechatAccountAlias(alias=alias, wechat_id=wxid))
                summary["aliases"] += 1
            elif row.wechat_id != wxid:
                _log(f"  别名 {alias}: 由 {row.wechat_id} 改绑到 {wxid}")
                row.wechat_id = wxid
                summary["aliases"] += 1
        _log(f"写入/校正账号别名 {summary['aliases']} 条")

        summary["remaining_accounts"] = db.query(models.WechatAccount).count()
        if dry_run:
            db.rollback()
            _log("--dry-run: 已回滚，未写入数据库")
        else:
            db.commit()
            _log("已提交")

        return summary
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="只打印计划，不写数据库")
    parser.add_argument(
        "--map",
        dest="map_file",
        default=None,
        help="账号映射 JSON 文件路径（默认 scripts/yyb_account_map.json，可用 YYB_ACCOUNT_MAP_FILE 指定）",
    )
    args = parser.parse_args()
    summary = migrate(dry_run=args.dry_run, map_file=args.map_file)
    _log("")
    _log("汇总:")
    for key, value in summary.items():
        _log(f"  {key}: {value}")


if __name__ == "__main__":
    main()

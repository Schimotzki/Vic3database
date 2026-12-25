#!/usr/bin/env python3
"""
Victoria 3 Database — Zero-Dependency Lightweight Telemetry Server (Milestone 5.2 Plan B)

Requirements:
  - Python 3.11+ standard library only (zero third-party pip packages)
  - SQLite 3.40+ with WAL mode
  - Low memory footprint (< 30 MiB RSS typical)
  - Privacy-by-design: no cookies, no raw IP persistence, no full UA persistence;
    daily UV estimation uses an in-memory random salt rotated at UTC midnight.

Endpoints:
  - POST /v/p        : Ingest single event or batch array (<= 25 events, <= 16 KB body)
  - GET  /healthz    : Service health, WAL check, queue depth, DB size, total events
  - GET  /_ops/stats : Self-contained operations dashboard (HTML / ?format=json / ?format=csv)
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import io
import json
import logging
import os
import queue
import re
import secrets
import signal
import sqlite3
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

# ---------------------------------------------------------------------------
# Strict Whitelists (kept 100% aligned with web/src/core/telemetry.ts)
# ---------------------------------------------------------------------------

ALLOWED_SITES: tuple[str, ...] = ("vic3", "vc", "ra", "erwr", "trrr")
ALLOWED_SITE_SET: frozenset[str] = frozenset(ALLOWED_SITES)

SITE_LABELS: dict[str, str] = {
    "vic3": "Victoria 3 原版",
    "vc": "Victorian Century (VC)",
    "ra": "Realism AI (RA)",
    "erwr": "ERWR 真实资源",
    "trrr": "TR+RR 兼容站",
}

ALLOWED_LOCALES: tuple[str, ...] = (
    "zh-Hans",
    "zh-Hant",
    "en",
    "ja",
    "ko",
    "ru",
    "de",
    "fr",
    "es",
    "pl",
    "pt-BR",
    "tr",
)
ALLOWED_LOCALE_SET: frozenset[str] = frozenset(ALLOWED_LOCALES)

LOCALE_NORMALIZE_MAP: dict[str, str] = {
    "zh-hans": "zh-Hans",
    "zh": "zh-Hans",
    "zh_hans": "zh-Hans",
    "zh-cn": "zh-Hans",
    "zh-hant": "zh-Hant",
    "zh_hant": "zh-Hant",
    "zh-tw": "zh-Hant",
    "zh-hk": "zh-Hant",
    "en": "en",
    "ja": "ja",
    "ko": "ko",
    "ru": "ru",
    "de": "de",
    "fr": "fr",
    "es": "es",
    "pl": "pl",
    "pt-br": "pt-BR",
    "pt_br": "pt-BR",
    "tr": "tr",
}

NON_CHINESE_LOCALES: tuple[str, ...] = tuple(
    loc for loc in ALLOWED_LOCALES if loc not in ("zh-Hans", "zh-Hant")
)

LOCALE_LABELS: dict[str, str] = {
    "zh-Hans": "简中",
    "zh-Hant": "繁體",
    "en": "EN",
    "ja": "JA",
    "ko": "KO",
    "ru": "RU",
    "de": "DE",
    "fr": "FR",
    "es": "ES",
    "pl": "PL",
    "pt-BR": "PT-BR",
    "tr": "TR",
}

ALLOWED_EVENTS: frozenset[str] = frozenset({"pv", "search", "tool", "map", "switch"})
ALLOWED_SEARCH_SOURCES: frozenset[str] = frozenset({"modal", "page", "loc"})
ALLOWED_SWITCH_KINDS: frozenset[str] = frozenset({"locale", "site", "version"})

ALLOWED_TOOLS: tuple[str, ...] = (
    "output_calc",
    "industry_planner",
    "company_solver",
    "company_composer",
    "tech_sim",
    "pop_qual",
    "patch_diff",
    "army_composer",
    "navy_composer",
    "save_import",
)
ALLOWED_TOOL_SET: frozenset[str] = frozenset(ALLOWED_TOOLS)

TOOL_LABELS: dict[str, str] = {
    "output_calc": "建筑产出计算器",
    "industry_planner": "工业规划器",
    "company_solver": "公司组合求解器",
    "company_composer": "公司自由搭配器",
    "tech_sim": "科技研究模拟器",
    "pop_qual": "人口资格计算器",
    "patch_diff": "版本与 Mod 差异对比",
    "army_composer": "陆军编成器",
    "navy_composer": "海军编成器",
    "save_import": "存档导入分析",
}

ALLOWED_TOOL_ACTIONS: frozenset[str] = frozenset(
    {"open", "calc", "save_loaded", "share", "export_xlsx", "export_md"}
)

ALLOWED_MAP_LAYERS: tuple[str, ...] = (
    "strategic",
    "resource",
    "mapi",
    "terrain",
    "trait",
    "owner",
    "incorporation",
    "delta",
    "culture",
    "cultureFilter",
    "religion",
)
ALLOWED_MAP_LAYER_SET: frozenset[str] = frozenset(ALLOWED_MAP_LAYERS)

MAP_LAYER_LABELS: dict[str, str] = {
    "owner": "国家归属 (owner)",
    "strategic": "战略区域 (strategic)",
    "resource": "资源分布 (resource)",
    "trait": "地区特质 (trait)",
    "terrain": "地形分布 (terrain)",
    "mapi": "市场准入影响 (mapi)",
    "incorporation": "整合耗时 (incorporation)",
    "delta": "原版资源差值 (delta)",
    "culture": "主体文化 (culture)",
    "cultureFilter": "文化筛选 (cultureFilter)",
    "religion": "主体宗教 (religion)",
}

BOT_UA_RE = re.compile(
    r"bot|spider|crawler|headless|lighthouse|slurp|bingpreview|"
    r"facebookexternalhit|curl/|wget/|python-requests|go-http-client|scrapy|phantomjs",
    re.IGNORECASE,
)

SAFE_PATH_RE = re.compile(r"[^A-Za-z0-9/_\-.:]")
SAFE_TOKEN_RE = re.compile(r"[^A-Za-z0-9_.\-:/]")
MULTI_SPACE_RE = re.compile(r"\s+")

MAX_BODY_BYTES = 16 * 1024  # 16 KB
MAX_BATCH_EVENTS = 25
MAX_QUEUE_SIZE = 10_000
FLUSH_INTERVAL_SEC = 2.0
CLEANUP_INTERVAL_SEC = 3600.0
ALLOWED_WINDOWS: dict[str, int | None] = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "all": None,
}

# ---------------------------------------------------------------------------
# Helpers: Privacy-Preserving Daily Salt & Normalization
# ---------------------------------------------------------------------------


def utc_today_str(ts: float | None = None) -> str:
    dt = datetime.fromtimestamp(ts if ts is not None else time.time(), tz=timezone.utc)
    return dt.strftime("%Y-%m-%d")


def extract_ua_family(user_agent: str) -> str:
    ua = (user_agent or "").lower()
    if not ua:
        return "unknown"
    if "edg/" in ua or "edge/" in ua:
        return "edge"
    if "opr/" in ua or "opera" in ua:
        return "opera"
    if "firefox/" in ua or "fxios/" in ua:
        return "firefox"
    if "chrome/" in ua or "crios/" in ua:
        return "chrome"
    if "safari/" in ua:
        return "safari"
    return "other"


class DailySaltRing:
    """In-memory only daily salt rotated automatically on UTC day change."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._day = utc_today_str()
        self._salt = secrets.token_bytes(32)

    def hash_visitor(self, client_ip: str, ua_family: str, day: str) -> str:
        with self._lock:
            if day != self._day:
                self._day = day
                self._salt = secrets.token_bytes(32)
            salt = self._salt
        h = hashlib.sha256()
        h.update(salt)
        h.update(b"|")
        h.update(client_ip.encode("utf-8", errors="ignore"))
        h.update(b"|")
        h.update(ua_family.encode("ascii", errors="ignore"))
        return h.hexdigest()[:12]


def normalize_locale(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    s = raw.strip()
    if s in ALLOWED_LOCALE_SET:
        return s
    return LOCALE_NORMALIZE_MAP.get(s.lower())


def normalize_route_path(raw: Any) -> str:
    if not isinstance(raw, str):
        return "/"
    s = raw.strip()
    if not s:
        return "/"
    # Strip query / hash defensively
    s = s.split("?", 1)[0].split("#", 1)[0]
    if not s.startswith("/"):
        s = "/" + s
    s = SAFE_PATH_RE.sub("", s)
    while "//" in s:
        s = s.replace("//", "/")
    if len(s) > 1 and s.endswith("/"):
        s = s[:-1]
    return s[:128] or "/"


def extract_section(route_path: str) -> str:
    if not route_path or route_path == "/":
        return "home"
    parts = [p for p in route_path.strip("/").split("/") if p]
    if not parts:
        return "home"
    head = parts[0]
    if len(parts) >= 2:
        sub = f"{head}/{parts[1]}"
        if sub in {
            "building/output",
            "building/planner",
            "company/solver",
            "company/composer",
            "technology/simulator",
            "pops/calculator",
            "region/statistics",
            "law/amendments",
            "military/army",
            "military/navy",
            "culture/incorporation",
        }:
            return sub
    return head[:48]


def normalize_search_query(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    q = MULTI_SPACE_RE.sub(" ", raw.strip().lower())
    if len(q) < 2:
        return None
    return q[:80]


def normalize_short_token(raw: Any, max_len: int = 64) -> str:
    if not isinstance(raw, str):
        return ""
    s = SAFE_TOKEN_RE.sub("", raw.strip())
    return s[:max_len]


def normalize_ref_host(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        return ""
    s = raw.strip().lower()
    if "://" in s:
        parsed = urlparse(s)
        s = parsed.hostname or ""
    else:
        s = s.split("/", 1)[0].split(":", 1)[0]
    s = re.sub(r"[^a-z0-9.\-]", "", s)
    return s[:64]


def validate_event(
    item: Any,
    now_ts: float,
    day_str: str,
    day_hash: str,
) -> dict[str, Any] | None:
    if not isinstance(item, dict):
        return None

    ev = item.get("e")
    if ev not in ALLOWED_EVENTS:
        return None

    site = item.get("s")
    if not isinstance(site, str) or site not in ALLOWED_SITE_SET:
        return None

    locale = normalize_locale(item.get("l"))
    if not locale:
        return None

    # Optional custom day/ts override is strictly NOT trusted from untrusted public input
    record: dict[str, Any] = {
        "ts": int(now_ts),
        "day": day_str,
        "day_hash": day_hash,
        "event": ev,
        "site": site,
        "locale": locale,
        "path": "",
        "section": "",
        "search_q": "",
        "search_src": "",
        "search_n": 0,
        "search_zero": 0,
        "tool_id": "",
        "tool_action": "",
        "map_mode": "",
        "map_key": "",
        "switch_kind": "",
        "switch_from": "",
        "switch_to": "",
        "ref_host": "",
        "version": "",
    }

    if ev == "pv":
        path = normalize_route_path(item.get("p", "/"))
        record["path"] = path
        record["section"] = extract_section(path)
        record["ref_host"] = normalize_ref_host(item.get("ref", ""))
        record["version"] = normalize_short_token(item.get("v", ""), 24)
        return record

    if ev == "search":
        q = normalize_search_query(item.get("q"))
        if not q:
            return None
        src = item.get("src")
        if src not in ALLOWED_SEARCH_SOURCES:
            return None
        raw_n = item.get("n", 0)
        try:
            n_val = max(0, min(1_000_000, int(raw_n)))
        except (TypeError, ValueError):
            n_val = 0
        raw_z = item.get("z")
        is_zero = 1 if (raw_z in (1, True, "1") or n_val == 0) else 0
        record["search_q"] = q
        record["search_src"] = src
        record["search_n"] = n_val
        record["search_zero"] = is_zero
        return record

    if ev == "tool":
        tool_id = item.get("t")
        action = item.get("a")
        if tool_id not in ALLOWED_TOOL_SET or action not in ALLOWED_TOOL_ACTIONS:
            return None
        record["tool_id"] = tool_id
        record["tool_action"] = action
        return record

    if ev == "map":
        mode = item.get("m")
        if mode not in ALLOWED_MAP_LAYER_SET:
            return None
        record["map_mode"] = mode
        record["map_key"] = normalize_short_token(item.get("k", ""), 64)
        return record

    if ev == "switch":
        kind = item.get("k")
        if kind not in ALLOWED_SWITCH_KINDS:
            return None
        from_val = normalize_short_token(item.get("from", ""), 32)
        to_val = normalize_short_token(item.get("to", ""), 32)
        if not to_val or from_val == to_val:
            return None
        record["switch_kind"] = kind
        record["switch_from"] = from_val
        record["switch_to"] = to_val
        return record

    return None


# ---------------------------------------------------------------------------
# SQLite Storage Engine (WAL + Async Batch Writer + Aggregation + Retention)
# ---------------------------------------------------------------------------

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS events_raw (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    day TEXT NOT NULL,
    day_hash TEXT NOT NULL,
    event TEXT NOT NULL,
    site TEXT NOT NULL,
    locale TEXT NOT NULL,
    path TEXT NOT NULL DEFAULT '',
    section TEXT NOT NULL DEFAULT '',
    search_q TEXT NOT NULL DEFAULT '',
    search_src TEXT NOT NULL DEFAULT '',
    search_n INTEGER NOT NULL DEFAULT 0,
    search_zero INTEGER NOT NULL DEFAULT 0,
    tool_id TEXT NOT NULL DEFAULT '',
    tool_action TEXT NOT NULL DEFAULT '',
    map_mode TEXT NOT NULL DEFAULT '',
    map_key TEXT NOT NULL DEFAULT '',
    switch_kind TEXT NOT NULL DEFAULT '',
    switch_from TEXT NOT NULL DEFAULT '',
    switch_to TEXT NOT NULL DEFAULT '',
    ref_host TEXT NOT NULL DEFAULT '',
    version TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_events_raw_day ON events_raw(day);
CREATE INDEX IF NOT EXISTS idx_events_raw_day_event ON events_raw(day, event);
CREATE INDEX IF NOT EXISTS idx_events_raw_day_hash ON events_raw(day, day_hash);

CREATE TABLE IF NOT EXISTS daily_agg (
    day TEXT NOT NULL,
    metric TEXT NOT NULL,
    site TEXT NOT NULL,
    locale TEXT NOT NULL,
    dim1 TEXT NOT NULL DEFAULT '',
    dim2 TEXT NOT NULL DEFAULT '',
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, metric, site, locale, dim1, dim2)
);

CREATE INDEX IF NOT EXISTS idx_daily_agg_metric_day ON daily_agg(metric, day);
CREATE INDEX IF NOT EXISTS idx_daily_agg_day_site_locale ON daily_agg(day, site, locale);

CREATE TABLE IF NOT EXISTS daily_uv_seen (
    day TEXT NOT NULL,
    site TEXT NOT NULL,
    locale TEXT NOT NULL,
    day_hash TEXT NOT NULL,
    PRIMARY KEY (day, site, locale, day_hash)
);

CREATE INDEX IF NOT EXISTS idx_daily_uv_seen_day ON daily_uv_seen(day);
"""


class TelemetryStore:
    def __init__(self, db_path: str, retention_days: int = 90) -> None:
        self.db_path = os.path.abspath(db_path)
        self.retention_days = max(1, int(retention_days))
        self.start_time = time.time()

        parent = os.path.dirname(self.db_path)
        if parent:
            os.makedirs(parent, exist_ok=True)

        self._write_lock = threading.Lock()
        self._queue: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=MAX_QUEUE_SIZE)
        self._stop_event = threading.Event()
        self._flush_event = threading.Event()
        self._dropped_count = 0
        self._last_cleanup_ts = 0.0

        self._conn = self._open_connection()
        self._init_schema()
        self.cleanup_expired()

        self._writer_thread = threading.Thread(
            target=self._writer_loop,
            name="telemetry-writer",
            daemon=True,
        )
        self._writer_thread.start()

    def _open_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(
            self.db_path,
            timeout=10.0,
            isolation_level=None,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.execute("PRAGMA temp_store=MEMORY;")
        conn.execute("PRAGMA cache_size=-4000;")
        return conn

    def _init_schema(self) -> None:
        with self._write_lock:
            self._conn.executescript(SCHEMA_SQL)

    def enqueue(self, records: list[dict[str, Any]]) -> int:
        accepted = 0
        for rec in records:
            try:
                self._queue.put_nowait(rec)
                accepted += 1
            except queue.Full:
                self._dropped_count += 1
        if self._queue.qsize() >= 200:
            self._flush_event.set()
        return accepted

    def queue_depth(self) -> int:
        return self._queue.qsize()

    def flush_now(self) -> int:
        batch: list[dict[str, Any]] = []
        while len(batch) < 1000:
            try:
                batch.append(self._queue.get_nowait())
            except queue.Empty:
                break
        if not batch:
            return 0
        self._write_batch(batch)
        return len(batch)

    def _writer_loop(self) -> None:
        while not self._stop_event.is_set():
            self._flush_event.wait(timeout=FLUSH_INTERVAL_SEC)
            self._flush_event.clear()
            try:
                while self.flush_now() > 0:
                    pass
                now = time.time()
                if now - self._last_cleanup_ts >= CLEANUP_INTERVAL_SEC:
                    self.cleanup_expired()
            except Exception:
                logging.exception("Error in telemetry writer loop")
        # Final drain on shutdown
        try:
            while self.flush_now() > 0:
                pass
        except Exception:
            logging.exception("Error during final telemetry flush")

    def _write_batch(self, batch: list[dict[str, Any]]) -> None:
        raw_rows = [
            (
                r["ts"],
                r["day"],
                r["day_hash"],
                r["event"],
                r["site"],
                r["locale"],
                r["path"],
                r["section"],
                r["search_q"],
                r["search_src"],
                r["search_n"],
                r["search_zero"],
                r["tool_id"],
                r["tool_action"],
                r["map_mode"],
                r["map_key"],
                r["switch_kind"],
                r["switch_from"],
                r["switch_to"],
                r["ref_host"],
                r["version"],
            )
            for r in batch
        ]

        agg_counts: dict[tuple[str, str, str, str, str, str], int] = {}
        uv_candidates: set[tuple[str, str, str, str]] = set()

        def bump(day: str, metric: str, site: str, locale: str, dim1: str = "", dim2: str = "") -> None:
            key = (day, metric, site, locale, dim1, dim2)
            agg_counts[key] = agg_counts.get(key, 0) + 1

        for r in batch:
            day = r["day"]
            site = r["site"]
            locale = r["locale"]
            ev = r["event"]
            uv_candidates.add((day, site, locale, r["day_hash"]))

            if ev == "pv":
                bump(day, "pv", site, locale, r["section"], "")
            elif ev == "search":
                bump(day, "search", site, locale, r["search_src"], r["search_q"])
                if r["search_zero"]:
                    bump(day, "search_zero", site, locale, r["search_src"], r["search_q"])
            elif ev == "tool":
                bump(day, "tool", site, locale, r["tool_id"], r["tool_action"])
            elif ev == "map":
                bump(day, "map", site, locale, r["map_mode"], r["map_key"])
            elif ev == "switch":
                bump(day, "switch", site, locale, r["switch_kind"], r["switch_to"])

        with self._write_lock:
            cur = self._conn.cursor()
            try:
                cur.execute("BEGIN IMMEDIATE;")
                cur.executemany(
                    """
                    INSERT INTO events_raw (
                        ts, day, day_hash, event, site, locale,
                        path, section, search_q, search_src, search_n, search_zero,
                        tool_id, tool_action, map_mode, map_key,
                        switch_kind, switch_from, switch_to, ref_host, version
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    raw_rows,
                )

                # Track unique daily visitor hashes without storing IP/UA
                for day, site, locale, day_hash in uv_candidates:
                    cur.execute(
                        """
                        INSERT OR IGNORE INTO daily_uv_seen (day, site, locale, day_hash)
                        VALUES (?, ?, ?, ?)
                        """,
                        (day, site, locale, day_hash),
                    )
                    if cur.rowcount > 0:
                        bump(day, "uv_daily", site, locale, "", "")

                agg_rows = [
                    (day, metric, site, locale, dim1, dim2, cnt)
                    for (day, metric, site, locale, dim1, dim2), cnt in agg_counts.items()
                ]
                cur.executemany(
                    """
                    INSERT INTO daily_agg (day, metric, site, locale, dim1, dim2, count)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(day, metric, site, locale, dim1, dim2)
                    DO UPDATE SET count = count + excluded.count
                    """,
                    agg_rows,
                )
                cur.execute("COMMIT;")
            except Exception:
                try:
                    cur.execute("ROLLBACK;")
                except Exception:
                    pass
                raise
            finally:
                cur.close()

    def cleanup_expired(self, reference_day: str | None = None) -> int:
        if reference_day:
            ref_dt = datetime.strptime(reference_day, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        else:
            ref_dt = datetime.now(tz=timezone.utc)
        cutoff = (ref_dt - timedelta(days=self.retention_days)).strftime("%Y-%m-%d")
        with self._write_lock:
            cur = self._conn.cursor()
            try:
                cur.execute("BEGIN IMMEDIATE;")
                cur.execute("DELETE FROM events_raw WHERE day < ?", (cutoff,))
                deleted_raw = cur.rowcount if cur.rowcount is not None else 0
                cur.execute("DELETE FROM daily_uv_seen WHERE day < ?", (cutoff,))
                cur.execute("COMMIT;")
                self._last_cleanup_ts = time.time()
                return max(0, deleted_raw)
            except Exception:
                try:
                    cur.execute("ROLLBACK;")
                except Exception:
                    pass
                raise
            finally:
                cur.close()

    def close(self) -> None:
        self._stop_event.set()
        self._flush_event.set()
        self._writer_thread.join(timeout=5.0)
        with self._write_lock:
            try:
                self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
            except Exception:
                pass
            self._conn.close()

    def get_health(self) -> dict[str, Any]:
        with self._write_lock:
            cur = self._conn.cursor()
            try:
                jm = str(cur.execute("PRAGMA journal_mode;").fetchone()[0]).lower()
                raw_cnt = int(cur.execute("SELECT COUNT(*) FROM events_raw;").fetchone()[0])
                agg_rows = int(cur.execute("SELECT COUNT(*) FROM daily_agg;").fetchone()[0])
                total_events = int(
                    cur.execute(
                        "SELECT COALESCE(SUM(count), 0) FROM daily_agg WHERE metric IN ('pv','search','tool','map','switch');"
                    ).fetchone()[0]
                )
            finally:
                cur.close()

        db_size = 0
        for suffix in ("", "-wal", "-shm"):
            p = self.db_path + suffix
            if os.path.exists(p):
                db_size += os.path.getsize(p)

        return {
            "status": "ok",
            "journal_mode": jm,
            "wal_ok": jm == "wal",
            "queue_depth": self.queue_depth(),
            "dropped_events": self._dropped_count,
            "db_size_bytes": db_size,
            "raw_events": raw_cnt,
            "total_events": total_events,
            "daily_agg_rows": agg_rows,
            "retention_days": self.retention_days,
            "uptime_sec": int(max(0, time.time() - self.start_time)),
        }

    def query_stats(
        self,
        window: str = "30d",
        site_filter: str = "all",
        locale_filter: str = "all",
        search_src_filter: str = "all",
    ) -> dict[str, Any]:
        win_key = window if window in ALLOWED_WINDOWS else "30d"
        win_days = ALLOWED_WINDOWS[win_key]
        site_f = site_filter if site_filter in ALLOWED_SITE_SET else "all"
        loc_norm = normalize_locale(locale_filter) if locale_filter != "all" else None
        locale_f = loc_norm if loc_norm in ALLOWED_LOCALE_SET else "all"
        src_f = search_src_filter if search_src_filter in ALLOWED_SEARCH_SOURCES else "all"

        min_day: str | None = None
        if win_days is not None:
            min_day = (datetime.now(tz=timezone.utc) - timedelta(days=win_days - 1)).strftime("%Y-%m-%d")

        def build_where(
            metric: str | None = None,
            include_site: bool = True,
            include_locale: bool = True,
            extra_sql: str = "",
            extra_params: list[Any] | None = None,
        ) -> tuple[str, list[Any]]:
            clauses: list[str] = []
            params: list[Any] = []
            if metric is not None:
                clauses.append("metric = ?")
                params.append(metric)
            if min_day is not None:
                clauses.append("day >= ?")
                params.append(min_day)
            if include_site and site_f != "all":
                clauses.append("site = ?")
                params.append(site_f)
            if include_locale and locale_f != "all":
                clauses.append("locale = ?")
                params.append(locale_f)
            if extra_sql:
                clauses.append(extra_sql)
                if extra_params:
                    params.extend(extra_params)
            where = "WHERE " + " AND ".join(clauses) if clauses else ""
            return where, params

        with self._write_lock:
            cur = self._conn.cursor()
            try:
                # 1. Overview KPIs
                w_pv, p_pv = build_where("pv")
                total_pv = int(cur.execute(f"SELECT COALESCE(SUM(count), 0) FROM daily_agg {w_pv}", p_pv).fetchone()[0])

                # UV estimation: sum of daily unique hashes (permanent in daily_agg)
                w_uv, p_uv = build_where("uv_daily")
                est_uv = int(cur.execute(f"SELECT COALESCE(SUM(count), 0) FROM daily_agg {w_uv}", p_uv).fetchone()[0])

                src_extra_sql = "dim1 = ?" if src_f != "all" else ""
                src_extra_params = [src_f] if src_f != "all" else None

                w_s, p_s = build_where("search", extra_sql=src_extra_sql, extra_params=src_extra_params)
                total_searches = int(cur.execute(f"SELECT COALESCE(SUM(count), 0) FROM daily_agg {w_s}", p_s).fetchone()[0])

                w_sz, p_sz = build_where("search_zero", extra_sql=src_extra_sql, extra_params=src_extra_params)
                zero_searches = int(cur.execute(f"SELECT COALESCE(SUM(count), 0) FROM daily_agg {w_sz}", p_sz).fetchone()[0])
                zero_rate_pct = round((zero_searches / total_searches) * 100.0, 2) if total_searches > 0 else 0.0

                w_tu, p_tu = build_where("tool", extra_sql="dim2 IN ('calc', 'save_loaded')")
                tool_uses = int(cur.execute(f"SELECT COALESCE(SUM(count), 0) FROM daily_agg {w_tu}", p_tu).fetchone()[0])

                w_ts, p_ts = build_where("tool", extra_sql="dim2 IN ('share', 'export_xlsx', 'export_md')")
                tool_shares = int(cur.execute(f"SELECT COALESCE(SUM(count), 0) FROM daily_agg {w_ts}", p_ts).fetchone()[0])

                # 2. 5 sites x 12 locales cross matrix (always global over window so matrix stays complete)
                w_mat, p_mat = build_where("pv", include_site=False, include_locale=False)
                mat_rows = cur.execute(
                    f"SELECT site, locale, SUM(count) AS c FROM daily_agg {w_mat} GROUP BY site, locale",
                    p_mat,
                ).fetchall()
                matrix: dict[str, dict[str, int]] = {
                    s: {l: 0 for l in ALLOWED_LOCALES} for s in ALLOWED_SITES
                }
                site_totals: dict[str, int] = {s: 0 for s in ALLOWED_SITES}
                locale_totals: dict[str, int] = {l: 0 for l in ALLOWED_LOCALES}
                matrix_total = 0
                for row in mat_rows:
                    s_id, l_id, cnt = row["site"], row["locale"], int(row["c"])
                    if s_id in matrix and l_id in matrix[s_id]:
                        matrix[s_id][l_id] = cnt
                        site_totals[s_id] += cnt
                        locale_totals[l_id] += cnt
                        matrix_total += cnt

                non_zh_total = sum(locale_totals[l] for l in NON_CHINESE_LOCALES)
                phase_b_priority: list[dict[str, Any]] = []
                ranked_non_zh = sorted(
                    NON_CHINESE_LOCALES,
                    key=lambda l: (-locale_totals[l], ALLOWED_LOCALES.index(l)),
                )
                for idx, loc in enumerate(ranked_non_zh, start=1):
                    cnt = locale_totals[loc]
                    share_non_zh = round((cnt / non_zh_total) * 100.0, 2) if non_zh_total > 0 else 0.0
                    share_all = round((cnt / matrix_total) * 100.0, 2) if matrix_total > 0 else 0.0
                    if cnt == 0:
                        tier = "P3-观察"
                    elif idx <= 3:
                        tier = "P1-优先"
                    elif idx <= 6:
                        tier = "P2-次优先"
                    else:
                        tier = "P3-跟进"
                    phase_b_priority.append(
                        {
                            "rank": idx,
                            "locale": loc,
                            "label": LOCALE_LABELS.get(loc, loc),
                            "pv": cnt,
                            "non_zh_share_pct": share_non_zh,
                            "all_share_pct": share_all,
                            "priority_tier": tier,
                        }
                    )

                # 3. Section PV ranking
                w_sec, p_sec = build_where("pv")
                sec_rows = cur.execute(
                    f"""
                    SELECT dim1 AS section, SUM(count) AS c
                    FROM daily_agg {w_sec}
                    GROUP BY dim1
                    ORDER BY c DESC, dim1 ASC
                    LIMIT 30
                    """,
                    p_sec,
                ).fetchall()
                sections = [
                    {
                        "section": r["section"] or "home",
                        "pv": int(r["c"]),
                        "share_pct": round((int(r["c"]) / total_pv) * 100.0, 2) if total_pv > 0 else 0.0,
                    }
                    for r in sec_rows
                ]

                # 4. 10 Tools conversion funnel
                w_tool, p_tool = build_where("tool")
                tool_rows = cur.execute(
                    f"""
                    SELECT dim1 AS tool_id, dim2 AS action, SUM(count) AS c
                    FROM daily_agg {w_tool}
                    GROUP BY dim1, dim2
                    """,
                    p_tool,
                ).fetchall()
                tool_map: dict[str, dict[str, int]] = {
                    t: {
                        "open": 0,
                        "calc": 0,
                        "save_loaded": 0,
                        "share": 0,
                        "export_xlsx": 0,
                        "export_md": 0,
                    }
                    for t in ALLOWED_TOOLS
                }
                for r in tool_rows:
                    t_id, act, cnt = r["tool_id"], r["action"], int(r["c"])
                    if t_id in tool_map and act in tool_map[t_id]:
                        tool_map[t_id][act] = cnt

                tool_funnel: list[dict[str, Any]] = []
                for t_id in ALLOWED_TOOLS:
                    m = tool_map[t_id]
                    opens = m["open"]
                    uses = m["calc"] + m["save_loaded"]
                    outputs = m["share"] + m["export_xlsx"] + m["export_md"]
                    tool_funnel.append(
                        {
                            "tool_id": t_id,
                            "label": TOOL_LABELS.get(t_id, t_id),
                            "open": opens,
                            "use": uses,
                            "calc": m["calc"],
                            "save_loaded": m["save_loaded"],
                            "output": outputs,
                            "share": m["share"],
                            "export_xlsx": m["export_xlsx"],
                            "export_md": m["export_md"],
                            "open_to_use_pct": round((uses / opens) * 100.0, 1) if opens > 0 else 0.0,
                            "use_to_output_pct": round((outputs / uses) * 100.0, 1) if uses > 0 else 0.0,
                            "open_to_output_pct": round((outputs / opens) * 100.0, 1) if opens > 0 else 0.0,
                        }
                    )
                tool_funnel.sort(key=lambda x: (-x["open"], -x["use"], ALLOWED_TOOLS.index(x["tool_id"])))

                # 5. Global Search TOP 50 & Zero-Result TOP 50
                w_top_s, p_top_s = build_where("search", extra_sql=src_extra_sql, extra_params=src_extra_params)
                top_search_rows = cur.execute(
                    f"""
                    SELECT dim2 AS query, SUM(count) AS c
                    FROM daily_agg {w_top_s}
                    GROUP BY dim2
                    ORDER BY c DESC, dim2 ASC
                    LIMIT 50
                    """,
                    p_top_s,
                ).fetchall()

                w_top_z, p_top_z = build_where("search_zero", extra_sql=src_extra_sql, extra_params=src_extra_params)
                top_zero_rows = cur.execute(
                    f"""
                    SELECT dim2 AS query, SUM(count) AS c
                    FROM daily_agg {w_top_z}
                    GROUP BY dim2
                    ORDER BY c DESC, dim2 ASC
                    LIMIT 50
                    """,
                    p_top_z,
                ).fetchall()

                zero_by_query: dict[str, int] = {}
                top_queries = [r["query"] for r in top_search_rows]
                if top_queries:
                    placeholders = ",".join("?" for _ in top_queries)
                    in_clause = f"dim2 IN ({placeholders})"
                    if src_extra_sql:
                        q_extra_sql = f"{src_extra_sql} AND {in_clause}"
                        q_extra_params = [src_f] + top_queries
                    else:
                        q_extra_sql = in_clause
                        q_extra_params = top_queries
                    w_q_z, p_q_z = build_where("search_zero", extra_sql=q_extra_sql, extra_params=q_extra_params)
                    for zr in cur.execute(
                        f"SELECT dim2 AS query, SUM(count) AS c FROM daily_agg {w_q_z} GROUP BY dim2",
                        p_q_z,
                    ).fetchall():
                        zero_by_query[zr["query"]] = int(zr["c"])

                top_searches = [
                    {
                        "query": r["query"],
                        "count": int(r["c"]),
                        "zero_count": zero_by_query.get(r["query"], 0),
                    }
                    for r in top_search_rows
                ]
                zero_result_searches = [
                    {"query": r["query"], "count": int(r["c"])} for r in top_zero_rows
                ]

                # 6. Map 11-layer distribution + resource/trait sub-key TOP
                w_map, p_map = build_where("map")
                map_mode_rows = cur.execute(
                    f"""
                    SELECT dim1 AS mode, SUM(count) AS c
                    FROM daily_agg {w_map}
                    GROUP BY dim1
                    ORDER BY c DESC, dim1 ASC
                    """,
                    p_map,
                ).fetchall()
                map_counts = {r["mode"]: int(r["c"]) for r in map_mode_rows}
                total_map_switches = sum(map_counts.values())
                map_layers = sorted(
                    [
                        {
                            "mode": m,
                            "label": MAP_LAYER_LABELS.get(m, m),
                            "count": map_counts.get(m, 0),
                            "share_pct": round((map_counts.get(m, 0) / total_map_switches) * 100.0, 2)
                            if total_map_switches > 0
                            else 0.0,
                        }
                        for m in ALLOWED_MAP_LAYERS
                    ],
                    key=lambda x: (-x["count"], ALLOWED_MAP_LAYERS.index(x["mode"])),
                )

                w_mk, p_mk = build_where("map", extra_sql="dim2 != ''")
                map_sub_rows = cur.execute(
                    f"""
                    SELECT dim1 AS mode, dim2 AS sub_key, SUM(count) AS c
                    FROM daily_agg {w_mk}
                    GROUP BY dim1, dim2
                    ORDER BY c DESC, dim1 ASC, dim2 ASC
                    LIMIT 30
                    """,
                    p_mk,
                ).fetchall()
                map_sub_items = [
                    {
                        "mode": r["mode"],
                        "mode_label": MAP_LAYER_LABELS.get(r["mode"], r["mode"]),
                        "key": r["sub_key"],
                        "count": int(r["c"]),
                    }
                    for r in map_sub_rows
                ]

                # Daily PV trend (for compact SVG sparkline)
                trend_rows = cur.execute(
                    f"""
                    SELECT day, SUM(count) AS c
                    FROM daily_agg {w_pv}
                    GROUP BY day
                    ORDER BY day ASC
                    """,
                    p_pv,
                ).fetchall()
                daily_pv_trend = [{"day": r["day"], "pv": int(r["c"])} for r in trend_rows]

            finally:
                cur.close()

        return {
            "generated_at": datetime.now(tz=timezone.utc).isoformat(),
            "filters": {
                "window": win_key,
                "site": site_f,
                "locale": locale_f,
                "search_src": src_f,
            },
            "overview": {
                "total_pv": total_pv,
                "estimated_uv": est_uv,
                "total_searches": total_searches,
                "zero_searches": zero_searches,
                "zero_search_rate_pct": zero_rate_pct,
                "tool_uses": tool_uses,
                "tool_shares": tool_shares,
                "map_switches": total_map_switches,
            },
            "site_locale_matrix": {
                "sites": list(ALLOWED_SITES),
                "locales": list(ALLOWED_LOCALES),
                "counts": matrix,
                "site_totals": site_totals,
                "locale_totals": locale_totals,
                "total": matrix_total,
            },
            "phase_b_priority": phase_b_priority,
            "sections": sections,
            "tool_funnel": tool_funnel,
            "top_searches": top_searches,
            "zero_result_searches": zero_result_searches,
            "map_layers": map_layers,
            "map_sub_items": map_sub_items,
            "daily_pv_trend": daily_pv_trend,
        }


# ---------------------------------------------------------------------------
# Export Renderers: CSV & Self-Contained HTML Dashboard (Zero External CDN)
# ---------------------------------------------------------------------------


def _csv_safe(val: Any) -> Any:
    if isinstance(val, str) and val and val[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + val
    return val


def render_stats_csv(data: dict[str, Any]) -> str:
    buf = io.StringIO()
    buf.write("\ufeff")  # UTF-8 BOM for Excel compatibility
    w = csv.writer(buf)

    ov = data["overview"]
    flt = data["filters"]
    w.writerow(["Section", "Metric / Key", "SubKey / Dimension", "Value", "Extra"])
    w.writerow(["Filters", "window", flt["window"], "site=" + flt["site"], "locale=" + flt["locale"] + ";src=" + flt["search_src"]])
    w.writerow(["Overview", "total_pv", "", ov["total_pv"], ""])
    w.writerow(["Overview", "estimated_uv", "", ov["estimated_uv"], ""])
    w.writerow(["Overview", "total_searches", "", ov["total_searches"], ""])
    w.writerow(["Overview", "zero_searches", "", ov["zero_searches"], f"{ov['zero_search_rate_pct']}%"])
    w.writerow(["Overview", "tool_uses", "", ov["tool_uses"], ""])
    w.writerow(["Overview", "tool_shares", "", ov["tool_shares"], ""])
    w.writerow(["Overview", "map_switches", "", ov["map_switches"], ""])

    mat = data["site_locale_matrix"]
    for s in mat["sites"]:
        for l in mat["locales"]:
            cnt = mat["counts"][s][l]
            if cnt > 0:
                w.writerow(["SiteLocaleMatrix", s, l, cnt, ""])

    for p in data["phase_b_priority"]:
        w.writerow(["PhaseBPriority", p["locale"], p["priority_tier"], p["pv"], f"{p['non_zh_share_pct']}%"])

    for sec in data["sections"]:
        w.writerow(["SectionRanking", sec["section"], "", sec["pv"], f"{sec['share_pct']}%"])

    for tf in data["tool_funnel"]:
        w.writerow([
            "ToolFunnel",
            tf["tool_id"],
            f"open={tf['open']};use={tf['use']};output={tf['output']}",
            f"open->use={tf['open_to_use_pct']}%",
            f"use->output={tf['use_to_output_pct']}%",
        ])

    for item in data["top_searches"]:
        w.writerow(["TopSearches", _csv_safe(item["query"]), "", item["count"], f"zero={item['zero_count']}"])

    for item in data["zero_result_searches"]:
        w.writerow(["ZeroResultSearches", _csv_safe(item["query"]), "", item["count"], ""])

    for ml in data["map_layers"]:
        w.writerow(["MapLayers", ml["mode"], "", ml["count"], f"{ml['share_pct']}%"])

    for ms in data["map_sub_items"]:
        w.writerow(["MapSubItems", ms["mode"], _csv_safe(ms["key"]), ms["count"], ""])

    return buf.getvalue()


def _svg_hbar(pct: float, color: str = "#c59d5f", width: int = 120, height: int = 10) -> str:
    clamped = max(0.0, min(100.0, float(pct)))
    fill_w = round((clamped / 100.0) * width, 1)
    return (
        f'<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
        f'aria-hidden="true" style="vertical-align:middle">'
        f'<rect x="0" y="0" width="{width}" height="{height}" rx="3" fill="#2a2d36"/>'
        f'<rect x="0" y="0" width="{fill_w}" height="{height}" rx="3" fill="{color}"/>'
        f"</svg>"
    )


def _svg_sparkline(points: list[dict[str, Any]], width: int = 560, height: int = 64) -> str:
    if not points:
        return '<div class="muted">暂无按日 PV 趋势数据</div>'
    vals = [int(p["pv"]) for p in points]
    max_v = max(vals) or 1
    pad = 6
    n = len(points)
    if n == 1:
        coords = [(width / 2, pad + (height - 2 * pad) * 0.2)]
    else:
        step = (width - 2 * pad) / (n - 1)
        coords = [
            (
                round(pad + i * step, 1),
                round(height - pad - (v / max_v) * (height - 2 * pad), 1),
            )
            for i, v in enumerate(vals)
        ]
    poly = " ".join(f"{x},{y}" for x, y in coords)
    area = f"{coords[0][0]},{height - pad} " + poly + f" {coords[-1][0]},{height - pad}"
    return (
        f'<svg viewBox="0 0 {width} {height}" width="100%" height="{height}" role="img" aria-label="Daily PV trend">'
        f'<polygon points="{area}" fill="rgba(197,157,95,0.18)"/>'
        f'<polyline points="{poly}" fill="none" stroke="#c59d5f" stroke-width="2" stroke-linejoin="round"/>'
        f"</svg>"
    )


def _esc(val: Any) -> str:
    return html.escape(str(val), quote=True)


def render_stats_html(data: dict[str, Any], health: dict[str, Any]) -> str:
    ov = data["overview"]
    flt = data["filters"]
    mat = data["site_locale_matrix"]

    def qs_link(**overrides: str) -> str:
        params = {
            "window": overrides.get("window", flt["window"]),
            "site": overrides.get("site", flt["site"]),
            "locale": overrides.get("locale", flt["locale"]),
            "search_src": overrides.get("search_src", flt["search_src"]),
        }
        if "format" in overrides:
            params["format"] = overrides["format"]
        parts = [f"{k}={_esc(v)}" for k, v in params.items()]
        return "/_ops/stats?" + "&".join(parts)

    # Filter pills
    window_links = " ".join(
        f'<a class="pill {"active" if flt["window"] == w else ""}" href="{qs_link(window=w)}">{w.upper()}</a>'
        for w in ("7d", "30d", "90d", "all")
    )
    site_options = "".join(
        f'<option value="{_esc(s)}" {"selected" if flt["site"] == s else ""}>{_esc(SITE_LABELS.get(s, s))}</option>'
        for s in ("all",) + ALLOWED_SITES
    )
    locale_options = "".join(
        f'<option value="{_esc(l)}" {"selected" if flt["locale"] == l else ""}>{_esc("全部语种" if l == "all" else f"{l} ({LOCALE_LABELS.get(l, l)})")}</option>'
        for l in ("all",) + ALLOWED_LOCALES
    )
    src_options = "".join(
        f'<option value="{_esc(src)}" {"selected" if flt["search_src"] == src else ""}>{_esc({"all": "全部搜索入口", "modal": "全局弹窗 (modal)", "page": "搜索页 (page)", "loc": "本地化检索 (/loc)"}[src])}</option>'
        for src in ("all", "modal", "page", "loc")
    )

    # Matrix table
    mat_header = "".join(f"<th>{_esc(LOCALE_LABELS.get(l, l))}<div class=\"sub\">{_esc(l)}</div></th>" for l in mat["locales"])
    mat_rows_html: list[str] = []
    max_cell = max(
        (mat["counts"][s][l] for s in mat["sites"] for l in mat["locales"]),
        default=1,
    ) or 1
    for s in mat["sites"]:
        s_total = mat["site_totals"][s]
        s_pct = round((s_total / mat["total"]) * 100.0, 1) if mat["total"] > 0 else 0.0
        cells = []
        for l in mat["locales"]:
            val = mat["counts"][s][l]
            alpha = round(0.08 + 0.52 * (val / max_cell), 2) if val > 0 else 0.0
            bg = f"background:rgba(197,157,95,{alpha});" if val > 0 else ""
            pct = round((val / mat["total"]) * 100.0, 1) if mat["total"] > 0 and val > 0 else 0.0
            cell_txt = f"<strong>{val:,}</strong><div class=\"sub\">{pct}%</div>" if val > 0 else '<span class="muted">0</span>'
            cells.append(f'<td class="num" style="{bg}">{cell_txt}</td>')
        mat_rows_html.append(
            f"<tr><th>{_esc(SITE_LABELS.get(s, s))}<div class=\"sub\">{_esc(s)}</div></th>"
            + "".join(cells)
            + f'<td class="num"><strong>{s_total:,}</strong><div class="sub">{s_pct}%</div></td></tr>'
        )
    locale_foot = "".join(
        f'<td class="num"><strong>{mat["locale_totals"][l]:,}</strong></td>' for l in mat["locales"]
    )

    # Phase B priority badges
    phase_b_rows = "".join(
        f"<tr>"
        f'<td class="num">#{p["rank"]}</td>'
        f'<td><strong>{_esc(p["locale"])}</strong> <span class="muted">({_esc(p["label"])})</span></td>'
        f'<td class="num">{p["pv"]:,}</td>'
        f'<td class="num">{p["non_zh_share_pct"]}%</td>'
        f'<td>{_svg_hbar(p["non_zh_share_pct"], "#5b9bd5", 110, 9)}</td>'
        f'<td><span class="badge tier-{p["priority_tier"][:2].lower()}">{_esc(p["priority_tier"])}</span></td>'
        f"</tr>"
        for p in data["phase_b_priority"]
    )

    # Section ranking
    max_sec = max((s["pv"] for s in data["sections"]), default=1) or 1
    sec_rows = "".join(
        f"<tr>"
        f"<td><code>/{_esc('' if s['section'] == 'home' else s['section'])}</code></td>"
        f'<td class="num">{s["pv"]:,}</td>'
        f'<td class="num">{s["share_pct"]}%</td>'
        f'<td>{_svg_hbar((s["pv"] / max_sec) * 100.0, "#c59d5f", 140, 10)}</td>'
        f"</tr>"
        for s in data["sections"]
    ) or '<tr><td colspan="4" class="muted">暂无板块访问数据</td></tr>'

    # Tool funnel
    tool_rows = "".join(
        f"<tr>"
        f'<td><strong>{_esc(t["label"])}</strong><div class="sub">{_esc(t["tool_id"])}</div></td>'
        f'<td class="num">{t["open"]:,}</td>'
        f'<td class="num">{t["use"]:,}<div class="sub">{t["open_to_use_pct"]}%</div></td>'
        f'<td class="num">{t["output"]:,}<div class="sub">占使用 {t["use_to_output_pct"]}%</div></td>'
        f'<td class="num sub">share:{t["share"]} / xlsx:{t["export_xlsx"]} / md:{t["export_md"]}</td>'
        f'<td>{_svg_hbar(t["open_to_use_pct"], "#52b788", 96, 8)}<div style="margin-top:3px">{_svg_hbar(t["open_to_output_pct"], "#e09f3e", 96, 8)}</div></td>'
        f"</tr>"
        for t in data["tool_funnel"]
    )

    # Top searches & Zero result searches
    top_search_rows = "".join(
        f"<tr><td class=\"num\">{i}</td><td><code>{_esc(s['query'])}</code></td><td class=\"num\">{s['count']:,}</td><td class=\"num\">{s['zero_count']:,}</td></tr>"
        for i, s in enumerate(data["top_searches"], start=1)
    ) or '<tr><td colspan="4" class="muted">暂无搜索词记录</td></tr>'

    zero_search_rows = "".join(
        f"<tr><td class=\"num\">{i}</td><td><code>{_esc(s['query'])}</code></td><td class=\"num\">{s['count']:,}</td></tr>"
        for i, s in enumerate(data["zero_result_searches"], start=1)
    ) or '<tr><td colspan="3" class="muted">暂无无结果搜索词</td></tr>'

    # Map layers & sub-items
    max_map = max((m["count"] for m in data["map_layers"]), default=1) or 1
    map_layer_rows = "".join(
        f"<tr>"
        f"<td>{_esc(m['label'])}</td>"
        f'<td class="num">{m["count"]:,}</td>'
        f'<td class="num">{m["share_pct"]}%</td>'
        f'<td>{_svg_hbar((m["count"] / max_map) * 100.0, "#7ea8be", 130, 10)}</td>'
        f"</tr>"
        for m in data["map_layers"]
    )
    map_sub_rows = "".join(
        f"<tr><td>{_esc(m['mode_label'])}</td><td><code>{_esc(m['key'])}</code></td><td class=\"num\">{m['count']:,}</td></tr>"
        for m in data["map_sub_items"]
    ) or '<tr><td colspan="3" class="muted">暂无资源/特质子项切换数据</td></tr>'

    db_kb = round(health["db_size_bytes"] / 1024.0, 1)

    return f"""<!doctype html>
<html lang="zh-Hans">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Vic3database 轻量运营看板 (/_ops/stats)</title>
  <style>
    :root {{
      --bg: #111318;
      --card: #191c24;
      --border: #2a2e39;
      --text: #e8e6df;
      --muted: #9398a6;
      --accent: #c59d5f;
      --ok: #52b788;
      --warn: #e09f3e;
      --bad: #e06c75;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0; padding: 20px 24px 48px;
      background: var(--bg); color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
      font-size: 13px; line-height: 1.5;
    }}
    a {{ color: var(--accent); text-decoration: none; }}
    code {{ background: #232734; padding: 1px 5px; border-radius: 4px; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }}
    header {{
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 12px; margin-bottom: 18px; padding-bottom: 14px; border-bottom: 1px solid var(--border);
    }}
    h1 {{ margin: 0; font-size: 19px; font-weight: 600; color: #f4efe6; }}
    h2 {{ margin: 0 0 12px; font-size: 15px; font-weight: 600; color: #f0e6d2; }}
    .sub {{ font-size: 11px; color: var(--muted); font-weight: 400; }}
    .muted {{ color: var(--muted); }}
    .toolbar {{ display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }}
    .pill {{
      display: inline-block; padding: 5px 10px; border-radius: 6px;
      border: 1px solid var(--border); background: var(--card); color: var(--text); font-size: 12px;
    }}
    .pill.active {{ border-color: var(--accent); background: rgba(197,157,95,0.18); color: #f6e7c8; }}
    select, button {{
      background: var(--card); color: var(--text); border: 1px solid var(--border);
      border-radius: 6px; padding: 5px 9px; font-size: 12px;
    }}
    button {{ cursor: pointer; border-color: var(--accent); color: #f6e7c8; }}
    .kpi-grid {{
      display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px; margin-bottom: 18px;
    }}
    .card {{
      background: var(--card); border: 1px solid var(--border); border-radius: 10px;
      padding: 14px 16px; margin-bottom: 16px;
    }}
    .kpi {{ margin-bottom: 0; }}
    .kpi-label {{ font-size: 12px; color: var(--muted); }}
    .kpi-val {{ font-size: 24px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; color: #f6efe2; }}
    .grid-2 {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; }}
    .table-wrap {{ overflow-x: auto; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 12px; }}
    th, td {{ padding: 7px 8px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: middle; }}
    th {{ color: #d8d4c8; font-weight: 600; background: rgba(255,255,255,0.02); }}
    .num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
    .badge {{ display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; }}
    .tier-p1 {{ background: rgba(82,183,136,0.22); color: #8ce9b5; }}
    .tier-p2 {{ background: rgba(224,159,62,0.22); color: #f6c978; }}
    .tier-p3 {{ background: rgba(147,152,166,0.18); color: #b8becb; }}
    .health-strip {{ font-size: 11px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 14px; }}
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Victoria 3 Database · 零隐私轻量运营看板</h1>
      <div class="health-strip">
        <span>WAL: <strong style="color:{'#52b788' if health['wal_ok'] else '#e06c75'}">{_esc(health['journal_mode'].upper())}</strong></span>
        <span>DB: {db_kb} KB</span>
        <span>总聚合事件: {health['total_events']:,}</span>
        <span>队列深度: {health['queue_depth']}</span>
        <span>保留期: {health['retention_days']} 天 (聚合永久保留)</span>
      </div>
    </div>
    <div class="toolbar">
      {window_links}
      <form method="get" action="/_ops/stats" style="display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center">
        <input type="hidden" name="window" value="{_esc(flt['window'])}">
        <select name="site" aria-label="站点筛选">{site_options}</select>
        <select name="locale" aria-label="语种筛选">{locale_options}</select>
        <select name="search_src" aria-label="搜索入口筛选">{src_options}</select>
        <button type="submit">应用筛选</button>
      </form>
      <a class="pill" href="{qs_link(format='json')}">JSON</a>
      <a class="pill" href="{qs_link(format='csv')}">CSV</a>
    </div>
  </header>

  <section class="kpi-grid">
    <div class="card kpi">
      <div class="kpi-label">总访问量 (PV)</div>
      <div class="kpi-val">{ov['total_pv']:,}</div>
      <div class="sub">时间窗: {_esc(flt['window'].upper())}</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label">估算独立访客 (UV)</div>
      <div class="kpi-val">{ov['estimated_uv']:,}</div>
      <div class="sub">无 Cookie · 每日随机盐哈希</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label">全局搜索次数</div>
      <div class="kpi-val">{ov['total_searches']:,}</div>
      <div class="sub">modal / page / loc</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label">无结果搜索占比</div>
      <div class="kpi-val">{ov['zero_search_rate_pct']}%</div>
      <div class="sub">无结果 {ov['zero_searches']:,} 次</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label">工具实际计算/导入</div>
      <div class="kpi-val">{ov['tool_uses']:,}</div>
      <div class="sub">calc + save_loaded</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label">工具分享与导出</div>
      <div class="kpi-val">{ov['tool_shares']:,}</div>
      <div class="sub">share / xlsx / md</div>
    </div>
  </section>

  <section class="card">
    <h2>按日 PV 趋势</h2>
    {_svg_sparkline(data['daily_pv_trend'])}
  </section>

  <section class="card">
    <h2>1. 5 站 × 12 语种访问占比交叉矩阵</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>站点</th>{mat_header}<th class="num">站点合计</th></tr>
        </thead>
        <tbody>
          {"".join(mat_rows_html)}
        </tbody>
        <tfoot>
          <tr><th>语种合计</th>{locale_foot}<td class="num"><strong>{mat['total']:,}</strong></td></tr>
        </tfoot>
      </table>
    </div>
  </section>

  <div class="grid-2">
    <section class="card">
      <h2>2. Paradox 脚本解读器 Phase B 翻译优先级建议（非中文语种降序）</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th class="num">排名</th><th>语种</th><th class="num">PV</th><th class="num">非中占比</th><th>分布</th><th>建议</th></tr></thead>
          <tbody>{phase_b_rows}</tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h2>3. 各板块访问排行</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>板块路由</th><th class="num">PV</th><th class="num">占比</th><th>分布</th></tr></thead>
          <tbody>{sec_rows}</tbody>
        </table>
      </div>
    </section>
  </div>

  <section class="card">
    <h2>4. 10 大工具转化漏斗（打开 open → 计算/导入 calc/save_loaded → 分享/导出 share/xlsx/md）</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>工具</th>
            <th class="num">打开 (open)</th>
            <th class="num">计算/导入</th>
            <th class="num">分享/导出</th>
            <th class="num">输出细分</th>
            <th>转化漏斗（绿:使用 / 橙:输出）</th>
          </tr>
        </thead>
        <tbody>{tool_rows}</tbody>
      </table>
    </div>
  </section>

  <div class="grid-2">
    <section class="card">
      <h2>5A. 全局搜索词 TOP 50（当前入口: {_esc(flt['search_src'])}）</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th class="num">#</th><th>搜索词（归一化）</th><th class="num">次数</th><th class="num">其中无结果</th></tr></thead>
          <tbody>{top_search_rows}</tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h2>5B. 无结果搜索词 TOP 50（当前入口: {_esc(flt['search_src'])}）</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th class="num">#</th><th>无结果词（补库/别名线索）</th><th class="num">次数</th></tr></thead>
          <tbody>{zero_search_rows}</tbody>
        </table>
      </div>
    </section>
  </div>

  <div class="grid-2">
    <section class="card">
      <h2>6A. 地图 11 图层切换分布（共 {ov['map_switches']:,} 次）</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>图层模式</th><th class="num">切换次数</th><th class="num">占比</th><th>分布</th></tr></thead>
          <tbody>{map_layer_rows}</tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h2>6B. 地图资源 / 特质子项 TOP 榜</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>所属图层</th><th>资源 / 特质 Key</th><th class="num">切换次数</th></tr></thead>
          <tbody>{map_sub_rows}</tbody>
        </table>
      </div>
    </section>
  </div>
</body>
</html>
"""


# ---------------------------------------------------------------------------
# HTTP Server Handler
# ---------------------------------------------------------------------------


class TelemetryHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(
        self,
        server_address: tuple[str, int],
        store: TelemetryStore,
        salt_ring: DailySaltRing,
    ) -> None:
        super().__init__(server_address, TelemetryRequestHandler)
        self.store = store
        self.salt_ring = salt_ring


class TelemetryRequestHandler(BaseHTTPRequestHandler):
    server: TelemetryHTTPServer  # type: ignore[assignment]
    timeout = 5.0

    def setup(self) -> None:
        super().setup()
        try:
            self.request.settimeout(self.timeout)
        except Exception:
            pass

    def log_message(self, format: str, *args: Any) -> None:
        # Privacy: never log client IP addresses or raw User-Agents
        return

    def _send_common_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_common_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_text(self, status: int, content_type: str, text: str) -> None:
        body = text.encode("utf-8")
        self.send_response(status)
        self._send_common_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _client_ip_ephemeral(self) -> str:
        x_real = (self.headers.get("X-Real-IP") or "").strip()
        if x_real:
            return x_real
        xff = (self.headers.get("X-Forwarded-For") or "").strip()
        if xff:
            return xff.split(",", 1)[0].strip()
        return str(self.client_address[0]) if self.client_address else "0.0.0.0"

    def do_OPTIONS(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/v/p":
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_common_headers()
            self.send_header("Allow", "POST, OPTIONS")
            self.end_headers()
            return
        self.send_response(HTTPStatus.NOT_FOUND)
        self._send_common_headers()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/healthz":
            self._send_json(HTTPStatus.OK, self.server.store.get_health())
            return

        if path == "/_ops/stats":
            # Flush pending events so dashboard reads up-to-date counts immediately
            self.server.store.flush_now()
            qs = parse_qs(parsed.query)
            window = (qs.get("window") or ["30d"])[0]
            site = (qs.get("site") or ["all"])[0]
            locale = (qs.get("locale") or ["all"])[0]
            search_src = (qs.get("search_src") or ["all"])[0]
            fmt = (qs.get("format") or ["html"])[0].lower()

            stats = self.server.store.query_stats(
                window=window,
                site_filter=site,
                locale_filter=locale,
                search_src_filter=search_src,
            )
            if fmt == "json":
                self._send_json(HTTPStatus.OK, stats)
                return
            if fmt == "csv":
                csv_text = render_stats_csv(stats)
                body = csv_text.encode("utf-8")
                self.send_response(HTTPStatus.OK)
                self._send_common_headers()
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header(
                    "Content-Disposition",
                    f'attachment; filename="vicdata-telemetry-{stats["filters"]["window"]}.csv"',
                )
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            health = self.server.store.get_health()
            html_page = render_stats_html(stats, health)
            self._send_text(HTTPStatus.OK, "text/html; charset=utf-8", html_page)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/v/p":
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            return

        ua = self.headers.get("User-Agent") or ""
        if BOT_UA_RE.search(ua):
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_common_headers()
            self.end_headers()
            return

        raw_len = self.headers.get("Content-Length")
        if raw_len is None:
            self._send_json(HTTPStatus.LENGTH_REQUIRED, {"error": "length_required"})
            return
        try:
            content_len = int(raw_len)
        except ValueError:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_content_length"})
            return

        if content_len <= 0:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "empty_body"})
            return
        if content_len > MAX_BODY_BYTES:
            self._send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "payload_too_large"})
            return

        raw_body = self.rfile.read(content_len)
        if len(raw_body) > MAX_BODY_BYTES:
            self._send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "payload_too_large"})
            return

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_json"})
            return

        if isinstance(payload, dict):
            items = [payload]
        elif isinstance(payload, list):
            if len(payload) == 0:
                self.send_response(HTTPStatus.NO_CONTENT)
                self._send_common_headers()
                self.end_headers()
                return
            if len(payload) > MAX_BATCH_EVENTS:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "batch_too_large", "max": MAX_BATCH_EVENTS})
                return
            items = payload
        else:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_payload"})
            return

        now_ts = time.time()
        day_str = utc_today_str(now_ts)
        client_ip = self._client_ip_ephemeral()
        ua_family = extract_ua_family(ua)
        day_hash = self.server.salt_ring.hash_visitor(client_ip, ua_family, day_str)

        valid_records: list[dict[str, Any]] = []
        for item in items:
            rec = validate_event(item, now_ts=now_ts, day_str=day_str, day_hash=day_hash)
            if rec is not None:
                valid_records.append(rec)

        if not valid_records:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "no_valid_events"})
            return

        self.server.store.enqueue(valid_records)
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_common_headers()
        self.end_headers()


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Victoria 3 Database zero-dependency telemetry server (SQLite WAL)."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=4190, help="Bind port (default: 4190)")
    parser.add_argument(
        "--db",
        default="./telemetry.db",
        help="SQLite database file path (default: ./telemetry.db)",
    )
    parser.add_argument(
        "--retention-days",
        type=int,
        default=90,
        help="Raw event retention period in days (default: 90)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
    )
    args = parse_args(argv)
    store = TelemetryStore(db_path=args.db, retention_days=args.retention_days)
    salt_ring = DailySaltRing()
    httpd = TelemetryHTTPServer((args.host, args.port), store=store, salt_ring=salt_ring)

    shutdown_once = threading.Event()

    def handle_signal(signum: int, _frame: Any) -> None:
        if shutdown_once.is_set():
            return
        shutdown_once.set()
        logging.info("Received signal %s, flushing telemetry queue and shutting down...", signum)
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, handle_signal)

    logging.info(
        "Vicdata telemetry server listening on http://%s:%d (db=%s, retention=%dd)",
        args.host,
        args.port,
        store.db_path,
        store.retention_days,
    )
    try:
        httpd.serve_forever(poll_interval=0.5)
    finally:
        httpd.server_close()
        store.close()
        logging.info("Telemetry server stopped cleanly.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env node
/**
 * End-to-end contract verification for server/telemetry-server.py (Milestone 5.2 Plan B).
 *
 * Launches a temporary telemetry server backed by a temporary SQLite DB, verifies:
 *  1. GET /healthz (WAL mode, queue depth, DB size, total events)
 *  2. POST /v/p batch ingestion (5 sites, 12 locales, search normalization & zero-result,
 *     10 tools funnel, 11 map layers, switch events, size/batch/whitelist rejection, bot UA filtering)
 *  3. Zero-privacy guarantee (no Set-Cookie, no raw IP or full UA persisted in SQLite)
 *  4. Daily aggregation & retention cleanup (expired events_raw purged while daily_agg persists)
 *  5. GET /_ops/stats (self-contained HTML without external CDN, JSON structure & filters, CSV export)
 */

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SERVER_SCRIPT = path.resolve(REPO_ROOT, "server", "telemetry-server.py");

function resolvePythonBin() {
  const candidates = process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
  for (const bin of candidates) {
    const res = spawnSync(bin, ["--version"], { encoding: "utf8" });
    if (res.status === 0 && /Python 3\.(1[1-9]|[2-9]\d)/i.test(`${res.stdout}${res.stderr}`)) {
      return bin;
    }
  }
  throw new Error("Python 3.11+ is required to run check_telemetry_contract.mjs");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/healthz`);
      if (res.ok) {
        return await res.json();
      }
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Telemetry server did not become healthy in time: ${lastErr}`);
}

async function startServer(pythonBin, port, dbPath, retentionDays = 90) {
  const child = spawn(
    pythonBin,
    [SERVER_SCRIPT, "--host", "127.0.0.1", "--port", String(port), "--db", dbPath, "--retention-days", String(retentionDays)],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stderrBuf = "";
  child.stderr.on("data", (chunk) => {
    stderrBuf += chunk.toString("utf8");
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const health = await waitForHealth(baseUrl);
    return { child, baseUrl, health, getStderr: () => stderrBuf };
  } catch (err) {
    child.kill();
    throw new Error(`${err.message}\nServer stderr:\n${stderrBuf}`);
  }
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

async function run() {
  const pythonBin = resolvePythonBin();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vicdata-telemetry-test-"));
  const dbPath = path.join(tmpDir, "telemetry.db");
  const port = await getFreePort();

  let serverHandle = null;
  try {
    serverHandle = await startServer(pythonBin, port, dbPath, 90);
    const { baseUrl, health } = serverHandle;

    // 1. Verify /healthz & WAL mode
    assert.equal(health.status, "ok", "healthz status should be ok");
    assert.equal(health.journal_mode, "wal", "SQLite journal_mode must be wal");
    assert.equal(health.wal_ok, true, "wal_ok must be true");
    assert.equal(typeof health.queue_depth, "number");
    assert.equal(typeof health.db_size_bytes, "number");
    assert.equal(health.retention_days, 90);

    // 2. Single application/json POST + privacy headers check
    const singleRes = await fetch(`${baseUrl}/v/p`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
        "X-Real-IP": "203.0.113.77",
      },
      body: JSON.stringify({ e: "pv", s: "vic3", l: "zh-Hans", p: "/country", v: "1.15.3" }),
    });
    assert.equal(singleRes.status, 204, "single event should return 204");
    assert.equal(singleRes.headers.get("set-cookie"), null, "must never set cookies");

    // 3. Batch text/plain POST covering 5 sites, 12 locales, search/zero-search, tools, map layers, switch
    const longQuery = "SuperLongSearchQuery_" + "x".repeat(100);
    const batch1 = [
      { e: "pv", s: "vic3", l: "en", p: "/building/output" },
      { e: "pv", s: "vc", l: "ja", p: "/law" },
      { e: "pv", s: "vc", l: "ja", p: "/company/solver" },
      { e: "pv", s: "ra", l: "ko", p: "/character" },
      { e: "pv", s: "erwr", l: "ru", p: "/region" },
      { e: "pv", s: "trrr", l: "de", p: "/region" },
      { e: "pv", s: "vic3", l: "fr", p: "/technology/simulator" },
      { e: "pv", s: "vic3", l: "es", p: "/goods" },
      { e: "pv", s: "vic3", l: "pl", p: "/party" },
      { e: "pv", s: "vic3", l: "pt-BR", p: "/journal" },
      { e: "pv", s: "vic3", l: "tr", p: "/achievement" },
      { e: "pv", s: "vic3", l: "zh-Hant", p: "/diff" },
      { e: "search", s: "vic3", l: "zh-Hans", q: "  Steel   Mill ", src: "modal", n: 8, z: 0 },
      { e: "search", s: "vc", l: "ja", q: "NonExistentTerm_Alpha", src: "loc", n: 0, z: 1 },
      { e: "search", s: "vc", l: "ja", q: "nonexistentterm_alpha", src: "loc", n: 0, z: 1 },
      { e: "search", s: "vic3", l: "en", q: longQuery, src: "page", n: 0, z: 1 },
      { e: "tool", s: "vic3", l: "zh-Hans", t: "company_solver", a: "open" },
      { e: "tool", s: "vic3", l: "zh-Hans", t: "company_solver", a: "calc" },
      { e: "tool", s: "vic3", l: "zh-Hans", t: "company_solver", a: "export_xlsx" },
      { e: "tool", s: "vic3", l: "en", t: "save_import", a: "open" },
      { e: "tool", s: "vic3", l: "en", t: "save_import", a: "save_loaded" },
      { e: "map", s: "erwr", l: "ru", m: "resource", k: "building_coal_mine" },
      { e: "map", s: "erwr", l: "ru", m: "trait", k: "state_trait_rhine_river" },
      { e: "map", s: "vc", l: "ja", m: "delta", k: "building_oil_rig" },
      { e: "switch", s: "vc", l: "ja", k: "site", from: "vic3", to: "vc" },
    ];
    assert.equal(batch1.length, 25);

    const batchRes = await fetch(`${baseUrl}/v/p`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/133.0",
        "X-Real-IP": "198.51.100.42",
      },
      body: JSON.stringify(batch1),
    });
    assert.equal(batchRes.status, 204, "25-event batch should return 204");

    // 3b. XSS & CSV formula-injection payload resilience check
    const securityBatch = [
      { e: "search", s: "vic3", l: "en", q: "<script>alert(1)</script>", src: "modal", n: 0, z: 1 },
      { e: "search", s: "vic3", l: "en", q: "=cmd|' /C calc'!A0", src: "page", n: 0, z: 1 },
    ];
    const secRes = await fetch(`${baseUrl}/v/p`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 Chrome/131.0",
        "X-Real-IP": "198.51.100.99",
      },
      body: JSON.stringify(securityBatch),
    });
    assert.equal(secRes.status, 204);

    // 4. Bot UA filtering (must return 204 and NOT record into DB)
    for (const botUa of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "HeadlessChrome/120.0", "Chrome-Lighthouse"]) {
      const botRes = await fetch(`${baseUrl}/v/p`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": botUa },
        body: JSON.stringify({ e: "pv", s: "vic3", l: "en", p: "/bot-should-not-count" }),
      });
      assert.equal(botRes.status, 204, `bot UA ${botUa} should silently 204`);
    }

    // 5. Validation & abuse limits (>25 events, >16KB body, invalid site/locale)
    const overBatch = Array.from({ length: 26 }, () => ({ e: "pv", s: "vic3", l: "en", p: "/x" }));
    const overBatchRes = await fetch(`${baseUrl}/v/p`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      body: JSON.stringify(overBatch),
    });
    assert.equal(overBatchRes.status, 400, ">25 batch must be rejected with 400");

    const hugeBody = JSON.stringify({ e: "pv", s: "vic3", l: "en", p: "/" + "a".repeat(17000) });
    const hugeRes = await fetch(`${baseUrl}/v/p`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      body: hugeBody,
    });
    assert.equal(hugeRes.status, 413, ">16KB payload must be rejected with 413");

    const badSiteRes = await fetch(`${baseUrl}/v/p`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      body: JSON.stringify({ e: "pv", s: "evil_site", l: "en", p: "/" }),
    });
    assert.equal(badSiteRes.status, 400, "non-whitelisted site must be rejected");

    // 6. Query /_ops/stats JSON (also triggers flush)
    const statsRes = await fetch(`${baseUrl}/_ops/stats?format=json&window=30d`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();

    assert.equal(stats.overview.total_pv, 13, "total_pv should be 13 (excluding 3 bots)");
    assert.equal(stats.overview.total_searches, 6, "total_searches should be 6");
    assert.equal(stats.overview.zero_searches, 5, "zero_searches should be 5");
    assert.equal(stats.overview.zero_search_rate_pct, 83.33, "zero_search_rate_pct should be 83.33%");
    assert.equal(stats.overview.tool_uses, 2, "calc + save_loaded = 2");
    assert.equal(stats.overview.tool_shares, 1, "export_xlsx = 1");
    assert.equal(stats.overview.map_switches, 3, "map_switches should be 3");

    // Verify 5 sites x 12 locales matrix completeness & Phase B priority ordering (ja has 2 PV -> rank #1)
    assert.equal(stats.site_locale_matrix.sites.length, 5);
    assert.equal(stats.site_locale_matrix.locales.length, 12);
    assert.equal(stats.phase_b_priority[0].locale, "ja", "ja should rank #1 in Phase B non-Chinese priority");
    assert.equal(stats.phase_b_priority[0].pv, 2);

    // Verify search query normalization & <= 80 char truncation
    const truncatedTerm = longQuery.toLowerCase().slice(0, 80);
    assert.ok(
      stats.zero_result_searches.some((x) => x.query === "nonexistentterm_alpha" && x.count === 2),
      "zero_result_searches must include normalized nonexistentterm_alpha with count 2",
    );
    assert.ok(
      stats.zero_result_searches.some((x) => x.query === truncatedTerm && x.query.length === 80),
      "overlong search query must be truncated to 80 chars",
    );
    assert.ok(
      stats.top_searches.some((x) => x.query === "steel mill" && x.count === 1),
      "top_searches must normalize whitespace & lowercase",
    );

    // Verify filtered query (site=vc, locale=ja, search_src=loc)
    const filteredRes = await fetch(`${baseUrl}/_ops/stats?format=json&window=7d&site=vc&locale=ja&search_src=loc`);
    const filtered = await filteredRes.json();
    assert.equal(filtered.overview.total_pv, 2);
    assert.equal(filtered.overview.total_searches, 2);
    assert.equal(filtered.zero_result_searches.length, 1);
    assert.equal(filtered.zero_result_searches[0].query, "nonexistentterm_alpha");

    // Verify tool funnel stats
    const solverRow = stats.tool_funnel.find((t) => t.tool_id === "company_solver");
    assert.ok(solverRow);
    assert.equal(solverRow.open, 1);
    assert.equal(solverRow.use, 1);
    assert.equal(solverRow.output, 1);
    assert.equal(solverRow.open_to_use_pct, 100);
    assert.equal(solverRow.use_to_output_pct, 100);

    // Verify map layers & sub-items
    assert.equal(stats.map_layers.length, 11);
    assert.ok(stats.map_sub_items.some((m) => m.mode === "resource" && m.key === "building_coal_mine"));

    // 7. Verify HTML dashboard (zero external CDN) & CSV export
    const htmlRes = await fetch(`${baseUrl}/_ops/stats?window=30d`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes("5 站 × 12 语种"), "HTML should contain 5x12 matrix heading");
    assert.ok(htmlText.includes("Phase B"), "HTML should contain Phase B priority section");
    assert.ok(htmlText.includes("10 大工具转化漏斗"), "HTML should contain tool funnel section");
    assert.ok(htmlText.includes("nonexistentterm_alpha"), "HTML should render zero-result search term");
    assert.ok(htmlText.includes("<svg"), "HTML should contain inline SVG charts");
    // Verify HTML XSS escaping (must never emit raw <script>alert(1)</script>)
    assert.ok(!htmlText.includes("<script>alert(1)</script>"), "HTML must escape XSS payloads in search terms");
    assert.ok(htmlText.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "HTML must render escaped search term");
    assert.ok(!/<(?:script|link)[^>]+https?:\/\//i.test(htmlText), "HTML must have ZERO external CDN scripts/styles");

    const csvRes = await fetch(`${baseUrl}/_ops/stats?format=csv&window=30d`);
    assert.equal(csvRes.status, 200);
    const csvBuf = Buffer.from(await csvRes.arrayBuffer());
    assert.ok(
      csvBuf.length >= 3 && csvBuf[0] === 0xef && csvBuf[1] === 0xbb && csvBuf[2] === 0xbf,
      "CSV response bytes should include UTF-8 BOM",
    );
    const csvText = csvBuf.subarray(3).toString("utf8");
    assert.ok(csvText.includes("ZeroResultSearches,nonexistentterm_alpha"), "CSV should export zero-result searches");
    assert.ok(csvText.includes("'=cmd|"), "CSV must neutralize leading '=' formula injection");
    assert.ok(csvText.includes("ToolFunnel,company_solver"), "CSV should export tool funnel");

    // 7b. Verify DailySaltRing rotates salt across UTC day boundary
    const saltCheck = spawnSync(
      pythonBin,
      [
        "-c",
        `
import importlib.util, sys
spec = importlib.util.spec_from_file_location("telemetry_server", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
ring = mod.DailySaltRing()
h1 = ring.hash_visitor("203.0.113.1", "chrome", "2026-12-25")
h2 = ring.hash_visitor("203.0.113.1", "chrome", "2026-12-25")
h3 = ring.hash_visitor("203.0.113.1", "chrome", "2026-12-26")
assert h1 == h2 and len(h1) == 12
assert h1 != h3, "salt must rotate across UTC midnight"
print("SALT_ROTATE_OK")
`,
        SERVER_SCRIPT,
      ],
      { encoding: "utf8" },
    );
    assert.equal(saltCheck.status, 0, `DailySaltRing check failed: ${saltCheck.stderr}`);
    assert.ok(saltCheck.stdout.includes("SALT_ROTATE_OK"));

    // 8. Inspect SQLite directly for zero-privacy compliance (no raw IP or full UA stored)
    const privacyCheck = spawnSync(
      pythonBin,
      [
        "-c",
        `
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
rows = conn.execute("SELECT * FROM events_raw").fetchall()
assert len(rows) == 28, f"expected 28 raw events, got {len(rows)}"
blob = repr(rows)
for forbidden in ("203.0.113.77", "198.51.100.42", "Mozilla/5.0", "Chrome/131", "Firefox/133", "/bot-should-not-count"):
    assert forbidden not in blob, f"privacy/bot violation: found {forbidden}"
for r in rows:
    day_hash = r[3]
    assert len(day_hash) == 12 and all(c in "0123456789abcdef" for c in day_hash), f"bad day_hash: {day_hash}"
# Seed an expired 120-day-old row in events_raw & daily_agg to verify retention cleanup on restart
conn.execute(
    "INSERT INTO events_raw (ts, day, day_hash, event, site, locale, path, section) VALUES (1, '2020-01-01', 'abcdef012345', 'pv', 'vic3', 'en', '/old', 'old')"
)
conn.execute(
    "INSERT INTO daily_agg (day, metric, site, locale, dim1, dim2, count) VALUES ('2020-01-01', 'pv', 'vic3', 'en', 'old', '', 5)"
)
conn.commit()
conn.close()
print("PRIVACY_AND_SEED_OK")
`,
        dbPath,
      ],
      { encoding: "utf8" },
    );
    assert.equal(privacyCheck.status, 0, `SQLite privacy check failed: ${privacyCheck.stderr}`);
    assert.ok(privacyCheck.stdout.includes("PRIVACY_AND_SEED_OK"));

    // 9. Graceful shutdown + restart to verify 90-day raw cleanup & permanent daily_agg retention
    await stopServer(serverHandle.child);
    serverHandle = null;

    const port2 = await getFreePort();
    serverHandle = await startServer(pythonBin, port2, dbPath, 90);
    const health2 = serverHandle.health;
    assert.equal(health2.raw_events, 28, "expired 2020-01-01 events_raw row must be purged on startup");

    const allStatsRes = await fetch(`${serverHandle.baseUrl}/_ops/stats?format=json&window=all`);
    const allStats = await allStatsRes.json();
    assert.equal(
      allStats.overview.total_pv,
      13 + 5,
      "daily_agg must permanently retain 2020-01-01 historical aggregate under window=all",
    );

    console.log(
      "[PASS] check_telemetry_contract: WAL mode, batch ingestion, bot filter, zero-privacy DB, 90d retention cleanup, HTML/JSON/CSV dashboard verified.",
    );
  } finally {
    if (serverHandle) {
      await stopServer(serverHandle.child);
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Windows file handle delay fallback
    }
  }
}

run().catch((err) => {
  console.error("[FAIL] check_telemetry_contract:", err);
  process.exit(1);
});

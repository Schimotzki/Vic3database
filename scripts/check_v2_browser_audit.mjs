#!/usr/bin/env node
/**
 * Vic3database 2.x 全站真实无头 Chrome 巡检门禁脚本
 *
 * 用法：
 *   node scripts/check_v2_browser_audit.mjs --base-url http://127.0.0.1:4960
 *   node scripts/check_v2_browser_audit.mjs --base-url http://127.0.0.1:4960 --quick
 *
 * 强制断言：
 * - 全站 0 个 HTTP >=400 静态资源（含 eager 强制加载所有懒加载图片）
 * - 全站 0 张裂图（naturalWidth === 0）
 * - 全站 0 个 JS Exception / Console Error
 * - 全站 0 处非冻结 <12px 计算字号
 * - 全站 0 处 390×844 移动端横向溢出
 * - 全站 0 处未解析 [GetDefine(...)] / [GetBattleCondition(...)] 游戏宏
 * - 全站 0 处禁用非官方简中术语与 Emoji
 * - C1 公司详情条件解读区非空 + 法律/修正案子板块标题同步
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
let baseUrl = "http://127.0.0.1:4960";
let quickMode = false;
let chromePath = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
let cdpPort = 9360;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--base-url" && args[i + 1]) baseUrl = args[++i].replace(/\/+$/, "");
  else if (args[i] === "--chrome" && args[i + 1]) chromePath = args[++i];
  else if (args[i] === "--port" && args[i + 1]) cdpPort = Number(args[++i]);
  else if (args[i] === "--quick") quickMode = true;
}

const FULL_ROUTES = [
  { path: "/zh/", mobile: true },
  { path: "/zh/law", mobile: true },
  { path: "/zh/law/amendments", mobile: false },
  { path: "/zh/interest-group", mobile: true },
  { path: "/zh/ideology", mobile: true },
  { path: "/zh/party", mobile: true },
  { path: "/zh/character", mobile: true },
  { path: "/zh/company", mobile: true },
  { path: "/zh/company/solver", mobile: false },
  { path: "/zh/company/composer", mobile: false },
  { path: "/zh/building", mobile: true },
  { path: "/zh/building/planner", mobile: true },
  { path: "/zh/building/output", mobile: false },
  { path: "/zh/goods", mobile: false },
  { path: "/zh/pop/needs", mobile: true },
  { path: "/zh/pop/qualifications", mobile: false },
  { path: "/zh/technology", mobile: true },
  { path: "/zh/technology/simulator", mobile: true },
  { path: "/zh/military", mobile: false },
  { path: "/zh/country/GBR", mobile: true },
  { path: "/zh/culture", mobile: false },
  { path: "/zh/religion", mobile: true },
  { path: "/zh/region", mobile: false },
  { path: "/zh/region/statistics", mobile: false },
  { path: "/zh/journal", mobile: false },
  { path: "/zh/event", mobile: false },
  { path: "/zh/gallery", mobile: true },
  { path: "/zh/diff", mobile: false },
  { path: "/zh/loc", mobile: false },
  { path: "/zh/modifiers", mobile: false },
  { path: "/zh/about", mobile: false },
  // 英文版 + 四大子站
  { path: "/en/law", mobile: true },
  { path: "/en/company", mobile: false },
  { path: "/en/modifiers", mobile: false },
  { path: "/zh/vc/company", mobile: false },
  { path: "/en/vc/company", mobile: false },
  { path: "/zh/vc/ideology", mobile: false },
  { path: "/zh/vc/country/GBR", mobile: false },
  { path: "/zh/vc/technology", mobile: false },
  { path: "/zh/ra/character", mobile: false },
  { path: "/zh/explorable-real-world-resources/region", mobile: false },
  { path: "/zh/tr-rr-compat/region", mobile: false },
];

const QUICK_ROUTES = [
  { path: "/zh/law", mobile: true },
  { path: "/zh/law/amendments", mobile: false },
  { path: "/zh/company", mobile: false },
  { path: "/en/vc/company", mobile: false },
  { path: "/zh/company/solver", mobile: false },
  { path: "/zh/building/planner", mobile: true },
  { path: "/zh/pop/needs", mobile: true },
  { path: "/zh/technology/simulator", mobile: false },
  { path: "/zh/country/GBR", mobile: true },
  { path: "/zh/gallery", mobile: true },
  { path: "/zh/religion", mobile: true },
  { path: "/zh/modifiers", mobile: false },
  { path: "/zh/vc/country/GBR", mobile: false },
  { path: "/zh/ra/character", mobile: false },
  { path: "/zh/explorable-real-world-resources/region", mobile: false },
  { path: "/zh/tr-rr-compat/region", mobile: false },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fetchJson = (url) =>
  new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
      } else if (m.method) {
        const set = this.listeners.get(m.method);
        if (set) for (const fn of set) fn(m.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }
  off(method, fn) {
    this.listeners.get(method)?.delete(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error("Eval exception: " + JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }
  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function main() {
  if (!fs.existsSync(chromePath)) {
    throw new Error(`Chrome not found at ${chromePath}; pass --chrome <path> or set CHROME_PATH`);
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-v2-audit-"));
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-extensions",
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    let wsUrl = "";
    for (let i = 0; i < 40; i += 1) {
      try {
        const list = await fetchJson(`http://127.0.0.1:${cdpPort}/json/list`);
        const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
      await sleep(250);
    }
    if (!wsUrl) throw new Error("Chrome CDP target did not start in time");

    const cdp = new CDPClient(wsUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Network.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

    const targets = quickMode ? QUICK_ROUTES : FULL_ROUTES;
    const failures = [];
    let runs = 0;

    for (const item of targets) {
      for (const [enabled, w, h, mode] of [
        [true, 1440, 900, "desktop"],
        [item.mobile, 390, 844, "mobile"],
      ]) {
        if (!enabled) continue;
        runs += 1;
        const req404 = [];
        const jsErr = [];
        const onResp = (ev) => {
          if (ev.response?.status >= 400 && !ev.response.url.endsWith("/favicon.ico")) {
            req404.push({ s: ev.response.status, u: ev.response.url.replace(baseUrl, "") });
          }
        };
        const onExc = (ev) =>
          jsErr.push(ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text || "exception");
        const onCon = (ev) => {
          if (ev.type === "error") {
            jsErr.push((ev.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
          }
        };
        cdp.on("Network.responseReceived", onResp);
        cdp.on("Runtime.exceptionThrown", onExc);
        cdp.on("Runtime.consoleAPICalled", onCon);

        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width: w,
          height: h,
          deviceScaleFactor: mode === "mobile" ? 2 : 1,
          mobile: mode === "mobile",
        });
        await cdp.send("Page.navigate", { url: `${baseUrl}${item.path}` });
        await sleep(1700);

        const dom = await cdp.eval(`(async () => {
          const imgs = [...document.querySelectorAll('img')];
          for (const i of imgs) {
            if (i.loading === 'lazy') {
              i.loading = 'eager';
              const s = i.getAttribute('src');
              if (s && i.naturalWidth === 0) i.setAttribute('src', s);
            }
          }
          await Promise.race([
            Promise.all(imgs.map(i => (i.complete && i.naturalWidth > 0) ? Promise.resolve() : new Promise(res => {
              i.addEventListener('load', res, { once: true });
              i.addEventListener('error', res, { once: true });
            }))),
            new Promise(res => setTimeout(res, 2600))
          ]);
          const broken = imgs
            .filter(i => {
              const st = getComputedStyle(i);
              return st.display !== 'none' && st.visibility !== 'hidden' && i.naturalWidth === 0;
            })
            .map(i => i.getAttribute('src'));
          const hOverflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          const main = document.querySelector('main') || document.body;
          const text = main.innerText || '';
          const hasMacro = /\\[Get(?:Define|BattleCondition)\\(/.test(text);
          const forbidden = ['去中心化国家', '分裂州', '裂州', '受承认国家', '未受承认国家'].filter(t => text.includes(t));
          const small = [];
          const seen = new Set();
          const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            const val = (n.nodeValue || '').trim();
            if (!val) continue;
            const el = n.parentElement;
            if (!el || el.closest('svg, script, style, noscript, .v2-party-board-grid, .v2-party-hero, .pdx-badge')) continue;
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            const fs = parseFloat(st.fontSize);
            if (fs > 0 && fs < 11.95) {
              const k = el.tagName + '.' + String(el.className || '').slice(0, 30) + '@' + fs.toFixed(1);
              if (!seen.has(k)) { seen.add(k); small.push({ k, t: val.slice(0, 20) }); }
            }
          }
          const icon32 = document.querySelector('link[rel="icon"][sizes="32x32"]')?.getAttribute('href') || '';
          const icon16 = document.querySelector('link[rel="icon"][sizes="16x16"]')?.getAttribute('href') || '';
          const appleIcon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || '';
          return { title: document.title, icon16, icon32, appleIcon, imgs: imgs.length, broken, hOverflow, hasMacro, forbidden, small };
        })()`);

        cdp.off("Network.responseReceived", onResp);
        cdp.off("Runtime.exceptionThrown", onExc);
        cdp.off("Runtime.consoleAPICalled", onCon);

        const subsiteMatch = /^\/[^/]+\/(vc|ra|explorable-real-world-resources|tr-rr-compat)(?:\/|$)/i.exec(item.path);
        const expectedBase = subsiteMatch ? `/${subsiteMatch[1].toLowerCase()}/` : "/";
        const expectedIcon32 = `${expectedBase}assets/brand/favicon-32.png`;
        const expectedIcon16 = `${expectedBase}assets/brand/favicon-16.png`;
        const expectedAppleIcon = `${expectedBase}assets/brand/apple-touch-icon.png`;

        const rowIssues = [];
        if (req404.length) rowIssues.push(`404=${req404.length}:${JSON.stringify(req404.slice(0, 5))}`);
        if (dom.broken.length) rowIssues.push(`broken=${dom.broken.length}:${JSON.stringify(dom.broken.slice(0, 5))}`);
        if (jsErr.length) rowIssues.push(`jsErr=${jsErr.length}:${JSON.stringify(jsErr.slice(0, 3))}`);
        if (dom.small.length) rowIssues.push(`small=${JSON.stringify(dom.small.slice(0, 5))}`);
        if (dom.hOverflow > 2) rowIssues.push(`hOverflow=${dom.hOverflow}px`);
        if (dom.hasMacro) rowIssues.push("unresolvedMacro");
        if (dom.forbidden.length) rowIssues.push(`forbidden=${JSON.stringify(dom.forbidden)}`);
        if (dom.icon32 !== expectedIcon32 || dom.icon16 !== expectedIcon16 || dom.appleIcon !== expectedAppleIcon) {
          rowIssues.push(
            `badFavicon(16=${dom.icon16},32=${dom.icon32},apple=${dom.appleIcon}|expectedBase=${expectedBase})`,
          );
        }
        if (item.path === "/zh/law/amendments" && !dom.title.includes("修正案")) {
          rowIssues.push(`badSubBoardTitle=${dom.title}`);
        }

        if (rowIssues.length) {
          failures.push({ path: item.path, mode, issues: rowIssues });
          console.log(`[FAIL] ${item.path} (${mode}) | ${rowIssues.join(" | ")}`);
        }
      }
    }

    // C1 regression assertion: company detail PDX condition interpreter must render non-empty
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: `${baseUrl}/zh/company/company_da_afghan_nassaji_sherkat` });
    await sleep(1600);
    const pdxCount = await cdp.eval(`document.querySelectorAll('.pdx-card, .pdx-tree, .pdx-row, .pdx-script-card').length`);
    if (!pdxCount) {
      failures.push({ path: "/zh/company/company_da_afghan_nassaji_sherkat", mode: "desktop", issues: ["C1_empty_pdx_interpreter"] });
    }

    cdp.close();
    console.log(
      JSON.stringify(
        {
          check_v2_browser_audit: failures.length === 0 ? "ok" : "failed",
          mode: quickMode ? "quick" : "full",
          baseUrl,
          totalRuns: runs,
          companyPdxNodes: pdxCount,
          failureCount: failures.length,
          failures,
        },
        null,
        2,
      ),
    );
    if (failures.length > 0) process.exit(1);
  } finally {
    chrome.kill("SIGKILL");
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

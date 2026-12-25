import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const originalUrl = process.argv[2] || "https://vic3database.org/index.html?version=1.15.3&lang=zh-Hans";
const vcUrl = process.argv[3] || "https://vic3database.org/vc/index.html?lang=zh-Hans";
const chromePath = process.env.VC_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const debugPort = 9292;
const chrome = spawn(chromePath, [`--remote-debugging-port=${debugPort}`, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore", windowsHide: true });

try {
  const original = await inspectSite(originalUrl, "#/country/AUS?tab=flavor");
  assert.equal(original.badges, 0, `original site must not render VC badges: ${JSON.stringify(original)}`);
  assert.equal(original.visibleVcFilters, 0, `original site must not render visible VC filters: ${JSON.stringify(original)}`);

  const vc = await inspectSite(vcUrl, "#/building");
  assert.ok(vc.badges > 0, `VC site must retain VC badges: ${JSON.stringify(vc)}`);
  assert.ok(vc.visibleVcFilters > 0, `VC site must retain VC filters: ${JSON.stringify(vc)}`);

  console.log(JSON.stringify({ vc_badge_site_scope_browser: "ok", original, vc }, null, 2));
} finally {
  chrome.kill();
}

async function inspectSite(baseUrl, route) {
  await waitForDebugger();
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let sequence = 0;
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const resolve = pending.get(message.id);
    if (!resolve) return;
    pending.delete(message.id);
    resolve(message);
  });
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++sequence;
    pending.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url: `${baseUrl}${route}` });
  const end = Date.now() + 30000;
  let result = {};
  while (Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const evaluated = await send("Runtime.evaluate", {
      expression: `(() => ({
        ready: Boolean(document.body?.dataset?.view && !document.querySelector(".fatal-error")),
        view: document.body?.dataset?.view || "",
        badges: document.querySelectorAll(".tag-vc,.vc-change-added,.vc-change-adjusted,.tag-vc-added,.tag-vc-adjusted").length,
        visibleVcFilters: [...document.querySelectorAll("button")].filter((node) => /VC新增|VC调整/.test(node.textContent || "") && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0).length,
      }))()`,
      returnByValue: true,
    });
    result = evaluated.result?.result?.value || {};
    if (result.ready && ["country", "building"].includes(result.view)) break;
  }
  socket.close();
  return result;
}

async function waitForDebugger() {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    try {
      if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Chrome debug port did not start");
}

// Minimal headless-Chrome CDP helper shared by the QA audit checks.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startChrome(debugPort = 9333) {
  const chromePath = process.env.VC_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const profile = path.join(os.tmpdir(), `qa-audit-chrome-${Date.now()}-${debugPort}`);
  const chrome = spawn(chromePath, [`--remote-debugging-port=${debugPort}`, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 100; i += 1) {
    try { await fetch(`http://127.0.0.1:${debugPort}/json/list`); break; } catch { await sleep(100); }
  }
  return {
    kill() { chrome.kill(); },
    async openPage(viewport) {
      const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json();
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
      let id = 0;
      const pending = new Map();
      const listeners = [];
      ws.onmessage = (message) => {
        const data = JSON.parse(message.data);
        if (data.id && pending.has(data.id)) {
          const { resolve, reject } = pending.get(data.id);
          pending.delete(data.id);
          if (data.error) reject(new Error(data.error.message)); else resolve(data.result);
        } else if (data.method) listeners.forEach((fn) => fn(data));
      };
      const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
      await send("Page.enable");
      await send("Runtime.enable");
      await send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
      const errors = [];
      listeners.push((m) => { if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); });
      const page = {
        errors,
        async goto(url) { await send("Page.navigate", { url }); await sleep(400); },
        async evaluate(fn, ...args) {
          const expression = `(${fn})(${args.map((a) => JSON.stringify(a)).join(",")})`;
          const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
          return result.result.value;
        },
        async waitFor(fn, description, ms = 60000) {
          const end = Date.now() + ms;
          while (Date.now() < end) {
            try { if (await page.evaluate(fn)) return true; } catch { /* page still loading */ }
            await sleep(100);
          }
          throw new Error(`timeout: ${description}`);
        },
        async key(key) {
          const code = key === "Enter" ? 13 : 0;
          await send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code });
          await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
        },
        async setViewport(v) { await send("Emulation.setDeviceMetricsOverride", { width: v.width, height: v.height, deviceScaleFactor: 1, mobile: false }); await sleep(200); },
        async screenshot(file) {
          const { data } = await send("Page.captureScreenshot", { format: "png" });
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, Buffer.from(data, "base64"));
        },
        close() { ws.close(); },
      };
      return page;
    },
  };
}

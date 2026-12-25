import { startChrome, sleep } from "./lib/qa-cdp.mjs";
const [base, size, hash = "region"] = process.argv.slice(2);
const [w, h] = size.split("x").map(Number);
const chrome = await startChrome(9466);
try {
  const page = await chrome.openPage({ width: w, height: h });
  await page.goto(`${base}?lang=zh-Hans#/${hash}`);
  await page.waitFor(() => document.body.dataset.view === "region" && document.querySelector(".results")?.getBoundingClientRect().width > 0, "boot");
  await sleep(9000);
  const snap = () => page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`; };
    return { cls: document.body.className, results: r(".results"), filters: r(".filters"), toolbar: r(".map-toolbar"), lt: r("#leftPanelToggle"), bt: r("#bottomPanelToggle"), map: r("#mapPanel"), canvasPainted: (() => { const c = document.querySelector("#mapCanvas"); return c ? `${c.width}x${c.height}` : null; })() };
  });
  console.log("initial", JSON.stringify(await snap()));
  await page.evaluate(() => document.querySelector("#leftPanelToggle")?.click()); await sleep(500);
  console.log("after left toggle", JSON.stringify(await snap()));
  await page.evaluate(() => document.querySelector("#leftPanelToggle")?.click()); await sleep(500);
  await page.evaluate(() => document.querySelector("#bottomPanelToggle")?.click()); await sleep(500);
  console.log("after bottom toggle", JSON.stringify(await snap()));
  await page.screenshot(process.env.OUT || "screenshots/qa-1502/toggle-probe.png");
} finally { chrome.kill(); }

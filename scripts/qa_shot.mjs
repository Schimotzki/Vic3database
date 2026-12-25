// Screenshot helper: node scripts/qa_shot.mjs <url-with-hash> <WxH> <outfile> [waitExpr]
import { startChrome, sleep } from "./lib/qa-cdp.mjs";
const [url, size, out, waitExpr] = process.argv.slice(2);
const [w, h] = size.split("x").map(Number);
const chrome = await startChrome(9444);
try {
  const page = await chrome.openPage({ width: w, height: h });
  await page.goto(url);
  await page.waitFor(() => document.body.dataset.view, "boot");
  await sleep(Number(process.env.SHOT_WAIT || 6000));
  if (waitExpr) await page.waitFor(new Function(`return (${waitExpr})`), "waitExpr", 90000).catch(() => {});
  const m = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: getComputedStyle(e).display }; };
    return { view: document.body.dataset.view, cls: document.body.className, scrollH: document.documentElement.scrollHeight, detail: r("#detail"), results: r(".results"), filters: r(".filters"), map: r("#mapPanel"), layout: r(".layout") };
  });
  console.log(JSON.stringify(m));
  await page.screenshot(out);
  console.log("errors", page.errors.length);
} finally { chrome.kill(); }

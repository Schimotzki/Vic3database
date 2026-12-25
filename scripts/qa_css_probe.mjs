// node scripts/qa_css_probe.mjs <url> <WxH> <selector> <prop,prop,...>
import { startChrome, sleep } from "./lib/qa-cdp.mjs";
const [url, size, selector, props] = process.argv.slice(2);
const [w, h] = size.split("x").map(Number);
const chrome = await startChrome(9477);
try {
  const page = await chrome.openPage({ width: w, height: h });
  await page.goto(url);
  await page.waitFor(() => document.body.dataset.view, "boot");
  await sleep(Number(process.env.W || 6000));
  console.log(JSON.stringify(await page.evaluate((sel, list) => { const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e); return Object.fromEntries(list.split(",").map((p) => [p, cs.getPropertyValue(p)])); }, selector, props)));
} finally { chrome.kill(); }

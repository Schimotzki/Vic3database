// node scripts/qa_wrap_probe.mjs <url> <WxH> <selector>  -> lists elements whose text wraps mid-word (height > 1.6 line)
import { startChrome, sleep } from "./lib/qa-cdp.mjs";
const [url, size, selector] = process.argv.slice(2);
const [w, h] = size.split("x").map(Number);
const chrome = await startChrome(9511);
try {
  const page = await chrome.openPage({ width: w, height: h });
  await page.goto(url);
  await page.waitFor(() => document.body.dataset.view, "boot");
  await sleep(Number(process.env.W || 9000));
  console.log(JSON.stringify(await page.evaluate((sel) => {
    const out = [];
    for (const e of document.querySelectorAll(sel)) {
      const cs = getComputedStyle(e); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
      if (e.getBoundingClientRect().height > lh * 1.6) out.push(`${e.textContent.trim()} (${Math.round(e.getBoundingClientRect().width)}px)`);
    }
    return { total: document.querySelectorAll(sel).length, wrapped: out.slice(0, 12), wrappedCount: out.length };
  }, selector)));
} finally { chrome.kill(); }

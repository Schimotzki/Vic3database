import { startChrome, sleep } from "./lib/qa-cdp.mjs";
const base = process.argv[2], size = process.argv[3], routes = process.argv.slice(4);
const [w,h]=size.split("x").map(Number);
const chrome = await startChrome(9455);
try {
  for (const r of routes) {
    const page = await chrome.openPage({ width: w, height: h });
    await page.goto(`${base}?lang=zh-Hans#/${r}`);
    await page.waitFor(() => document.body.dataset.view, "boot");
    await sleep(Number(process.env.W||7000));
    const m = await page.evaluate(() => { const pane=document.querySelector("#companySolverDetailPane"); const g=(s)=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)} ${getComputedStyle(e).display}`;}; return { pane: pane ? `${pane.hidden} len=${pane.innerHTML.length} ${getComputedStyle(pane).display}` : null, view: document.body.dataset.view, cls: document.body.className, pad: getComputedStyle(document.querySelector('.layout')).paddingTop, scrollH: document.documentElement.scrollHeight, detail: g('#detail'), results: g('.results'), filters: g('.filters'), map: g('#mapPanel') }; });
    console.log(r, JSON.stringify(m));
    page.close();
  }
} finally { chrome.kill(); }

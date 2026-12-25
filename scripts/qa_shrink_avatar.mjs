// One-off: shrink the about-dialog developer avatar (2200x2200, 1.4 MB) to 256x256 using headless Chrome's canvas.
// node scripts/qa_shrink_avatar.mjs <imageUrlOnRunningServer> <outFile>
import fs from "node:fs";
import { startChrome } from "./lib/qa-cdp.mjs";
const [src, out] = process.argv.slice(2);
const chrome = await startChrome(9499);
try {
  const page = await chrome.openPage({ width: 800, height: 600 });
  await page.goto(new URL("/", src).href);
  const dataUrl = await page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return { w: img.naturalWidth, h: img.naturalHeight, data: canvas.toDataURL("image/jpeg", 0.9) };
  }, src);
  fs.writeFileSync(out, Buffer.from(dataUrl.data.split(",")[1], "base64"));
  console.log("source", dataUrl.w, "x", dataUrl.h, "->", out, fs.statSync(out).size, "bytes");
} finally { chrome.kill(); }

// 把外部链接图标（site/assets/brand-icons/*.svg 与两个 lucide 图标）内联成 site/app/link-icons.js。
// 原因：用 CSS mask-image 引用 SVG 文件时，浏览器在 file:// 下会按跨源拦截，图标不显示；
// 内联 <svg> 在 file://、本地服务器、线上都能显示，并且仍然用 currentColor 跟随文字颜色。
// 修改图标文件后运行：node scripts/build_link_icons.mjs
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sources = {
  steam: "site/assets/brand-icons/steam.svg",
  discord: "site/assets/brand-icons/discord.svg",
  youtube: "site/assets/brand-icons/youtube.svg",
  reddit: "site/assets/brand-icons/reddit.svg",
  bilibili: "site/assets/brand-icons/bilibili.svg",
  baidu: "site/assets/brand-icons/baidu.svg",
  tencentqq: "site/assets/brand-icons/tencentqq.svg",
  victoria3Wiki: "site/assets/brand-icons/victoria3-wiki.svg",
  paradoxForum: "site/assets/brand-icons/paradox-forum.svg",
  paradoxMods: "site/assets/brand-icons/paradox-mods.svg",
  messagesSquare: "site/assets/lucide/icons/messages-square.svg",
  puzzle: "site/assets/lucide/icons/puzzle.svg",
};

function inline(name, file) {
  let svg = fs.readFileSync(path.join(root, file), "utf8").replace(/^\uFEFF/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<title>[\s\S]*?<\/title>/g, "").trim();
  svg = svg.replace(/\s+/g, " ").replace(/> </g, "><");
  const open = svg.match(/^<svg\b[^>]*>/)?.[0];
  if (!open) throw new Error(`${file} is not an <svg>`);
  const viewBox = open.match(/viewBox="([^"]+)"/)?.[1];
  if (!viewBox) throw new Error(`${file} has no viewBox`);
  const inner = svg.slice(open.length).replace(/<\/svg>\s*$/, "");
  const hasFill = /\sfill="/.test(open);
  const attrs = [`viewBox="${viewBox}"`, 'aria-hidden="true"', 'focusable="false"'];
  if (hasFill) {
    for (const attr of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]) {
      const v = open.match(new RegExp(`\\s${attr}="([^"]+)"`))?.[1];
      if (v) attrs.push(`${attr}="${v}"`);
    }
  } else {
    attrs.push('fill="currentColor"');
  }
  if (/<script|on\w+=|href="http/i.test(inner)) throw new Error(`${file} contains unsafe content`);
  return `<svg xmlns="http://www.w3.org/2000/svg" ${attrs.join(" ")}>${inner}</svg>`;
}

const out = Object.entries(sources).map(([name, file]) => `  ${name}: ${JSON.stringify(inline(name, file))},`).join("\n");
const body = `// 生成文件：不要手改。来源与说明见 scripts/build_link_icons.mjs 与 site/assets/brand-icons/ATTRIBUTION.md。
// 内联 SVG 在 file://、本地服务器和线上都能显示；颜色由 currentColor 决定。
const linkIconSvg = {
${out}
};
`;
fs.writeFileSync(path.join(root, "site/app/link-icons.js"), body, "utf8");
console.log(JSON.stringify({ icons: Object.keys(sources).length, bytes: body.length }));

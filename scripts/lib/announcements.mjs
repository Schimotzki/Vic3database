const headingPattern = /^##\s+(\d{4}-\d{2}-\d{2})｜(.+?)\s*$/u;

export function parseAnnouncements(source) {
  const lines = String(source).replaceAll("\r\n", "\n").split("\n");
  if (lines[0]?.trim() !== "# 站内公告") {
    throw new Error("公告文件第一行必须是 # 站内公告");
  }

  const items = [];
  let current = null;
  const finishCurrent = () => {
    if (!current) return;
    const body = current.lines.join("\n").trim();
    if (!body) throw new Error(`公告第 ${current.line} 行缺少正文`);
    items.push({ date: current.date, title: current.title, body });
  };

  lines.forEach((line, index) => {
    if (!line.startsWith("## ")) {
      if (current) current.lines.push(line);
      return;
    }
    finishCurrent();
    const match = line.match(headingPattern);
    if (!match) throw new Error(`公告第 ${index + 1} 行必须使用 YYYY-MM-DD｜标题，且同时包含日期和标题`);
    current = { date: match[1], title: match[2].trim(), line: index + 1, lines: [] };
  });
  finishCurrent();

  if (!items.length) throw new Error("公告文件至少需要一条公告");
  return items.sort((left, right) => right.date.localeCompare(left.date));
}

export function serializeAnnouncements(items) {
  return `window.VICDATA_ANNOUNCEMENTS = ${JSON.stringify(items, null, 2)};\n`;
}

const englishHeadingPattern = /^##\s+(\d{4}-\d{2}-\d{2})\s*[｜|]\s*(.+?)\s*$/u;

// English translations live in announcements.en.md (same layout, first line "# Site Announcements").
export function parseEnglishAnnouncements(source) {
  const lines = String(source).replaceAll("\r\n", "\n").split("\n");
  if (lines[0]?.trim() !== "# Site Announcements") {
    throw new Error("The first line of announcements.en.md must be # Site Announcements");
  }
  const items = [];
  let current = null;
  const finishCurrent = () => {
    if (!current) return;
    const body = current.lines.join("\n").trim();
    if (!body) throw new Error(`English announcement at line ${current.line} has no body`);
    items.push({ date: current.date, title: current.title, body });
  };
  lines.forEach((line, index) => {
    if (!line.startsWith("## ")) {
      if (current) current.lines.push(line);
      return;
    }
    finishCurrent();
    const match = line.match(englishHeadingPattern);
    if (!match) throw new Error(`English announcement line ${index + 1} must look like "## YYYY-MM-DD｜Title"`);
    current = { date: match[1], title: match[2].trim(), line: index + 1, lines: [] };
  });
  finishCurrent();
  return items.sort((left, right) => right.date.localeCompare(left.date));
}

// Pairs each Chinese announcement with the English one of the same date (in file order for equal dates).
export function mergeEnglishAnnouncements(items, englishItems) {
  const queues = new Map();
  for (const item of englishItems) {
    if (!queues.has(item.date)) queues.set(item.date, []);
    queues.get(item.date).push(item);
  }
  const unmatched = englishItems.filter((item) => !items.some((zh) => zh.date === item.date));
  if (unmatched.length) throw new Error(`English announcement without a Chinese entry: ${unmatched.map((item) => item.date).join(", ")}`);
  return items.map((item) => {
    const english = queues.get(item.date)?.shift();
    return english ? { ...item, title_en: english.title, body_en: english.body } : item;
  });
}

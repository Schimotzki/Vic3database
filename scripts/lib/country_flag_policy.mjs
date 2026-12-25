import fs from "node:fs";

// Input collisions are errors; object assignment must never decide country identity.
export function assertUniqueTags(records, label) {
  const seen = new Set();
  for (const record of records) {
    if (!record.tag || seen.has(record.tag)) throw new Error(`${label}: missing or duplicate country tag ${record.tag}`);
    seen.add(record.tag);
  }
}


// Read each definition from its own file and exact balanced block. A shared COA
// can have several triggers: keep complete definitions, never splice their fields.
export function readFlagDefinitions(flagData) {
  return (flagData.flagDefinitions || []).map((definition) => {
    if (!definition.file || !Number.isInteger(definition.line) || definition.line < 1) {
      throw new Error(`Flag definition lacks source location: ${definition.key}`);
    }
    const source = fs.readFileSync(definition.file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).slice(definition.line - 1).join("\n");
    const block = objectBlock(source);
    if (!block) throw new Error(`Unterminated flag definition: ${definition.file}:${definition.line}`);
    const raw = block.replace(/"(?:\\.|[^"\\])*"|#[^\r\n]*/g, (part) => part.startsWith("#") ? "" : part);
    if (!/^\s*flag_definition\s*=\s*\{/.test(raw) || raw.match(/\bcoa\s*=\s*(\w+)/)?.[1] !== definition.key) {
      throw new Error(`Stale flag definition location: ${definition.file}:${definition.line} (${definition.key})`);
    }
    const literalPriority = raw.match(/\bpriority\s*=\s*(-?\d+(?:\.\d+)?)/)?.[1];
    if (literalPriority !== undefined && Number(literalPriority) !== definition.priority) {
      throw new Error(`Stale flag priority: ${definition.file}:${definition.line}`);
    }
    const trigger = /\btrigger\s*=\s*\{/.exec(raw);
    return {
      ...definition,
      subjectCanton: raw.match(/\bsubject_canton\s*=\s*(\w+)/)?.[1] || "",
      allowOverlordCanton: raw.match(/\ballow_overlord_canton\s*=\s*(\w+)/)?.[1] || "",
      triggerRaw: trigger ? objectBlock(raw.slice(trigger.index)) : "",
    };
  });
}

export function metadataForVariant(definitions, key) {
  const matches = definitions.filter((definition) => definition.key === key);
  // Stable source order breaks equal-priority ties; unconditional definitions
  // describe preview defaults without pretending to evaluate game triggers.
  const ranked = [...matches].sort((a, b) => Number(Boolean(a.triggerRaw)) - Number(Boolean(b.triggerRaw)) || b.priority - a.priority);
  const definition = ranked[0];
  return {
    priority: definition?.priority ?? 0,
    subjectCanton: definition?.subjectCanton || "",
    allowOverlordCanton: definition?.allowOverlordCanton || "",
    triggerRaw: definition?.triggerRaw || "",
    sourceLine: definition?.line || 0,
    sourceFile: definition?.file || "",
    definitions: matches,
  };
}

export function applyDefaultFlagPolicy(tag, variants) {
  if (!variants.length) throw new Error(`No flag variants: ${tag}`);
  const keys = new Set();
  const exports = new Set();
  for (const variant of variants) {
    if (keys.has(variant.key) || exports.has(variant.exportKey)) throw new Error(`Duplicate flag variant: ${tag}/${variant.key}`);
    keys.add(variant.key);
    exports.add(variant.exportKey);
  }
  // The same-tag base artwork is not proof of the country's 1836 regime.
  let selected = variants.find((variant) => variant.key === tag);
  let kind = "base-coa";
  if (!selected) {
    selected = variants.filter((variant) => !variant.triggerRaw && variant.definitions?.length)
      .sort((a, b) => b.priority - a.priority)[0];
    kind = "unconditional-definition";
  }
  if (!selected) throw new Error(`No base COA or unconditional default for ${tag}; explicit sourced default required`);
  return [selected, ...variants.filter((variant) => variant !== selected)].map((variant) => variant !== selected ? variant : {
    ...variant,
    coaKey: variant.coaKey || variant.key,
    defaultKind: kind,
    historicalStartFlag: false,
    isDefaultCandidate: true,
    triggerSummary: kind === "base-coa" ? "基础纹章（非1836政体判定）" : "无条件默认定义（非1836政体判定）",
  });
}

function objectBlock(source) {
  let depth = 0, opened = false, quoted = false, comment = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (comment) { if (char === "\n") comment = false; continue; }
    if (quoted && char === "\\") { index++; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (quoted) continue;
    if (char === "#") { comment = true; continue; }
    if (char === "{") { depth++; opened = true; }
    if (char === "}" && opened && --depth === 0) return source.slice(0, index + 1);
  }
  return "";
}

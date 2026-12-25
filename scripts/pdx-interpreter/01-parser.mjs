/*
 * Pdx Interpreter v3 — Module 01: Clausewitz Lexer & AST Parser
 *
 * Pure syntax layer (zero DOM / localization dependencies):
 *  - parseParadoxScript   raw text -> AST with 1-based line/endLine and `used` tracking
 *  - pdxUnwrapSection     unwrap outer named/anonymous wrapper blocks
 *  - pdxCollectUnused     collect unconsumed AST nodes for zero-swallow verification
 *  - pdxMarkAll           recursively mark an AST subtree as consumed
 *  - pdxFindChildPair     find and consume first matching pair child
 *  - pdxFindChildBlock    find and consume first matching block child
 *  - pdxAstSignature      canonical structural fingerprint ignoring line numbers and `used`
 */

function parseParadoxScript(source) {
  // keep leading blank lines so node.line matches the source text the caller sliced
  const text = String(source || "").replace(/^\uFEFF/, "");
  if (!text.trim()) return [];
  const tokens = [];
  const length = text.length;
  let index = 0;
  let line = 1;

  while (index < length) {
    const ch = text[index];
    if (ch === "\n") {
      line += 1;
      index += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      index += 1;
      continue;
    }
    if (ch === "#") {
      while (index < length && text[index] !== "\n" && text[index] !== "\r") index += 1;
      continue;
    }
    if (ch === "{" || ch === "}") {
      tokens.push({ type: ch, value: ch, line, start: index, end: index + 1 });
      index += 1;
      continue;
    }
    const two = text.slice(index, index + 2);
    if (["?=", ">=", "<=", "!=", "=="].includes(two)) {
      tokens.push({ type: "op", value: two, line, start: index, end: index + 2 });
      index += 2;
      continue;
    }
    if (ch === "=" || ch === ">" || ch === "<") {
      tokens.push({ type: "op", value: ch, line, start: index, end: index + 1 });
      index += 1;
      continue;
    }
    if (ch === '"') {
      let end = index + 1;
      let val = "";
      const startLine = line;
      while (end < length) {
        if (text[end] === "\\" && end + 1 < length) {
          val += text[end + 1];
          end += 2;
        } else if (text[end] === '"') {
          end += 1;
          break;
        } else {
          if (text[end] === "\n") line += 1;
          val += text[end];
          end += 1;
        }
      }
      tokens.push({ type: "scalar", value: val, quoted: true, line: startLine, start: index, end });
      index = end;
      continue;
    }
    let end = index;
    while (end < length && !/[\s{}#="<>!?]/.test(text[end])) end += 1;
    if (end === index) {
      index += 1;
      continue;
    }
    tokens.push({ type: "scalar", value: text.slice(index, end), quoted: false, line, start: index, end });
    index = end;
  }

  let cursor = 0;
  function lastLine() {
    return tokens[Math.min(cursor, tokens.length) - 1]?.line || 1;
  }
  function lastEndOffset(fallback = 0) {
    return tokens[Math.min(cursor, tokens.length) - 1]?.end ?? fallback;
  }
  function parseBlockItems(stopOnBrace) {
    const items = [];
    while (cursor < tokens.length) {
      const tok = tokens[cursor];
      if (tok.type === "}") {
        if (stopOnBrace) cursor += 1;
        break;
      }
      if (tok.type === "{") {
        cursor += 1;
        const children = parseBlockItems(true);
        items.push({
          kind: "block",
          key: "",
          op: "",
          children,
          line: tok.line,
          endLine: lastLine(),
          startOffset: tok.start,
          endOffset: lastEndOffset(tok.end),
          used: false,
        });
        continue;
      }
      const next = tokens[cursor + 1];
      if (tok.type === "scalar" && next && next.type === "op") {
        const key = tok.value;
        const op = next.value;
        cursor += 2;
        const rhs = tokens[cursor];
        if (!rhs) {
          items.push({
            kind: "pair",
            key,
            op,
            value: "",
            line: tok.line,
            endLine: tok.line,
            startOffset: tok.start,
            endOffset: next.end,
            used: false,
          });
          break;
        }
        if (rhs.type === "{") {
          cursor += 1;
          const children = parseBlockItems(true);
          items.push({
            kind: "block",
            key,
            op,
            children,
            line: tok.line,
            endLine: lastLine(),
            startOffset: tok.start,
            endOffset: lastEndOffset(rhs.end),
            used: false,
          });
        } else if (rhs.type === "scalar") {
          cursor += 1;
          items.push({
            kind: "pair",
            key,
            op,
            value: rhs.value,
            line: tok.line,
            endLine: rhs.line,
            startOffset: tok.start,
            endOffset: rhs.end,
            used: false,
          });
        } else {
          items.push({
            kind: "pair",
            key,
            op,
            value: "",
            line: tok.line,
            endLine: tok.line,
            startOffset: tok.start,
            endOffset: next.end,
            used: false,
          });
        }
      } else {
        cursor += 1;
        items.push({
          kind: "value",
          value: tok.value,
          line: tok.line,
          endLine: tok.line,
          startOffset: tok.start,
          endOffset: tok.end,
          used: false,
        });
      }
    }
    return items;
  }

  if (tokens.length && tokens[0].type === "{" && tokens[tokens.length - 1].type === "}") {
    cursor = 1;
    return parseBlockItems(true);
  }
  return parseBlockItems(false);
}

function pdxFindChildPair(children, key) {
  const list = children || [];
  let found = list.find((item) => item.kind === "pair" && item.key === key && !item.used);
  if (!found && key) {
    const lk = String(key).toLowerCase();
    found = list.find((item) => item.kind === "pair" && !item.used && String(item.key).toLowerCase() === lk);
  }
  if (found) found.used = true;
  return found;
}

function pdxFindChildBlock(children, key) {
  const list = children || [];
  let found = list.find((item) => item.kind === "block" && item.key === key && !item.used);
  if (!found && key) {
    const lk = String(key).toLowerCase();
    found = list.find((item) => item.kind === "block" && !item.used && String(item.key).toLowerCase() === lk);
  }
  if (found) found.used = true;
  return found;
}

function pdxMarkAll(node) {
  if (!node) return;
  node.used = true;
  (node.children || []).forEach(pdxMarkAll);
}

/** Canonical fingerprint of an AST node (ignoring line numbers and `used`) to detect symmetric OR / NOR branches. */
function pdxAstSignature(node) {
  if (!node) return "";
  if (node.kind === "pair") return `P:${node.key}${node.op}${node.value}`;
  if (node.kind === "value") return `V:${node.value}`;
  return `B:${node.key}${node.op}{${(node.children || []).map(pdxAstSignature).join(";")}}`;
}

function pdxUnwrapSection(ast, key) {
  let current = ast;
  while (current.length === 1 && current[0].kind === "block" && (current[0].key === key || current[0].key === "")) {
    current = current[0].children || [];
  }
  if (key && current.length > 1 && current.every((n) => n.kind === "block" && String(n.key || "").toLowerCase() === String(key).toLowerCase())) {
    const merged = [];
    for (const blk of current) {
      blk.used = true;
      if (blk.children?.length) merged.push(...blk.children);
    }
    return merged;
  }
  return current;
}

function pdxCollectUnused(nodes, out = []) {
  for (const node of nodes || []) {
    if (!node.used) out.push(node);
    pdxCollectUnused(node.children, out);
  }
  return out;
}

function pdxResetUsed(nodes) {
  for (const node of nodes || []) {
    node.used = false;
    if (node.children) pdxResetUsed(node.children);
  }
}

export {
  parseParadoxScript,
  pdxFindChildPair,
  pdxFindChildBlock,
  pdxMarkAll,
  pdxAstSignature,
  pdxUnwrapSection,
  pdxCollectUnused,
  pdxResetUsed,
};

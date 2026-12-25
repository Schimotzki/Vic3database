"""Clausewitz script parser, patch directive engine, and serializer."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from typing import Any


PATCH_DIRECTIVES = frozenset({
    "INJECT",
    "TRY_INJECT",
    "REPLACE",
    "REPLACE_OR_CREATE",
    "TRY_REPLACE",
    "CREATE",
})

REPEATED_BRANCH_KEYS = frozenset({"if", "else_if", "else"})
OPERATORS = ("?=", ">=", "<=", "!=", "=", ">", "<")


@dataclass
class Token:
    kind: str  # WORD | STRING | LBRACE | RBRACE | OP
    value: str
    quoted: bool = False


@dataclass
class ClausewitzAssignment:
    key: str
    op: str
    value: Any


@dataclass
class ClausewitzNode:
    assignments: list[ClausewitzAssignment] = field(default_factory=list)
    items: list[Any] = field(default_factory=list)

    def get_last(self, key: str, default: Any = None) -> Any:
        for item in reversed(self.assignments):
            if item.key == key:
                return item.value
        return default

    def get_all(self, key: str) -> list[Any]:
        return [item.value for item in self.assignments if item.key == key]

    def has_key(self, key: str) -> bool:
        return any(item.key == key for item in self.assignments)

    def clone(self) -> ClausewitzNode:
        return ClausewitzNode(
            assignments=[
                ClausewitzAssignment(
                    key=a.key,
                    op=a.op,
                    value=a.value.clone() if isinstance(a.value, ClausewitzNode) else a.value,
                )
                for a in self.assignments
            ],
            items=[
                item.clone() if isinstance(item, ClausewitzNode) else item
                for item in self.items
            ],
        )


def strip_comments(text: str) -> str:
    out_lines: list[str] = []
    for line in text.lstrip("\ufeff").splitlines():
        in_quote = False
        escaped = False
        cut = len(line)
        for idx, ch in enumerate(line):
            if escaped:
                escaped = False
                continue
            if ch == "\\" and in_quote:
                escaped = True
                continue
            if ch == '"':
                in_quote = not in_quote
                continue
            if ch == "#" and not in_quote:
                cut = idx
                break
        out_lines.append(line[:cut])
    return "\n".join(out_lines)


def tokenize_clausewitz(text: str) -> list[Token]:
    cleaned = text.lstrip("\ufeff")
    tokens: list[Token] = []
    n = len(cleaned)
    i = 0
    while i < n:
        ch = cleaned[i]
        if ch.isspace():
            i += 1
            continue
        if ch == "#":
            nl = cleaned.find("\n", i)
            i = n if nl == -1 else nl + 1
            continue
        if ch == "{":
            tokens.append(Token("LBRACE", "{"))
            i += 1
            continue
        if ch == "}":
            tokens.append(Token("RBRACE", "}"))
            i += 1
            continue
        if ch == '"':
            i += 1
            buf: list[str] = []
            while i < n:
                c = cleaned[i]
                if c == "\\" and i + 1 < n:
                    buf.append(cleaned[i + 1])
                    i += 2
                    continue
                if c == '"':
                    i += 1
                    break
                buf.append(c)
                i += 1
            tokens.append(Token("STRING", "".join(buf), quoted=True))
            continue

        matched_op = None
        for op in OPERATORS:
            if cleaned.startswith(op, i):
                matched_op = op
                break
        if matched_op is not None:
            tokens.append(Token("OP", matched_op))
            i += len(matched_op)
            continue

        start = i
        while i < n:
            c = cleaned[i]
            if c.isspace() or c in "{}\"#=<>!":
                break
            if c == "?" and i + 1 < n and cleaned[i + 1] == "=":
                break
            i += 1
        word = cleaned[start:i]
        if word:
            tokens.append(Token("WORD", word, quoted=False))
        else:
            i += 1
    return tokens


def parse_clausewitz(text: str) -> ClausewitzNode:
    tokens = tokenize_clausewitz(text)
    pos = 0
    n = len(tokens)

    def parse_block(stop_on_rbrace: bool) -> ClausewitzNode:
        nonlocal pos
        node = ClausewitzNode()
        while pos < n:
            tok = tokens[pos]
            if tok.kind == "RBRACE":
                if stop_on_rbrace:
                    pos += 1
                break
            if tok.kind == "LBRACE":
                pos += 1
                node.items.append(parse_block(stop_on_rbrace=True))
                continue
            if (
                tok.kind in ("WORD", "STRING")
                and pos + 1 < n
                and tokens[pos + 1].kind == "OP"
            ):
                key = tok.value
                op = tokens[pos + 1].value
                pos += 2
                if pos >= n:
                    break
                val_tok = tokens[pos]
                if val_tok.kind == "LBRACE":
                    pos += 1
                    val: Any = parse_block(stop_on_rbrace=True)
                elif val_tok.kind in ("WORD", "STRING"):
                    pos += 1
                    val = val_tok.value
                else:
                    val = ""
                node.assignments.append(ClausewitzAssignment(key=key, op=op, value=val))
                continue

            if tok.kind in ("WORD", "STRING"):
                node.items.append(tok.value)
                pos += 1
                continue

            pos += 1
        return node

    return parse_block(stop_on_rbrace=False)


def parse_definition_directive(raw_key: str) -> tuple[str, str]:
    key = str(raw_key or "")
    m = re.match(r"^([A-Z_]+):(.*)$", key)
    if m and m.group(1) in PATCH_DIRECTIVES:
        return (m.group(1), m.group(2))
    return ("DEFINE", key)


def merge_clausewitz_nodes(base: ClausewitzNode, patch: ClausewitzNode) -> ClausewitzNode:
    result = base.clone()
    existing_items = list(result.items)
    for item in patch.items:
        if item not in existing_items:
            existing_items.append(item.clone() if isinstance(item, ClausewitzNode) else item)
    result.items = existing_items

    for next_assign in patch.assignments:
        cloned_val = (
            next_assign.value.clone()
            if isinstance(next_assign.value, ClausewitzNode)
            else next_assign.value
        )
        if next_assign.key in REPEATED_BRANCH_KEYS:
            result.assignments.append(
                ClausewitzAssignment(key=next_assign.key, op=next_assign.op, value=cloned_val)
            )
            continue

        found_idx = None
        for idx in range(len(result.assignments) - 1, -1, -1):
            if result.assignments[idx].key == next_assign.key:
                found_idx = idx
                break

        if found_idx is None:
            result.assignments.append(
                ClausewitzAssignment(key=next_assign.key, op=next_assign.op, value=cloned_val)
            )
            continue

        cur_assign = result.assignments[found_idx]
        if isinstance(cur_assign.value, ClausewitzNode) and isinstance(cloned_val, ClausewitzNode):
            cur_assign.value = merge_clausewitz_nodes(cur_assign.value, cloned_val)
        else:
            result.assignments[found_idx] = ClausewitzAssignment(
                key=next_assign.key,
                op=next_assign.op,
                value=cloned_val,
            )
    return result


@dataclass
class DefinitionRecord:
    key: str
    node: ClausewitzNode
    source_file: str
    source_files: list[str]
    source_branch: str


def apply_definition_assignment(
    definitions: dict[str, DefinitionRecord],
    assignment: ClausewitzAssignment,
    source_file: str,
    source_branch: str,
) -> None:
    if not isinstance(assignment.value, ClausewitzNode):
        return
    directive, key = parse_definition_directive(assignment.key)
    existing = definitions.get(key)

    if directive == "TRY_INJECT" and existing is None:
        return
    if directive == "TRY_REPLACE" and existing is None:
        return
    if directive == "INJECT":
        if existing is None:
            return
        existing.node = merge_clausewitz_nodes(existing.node, assignment.value)
        existing.source_file = source_file
        if source_file not in existing.source_files:
            existing.source_files.append(source_file)
        existing.source_branch = source_branch
        return
    if directive == "TRY_INJECT" and existing is not None:
        existing.node = merge_clausewitz_nodes(existing.node, assignment.value)
        existing.source_file = source_file
        if source_file not in existing.source_files:
            existing.source_files.append(source_file)
        existing.source_branch = source_branch
        return
    if directive == "CREATE" and existing is not None:
        return

    source_files = list(existing.source_files) if existing is not None else []
    if source_file not in source_files:
        source_files.append(source_file)
    definitions[key] = DefinitionRecord(
        key=key,
        node=assignment.value.clone(),
        source_file=source_file,
        source_files=source_files,
        source_branch=source_branch,
    )


def extract_top_level_dna_blocks(text: str) -> list[tuple[str, str, str]]:
    """Extract top-level DNA blocks as (directive, key, token-normalized body)."""
    cleaned = strip_comments(text)
    results: list[tuple[str, str, str]] = []
    n = len(cleaned)
    i = 0
    while i < n:
        while i < n and cleaned[i].isspace():
            i += 1
        if i >= n:
            break
        m = re.match(r"([A-Za-z0-9_.:-]+)\s*=\s*\{", cleaned[i:])
        if not m:
            nl = cleaned.find("\n", i)
            i = n if nl == -1 else nl + 1
            continue
        raw_key = m.group(1)
        brace_start = i + m.end() - 1
        depth = 0
        j = brace_start
        in_quote = False
        escaped = False
        while j < n:
            c = cleaned[j]
            if escaped:
                escaped = False
            elif c == "\\" and in_quote:
                escaped = True
            elif c == '"':
                in_quote = not in_quote
            elif not in_quote:
                if c == "{":
                    depth += 1
                elif c == "}":
                    depth -= 1
                    if depth == 0:
                        j += 1
                        break
            j += 1
        body = cleaned[brace_start:j]
        toks = tokenize_clausewitz(body)
        normalized = " ".join(
            f'"{t.value}"' if t.quoted else t.value
            for t in toks
        )
        directive, key = parse_definition_directive(raw_key)
        results.append((directive, key, normalized))
        i = j
    return results


def compute_dna_hash(normalized_block: str) -> str:
    digest = hashlib.sha256(normalized_block.encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def _format_scalar(val: str) -> str:
    if val == "" or any(ch.isspace() for ch in val) or any(ch in val for ch in '{}#"'):
        escaped = val.replace("\\", "\\\\").replace('"', '\\"')
        return f'"{escaped}"'
    return val


def serialize_clausewitz_node(node: ClausewitzNode, indent: int = 1) -> list[str]:
    lines: list[str] = []
    pad = "\t" * indent
    for item in node.items:
        if isinstance(item, ClausewitzNode):
            lines.append(f"{pad}{{")
            lines.extend(serialize_clausewitz_node(item, indent + 1))
            lines.append(f"{pad}}}")
        else:
            lines.append(f"{pad}{_format_scalar(str(item))}")
    for assign in node.assignments:
        if isinstance(assign.value, ClausewitzNode):
            if not assign.value.assignments and len(assign.value.items) <= 6 and all(
                not isinstance(it, ClausewitzNode) for it in assign.value.items
            ):
                joined = " ".join(_format_scalar(str(it)) for it in assign.value.items)
                lines.append(f"{pad}{assign.key} {assign.op} {{ {joined} }}")
            else:
                lines.append(f"{pad}{assign.key} {assign.op} {{")
                lines.extend(serialize_clausewitz_node(assign.value, indent + 1))
                lines.append(f"{pad}}}")
        else:
            lines.append(f"{pad}{assign.key} {assign.op} {_format_scalar(str(assign.value))}")
    return lines

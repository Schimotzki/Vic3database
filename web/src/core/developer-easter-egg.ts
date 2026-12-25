export const DEVELOPER_ROUTE = "/developer";

const DEVELOPER_TRIGGER_TOKENS = new Set<string>([
  "霜月",
  "霜月雪见",
  "霜月雪見",
  "霜月ユキミ",
  "霜月ゆきみ",
  "yukimi",
  "shimotsuki",
  "schimotzki",
  "yukimischimotzki",
  "schimotzkiyukimi",
  "shimotsukiyukimi",
  "yukimishimotsuki",
]);

/**
 * Normalizes a search query (NFKC, lowercase, strip whitespace and common separators)
 * for exact developer easter-egg matching without colliding with normal game entities.
 */
export function normalizeDeveloperQuery(raw: string): string {
  return String(raw || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·•・\-_.,/\\'"`~!?()（）【】[\]]+/g, "");
}

export function isDeveloperEasterEggQuery(raw: string): boolean {
  const normalized = normalizeDeveloperQuery(raw);
  if (!normalized) return false;
  return DEVELOPER_TRIGGER_TOKENS.has(normalized);
}

export function isDeveloperRoutePath(routePath: string): boolean {
  return (
    routePath === "/developer" ||
    routePath.startsWith("/developer/") ||
    routePath === "/yukimi" ||
    routePath.startsWith("/yukimi/")
  );
}

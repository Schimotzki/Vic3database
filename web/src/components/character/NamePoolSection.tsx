import { isChineseLocale } from "@/core/locales-config";
import { useMemo, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import {
  NAME_POOL_FIELDS,
  generateNameFromPool,
  getNamePoolCultureLabel,
  getNamePoolEntryCount,
  getNamePoolMap,
  resolveNamePoolEntry,
  searchNamePoolsWithReverseLookup,
  type GeneratedNameResult,
} from "@/core/domain/character-engine";
import { formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import type { NamePoolDictionary, NamePoolRecord } from "@/core/types";

interface NamePoolSectionProps {
  namePools: ReadonlyArray<NamePoolRecord>;
  dictionary: NamePoolDictionary | null;
  selectedKey: string;
  loading: boolean;
  onSelectPool: (key: string) => void;
  onBack: () => void;
}

export function NamePoolSection({
  namePools,
  dictionary,
  selectedKey,
  loading,
  onSelectPool,
  onBack,
}: NamePoolSectionProps) {
  const { locale, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const [search, setSearch] = useState("");
  const [detailSearch, setDetailSearch] = useState("");
  const [activeField, setActiveField] = useState<string>("all");
  const [genGender, setGenGender] = useState<"random" | "male" | "female">("random");
  const [genRank, setGenRank] = useState<"random" | "common" | "noble" | "regal">("random");
  const [generated, setGenerated] = useState<GeneratedNameResult[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const selectedPool = useMemo(
    () => (selectedKey ? namePools.find((p) => p.key === selectedKey) || null : null),
    [namePools, selectedKey],
  );

  const searchHits = useMemo(
    () => searchNamePoolsWithReverseLookup(namePools, dictionary, search, locale),
    [namePools, dictionary, search, locale],
  );

  const exportPool = (pool: NamePoolRecord, format: "json" | "csv") => {
    const poolMap = getNamePoolMap(pool);
    let content = "";
    let mime = "application/json;charset=utf-8";
    if (format === "json") {
      const payload = {
        key: pool.key,
        name_zh: pool.name_zh || "",
        name_en: pool.name_en || "",
        name_format: pool.name_format || "",
        pools: Object.fromEntries(
          NAME_POOL_FIELDS.map((f) => [
            f.key,
            (poolMap[f.key] || []).map((k) => resolveNamePoolEntry(k, dictionary, pool.key)),
          ]).filter(([, list]) => list.length > 0),
        ),
      };
      content = JSON.stringify(payload, null, 2);
    } else {
      mime = "text/csv;charset=utf-8";
      const esc = (s: string) => `"${String(s || "").replace(/"/g, '""')}"`;
      const rows = [["category", "key", "zh", "en", "native"].join(",")];
      for (const f of NAME_POOL_FIELDS) {
        for (const k of poolMap[f.key] || []) {
          const e = resolveNamePoolEntry(k, dictionary, pool.key);
          rows.push([f.key, e.key, e.zh, e.en, e.native].map(esc).join(","));
        }
      }
      content = `\uFEFF${rows.join("\r\n")}`;
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `name-pool-${pool.key}.${format}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const runGenerate = (pool: NamePoolRecord, count = 5) => {
    const batch: GeneratedNameResult[] = [];
    for (let i = 0; i < count; i += 1) {
      const item = generateNameFromPool(pool, dictionary, locale, { gender: genGender, rank: genRank });
      if (item) batch.push(item);
    }
    setGenerated(batch);
    setCopiedIdx(null);
  };

  if (loading && namePools.length === 0) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.cf1c0144", "Loading culture name pools…")}
        </p>
      </div>
    );
  }

  if (selectedPool) {
    const cultureLabel = getNamePoolCultureLabel(selectedPool, locale);
    const poolMap = getNamePoolMap(selectedPool);
    const entryCount = getNamePoolEntryCount(selectedPool);
    const fieldsWithEntries = NAME_POOL_FIELDS.map((f) => ({
      ...f,
      rawKeys: poolMap[f.key] || [],
    })).filter((f) => f.rawKeys.length > 0);
    const needle = detailSearch.trim().toLocaleLowerCase();

    return (
      <article className="v2-char-detail">
        <div className="v2-char-detail-nav">
          <button type="button" className="v2-btn is-sm" onClick={onBack}>
            <LucideIcon name="arrow-left" size={14} />
            <span>{tLocale(locale, "board.namePool.backToList", "Back to Name Pools")}</span>
          </button>
          <span className="v2-char-crumb">
            {t("board.character.tab.namePools", "Name Pools")} / {cultureLabel}
          </span>
        </div>

        <header className="v2-char-hero">
          <div className="v2-char-hero-body">
            <div className="v2-char-hero-title-row">
              {selectedPool.color_hex || selectedPool.color?.hex ? (
                <span
                  className="v2-np-color-dot"
                  style={{ backgroundColor: selectedPool.color_hex || selectedPool.color?.hex }}
                />
              ) : null}
              <h1>{cultureLabel}</h1>
            </div>
            <div className="v2-char-hero-meta">
              <span className="v2-char-meta-chip">
                <code className="v2-mono">{selectedPool.key}</code>
              </span>
              <span className="v2-char-meta-chip v2-num">
                {tLocale(locale, "v2.ui.20f81ccc", "{v0} entries", { v0: formatNumber(entryCount, locale, 0) })}
              </span>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => exportPool(selectedPool, "csv")}
              >
                <LucideIcon name="download" size={13} />
                <span>CSV</span>
              </button>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => exportPool(selectedPool, "json")}
              >
                <LucideIcon name="download" size={13} />
                <span>JSON</span>
              </button>
            </div>
          </div>
        </header>

        {/* Random Name Generator */}
        <section className="v2-char-section">
          <h2>{tLocale(locale, "v2.ui.af6d9229", "Random Character Name Generator")}</h2>
          <div className="v2-np-gen-bar">
            <select
              className="v2-char-select"
              value={genGender}
              aria-label={tLocale(locale, "board.character.filter.gender", "Gender")}
              onChange={(e) => setGenGender(e.target.value as "random" | "male" | "female")}
            >
              <option value="random">{tLocale(locale, "v2.ui.a04f9213", "Any Gender")}</option>
              <option value="male">{tLocale(locale, "enum.gender.male", "Male")}</option>
              <option value="female">{tLocale(locale, "enum.gender.female", "Female")}</option>
            </select>
            <select
              className="v2-char-select"
              value={genRank}
              aria-label={tLocale(locale, "v2.ui.fd738a18", "Social Tier")}
              onChange={(e) => setGenRank(e.target.value as "random" | "common" | "noble" | "regal")}
            >
              <option value="random">{tLocale(locale, "v2.ui.58371643", "Any Tier")}</option>
              <option value="common">{tLocale(locale, "board.namePool.gen.rankCommon", "Common")}</option>
              <option value="noble">{tLocale(locale, "board.namePool.gen.rankNoble", "Noble")}</option>
              <option value="regal">{tLocale(locale, "board.namePool.gen.rankRegal", "Regal")}</option>
            </select>
            <button
              type="button"
              className="v2-btn v2-char-reset-btn"
              onClick={() => runGenerate(selectedPool, 5)}
            >
              <LucideIcon name="sparkles" size={14} />
              <span>{tLocale(locale, "v2.ui.755f3b2d", "Generate 5 Names")}</span>
            </button>
          </div>
          {generated.length > 0 ? (
            <div className="v2-np-entry-grid">
              {generated.map((item, idx) => (
                <div key={`${item.firstKey}:${item.lastKey}:${idx}`} className="v2-np-entry-card">
                  <strong>{pickBilingualText(locale, item.zh, item.en)}</strong>
                  {item.native && item.native !== (pickBilingualText(locale, item.zh, item.en)) ? (
                    <span className="v2-muted" style={{ fontSize: "12px" }}>{item.native}</span>
                  ) : null}
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    style={{ marginTop: 4, alignSelf: "flex-start" }}
                    onClick={() => {
                      navigator.clipboard?.writeText(item.scriptSnippet).then(() => {
                        setCopiedIdx(idx);
                        window.setTimeout(() => setCopiedIdx(null), 1400);
                      }).catch(() => undefined);
                    }}
                  >
                    <LucideIcon name={copiedIdx === idx ? "check" : "copy"} size={12} />
                    <span>{copiedIdx === idx ? (tLocale(locale, "ui.copied", "Copied")) : tLocale(locale, "board.namePool.gen.copyScript", "Copy Script")}</span>
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* Entries Browser */}
        <section className="v2-char-section">
          <div className="v2-char-toolbar-filters">
            <label className="v2-char-search-box">
              <LucideIcon name="search" size={15} />
              <input
                type="search"
                value={detailSearch}
                placeholder={tLocale(locale, "v2.ui.84d38123", "Filter names in this culture…")}
                onChange={(e) => setDetailSearch(e.target.value)}
              />
            </label>
            <select
              className="v2-char-select"
              value={activeField}
              onChange={(e) => setActiveField(e.target.value)}
            >
              <option value="all">{tLocale(locale, "v2.ui.a20d819e", "All Categories")}</option>
              {fieldsWithEntries.map((f) => (
                <option key={f.key} value={f.key}>
                  {t(f.labelKey, pickBilingualText(locale, f.zh, f.en))} ({f.rawKeys.length})
                </option>
              ))}
            </select>
          </div>

          {fieldsWithEntries
            .filter((f) => activeField === "all" || f.key === activeField)
            .map((f) => {
              const entries = f.rawKeys
                .map((k) => resolveNamePoolEntry(k, dictionary, selectedPool.key))
                .filter((e) => {
                  if (!needle) return true;
                  return `${e.key} ${e.zh} ${e.en} ${e.native}`.toLocaleLowerCase().includes(needle);
                });
              if (entries.length === 0) return null;
              return (
                <div key={f.key} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <h3 style={{ margin: "6px 0 0", fontSize: "15px" }}>
                    {t(f.labelKey, pickBilingualText(locale, f.zh, f.en))}{" "}
                    <span className="v2-muted v2-num">({formatNumber(entries.length, locale, 0)})</span>
                  </h3>
                  <div className="v2-np-entry-grid">
                    {entries.slice(0, 240).map((entry, idx) => (
                      <div key={`${entry.key}:${idx}`} className="v2-np-entry-card">
                        <strong>{pickBilingualText(locale, entry.zh, entry.en)}</strong>
                        {!isEn && entry.en && entry.en !== entry.zh ? (
                          <span className="v2-muted" style={{ fontSize: "12px" }}>{entry.en}</span>
                        ) : null}
                        {entry.native && entry.native !== entry.en && entry.native !== entry.zh ? (
                          <span className="v2-muted" style={{ fontSize: "12px" }}>{entry.native}</span>
                        ) : null}
                        <code className="v2-mono v2-muted" style={{ fontSize: "12px" }}>{entry.key}</code>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
        </section>
      </article>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="v2-card" style={{ padding: "10px 14px" }}>
        <div className="v2-char-toolbar-filters">
          <label className="v2-char-search-box">
            <LucideIcon name="search" size={15} />
            <input
              type="search"
              value={search}
              placeholder={
                tLocale(locale, "v2.ui.d139f401", "Search culture or reverse-lookup any name (e.g. Victoria, Li)…")
              }
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <span className="v2-muted v2-num" style={{ fontSize: "var(--text-sm)" }}>
            {tLocale(locale, "v2.ui.88dde48f", "{v0} culture name pools", { v0: formatNumber(searchHits.length, locale, 0) })}
          </span>
        </div>
      </div>

      <div className="v2-np-grid">
        {searchHits.map(({ pool, matchedNames }) => {
          const label = getNamePoolCultureLabel(pool, locale);
          const color = pool.color_hex || pool.color?.hex;
          const target = `/character/name-pools/${encodeURIComponent(pool.key)}`;
          return (
            <a
              key={pool.key}
              href={buildHref(target)}
              className="v2-np-card"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onSelectPool(pool.key);
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {color ? <span className="v2-np-color-dot" style={{ backgroundColor: color }} /> : null}
                <strong>{label}</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "12.5px" }}>
                <code className="v2-mono v2-muted">{pool.key}</code>
                <span className="v2-muted v2-num">
                  {formatNumber(getNamePoolEntryCount(pool), locale, 0)} {tLocale(locale, "v2.ui.ae020bad", "entries")}
                </span>
              </div>
              {matchedNames.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
                  {matchedNames.slice(0, 4).map((m) => (
                    <span key={m.key} className="v2-tag" style={{ fontSize: "12px" }}>
                      {pickBilingualText(locale, m.zh, m.en)}
                    </span>
                  ))}
                </div>
              ) : null}
            </a>
          );
        })}
      </div>
    </div>
  );
}

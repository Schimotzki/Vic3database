import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import {
  CHARACTER_DEFAULT_PORTRAIT_URL,
  CHARACTER_TRAIT_MODIFIER_SCOPES,
  CHARACTER_TRAIT_TIER_ROMAN,
  formatTraitModifierValue,
  getCharacterDisplayName,
  getCharacterModChange,
  getCharacterTraitDesc,
  getCharacterTraitName,
  getCharacterTraitTypeLabel,
  getTraitModifierLabel,
  getTraitModifierPolarityClass,
  resolveCharacterPortrait,
  resolveCharacterTraitIconUrl,
} from "@/core/domain/character-engine";
import { formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import type {
  CharacterPortraitEntry,
  CharacterRecord,
  CharacterTraitRecord,
} from "@/core/types";

interface CharacterTraitDetailViewProps {
  trait: CharacterTraitRecord;
  filteredTraits: ReadonlyArray<CharacterTraitRecord>;
  byTrait: ReadonlyMap<string, CharacterTraitRecord>;
  chainMap: ReadonlyMap<string, CharacterTraitRecord[]>;
  characters: ReadonlyArray<CharacterRecord>;
  portraitsMap: Readonly<Record<string, CharacterPortraitEntry | string>>;
  onSelectTrait: (key: string) => void;
  onFilterCharactersByTrait: (traitKey: string) => void;
  onBack: () => void;
}

export function CharacterTraitDetailView({
  trait,
  filteredTraits,
  byTrait,
  chainMap,
  characters,
  portraitsMap,
  onSelectTrait,
  onFilterCharactersByTrait,
  onBack,
}: CharacterTraitDetailViewProps) {
  const { locale, route, i18n, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);

  const name = getCharacterTraitName(trait, byTrait, i18n);
  const desc = getCharacterTraitDesc(trait, i18n);
  const iconUrl = resolveCharacterTraitIconUrl(trait, route.siteId);
  const modChange = getCharacterModChange(trait, route.siteId);
  const chain = chainMap.get(trait.key);
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = sidebarRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView({ block: "nearest" });
  }, [trait.key]);

  // Desktop ArrowUp / ArrowDown quick navigation across compact trait list
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (window.innerWidth <= 1024 || filteredTraits.length === 0) return;
      const curIdx = filteredTraits.findIndex((tr) => tr.key === trait.key);
      if (curIdx < 0) return;
      const nextIdx =
        event.key === "ArrowDown"
          ? Math.min(filteredTraits.length - 1, curIdx + 1)
          : Math.max(0, curIdx - 1);
      const nextKey = filteredTraits[nextIdx]?.key;
      if (nextKey && nextKey !== trait.key) {
        event.preventDefault();
        onSelectTrait(nextKey);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filteredTraits, trait.key, onSelectTrait]);

  const modifierScopes = useMemo(() => {
    return CHARACTER_TRAIT_MODIFIER_SCOPES.map((sc) => ({
      ...sc,
      entries: trait.modifiers?.[sc.key] || [],
    })).filter((sc) => sc.entries.length > 0);
  }, [trait.modifiers]);

  const holders = useMemo(() => {
    return characters
      .filter((ch) => (ch.traits || []).includes(trait.key))
      .sort((left, right) => {
        const lp = resolveCharacterPortrait(left, portraitsMap, route.siteId) ? 1 : 0;
        const rp = resolveCharacterPortrait(right, portraitsMap, route.siteId) ? 1 : 0;
        if (lp !== rp) return rp - lp;
        return (
          localizedCompare(
            getCharacterDisplayName(left, i18n),
            getCharacterDisplayName(right, i18n),
            locale,
          ) || left.key.localeCompare(right.key)
        );
      });
  }, [characters, trait.key, portraitsMap, route.siteId, i18n, locale]);

  const weightRawTrimmed = String(trait.weight_raw || "").trim();
  const simpleWeightMatch =
    weightRawTrimmed.match(/^\{\s*value\s*=\s*(-?[\d.]+)\s*\}$/) ||
    weightRawTrimmed.match(/^(-?[\d.]+)$/);
  const simpleWeightScalar = simpleWeightMatch ? simpleWeightMatch[1] : "";
  const weightIsComplexBlock = Boolean(
    weightRawTrimmed && weightRawTrimmed.startsWith("{") && !simpleWeightScalar,
  );
  const possibleSections = useMemo<ScriptSectionInput[]>(() => {
    const out: ScriptSectionInput[] = [];
    if (trait.possible_raw?.trim()) {
      out.push({
        key: "possible",
        title: t("board.characterTrait.possible", "Acquisition Conditions"),
        raw: trait.possible_raw,
        scope: "character",
        mode: "trigger",
      });
    }
    return out;
  }, [trait.possible_raw, isEn, t]);

  const weightSections = useMemo<ScriptSectionInput[]>(() => {
    if (!weightIsComplexBlock || !weightRawTrimmed) return [];
    return [
      {
        key: "weight",
        title: t("board.characterTrait.weight", "Generation Weight"),
        raw: `join_weight = ${weightRawTrimmed}`,
        scope: "character",
        mode: "weight",
      },
    ];
  }, [weightIsComplexBlock, weightRawTrimmed, isEn, t]);

  return (
    <div className="v2-trait-split-layout">
      {/* Left Compact Sidebar (Desktop) */}
      <aside ref={sidebarRef} className="v2-trait-sidebar" aria-label={t("board.character.tab.traits", "Traits")}>
        {filteredTraits.map((item) => {
          const itemName = getCharacterTraitName(item, byTrait, i18n);
          const itemIcon = resolveCharacterTraitIconUrl(item, route.siteId);
          const active = item.key === trait.key;
          const target = `/character/traits/${encodeURIComponent(item.key)}`;
          return (
            <a
              key={item.key}
              href={buildHref(target)}
              className={`v2-trait-list-row ${active ? "is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onSelectTrait(item.key);
              }}
            >
              {itemIcon ? <img src={itemIcon} alt="" loading="lazy" /> : null}
              <span style={{ flex: "1 1 auto", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {itemName}
              </span>
              {item.character_count ? (
                <small className="v2-muted v2-num">{formatNumber(item.character_count, locale, 0)}</small>
              ) : null}
            </a>
          );
        })}
      </aside>

      {/* Right Detail Column */}
      <article className="v2-char-detail">
        <div className="v2-char-detail-nav">
          <button type="button" className="v2-btn is-sm" onClick={onBack}>
            <LucideIcon name="arrow-left" size={14} />
            <span>{t("board.characterTrait.backToWall", "Back to Traits Wall")}</span>
          </button>
          <span className="v2-char-crumb">
            {t("nav.character", "Characters")} /{" "}
            {t("board.character.tab.traits", "Traits")} / {name}
          </span>
        </div>

        {/* Layer 1: Hero */}
        <header className="v2-char-hero">
          {iconUrl ? (
            <div className="v2-char-hero-fallback-avatar">
              <img src={iconUrl} alt={name} />
            </div>
          ) : null}
          <div className="v2-char-hero-body">
            <div className="v2-char-hero-title-row">
              <h1>{name}</h1>
              {modChange ? (
                <span
                  className={`v2-char-meta-chip ${
                    modChange.kind === "added" ? "is-mod-added" : "is-mod-adjusted"
                  }`}
                >
                  {modChange.source}{" "}
                  {modChange.kind === "added"
                    ? tLocale(locale, "v2.ui.7bbf0212", "New")
                    : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                </span>
              ) : null}
            </div>
            <div className="v2-char-hero-meta">
              <span className="v2-char-meta-chip">
                <code className="v2-mono">{trait.key}</code>
              </span>
              <span className="v2-char-meta-chip">{getCharacterTraitTypeLabel(trait.type, i18n)}</span>
              {trait.value != null ? (
                <span className="v2-char-meta-chip v2-num">
                  {tLocale(locale, "v2.ui.483ca36e", "Tier {v0}", { v0: trait.value })}
                </span>
              ) : null}
              <span className="v2-char-meta-chip v2-num">
                {tLocale(locale, "v2.ui.2057e372", "{v0} holders", { v0: formatNumber(holders.length, locale, 0) })}
              </span>
            </div>
            {desc ? (
              <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "var(--text-sm)", lineHeight: 1.55 }}>
                {desc}
              </p>
            ) : null}
          </div>
        </header>

        {/* Upgrade Tier Chain Switcher */}
        {chain && chain.length >= 2 ? (
          <nav className="v2-trait-tier-bar" aria-label={t("board.characterTrait.tierChain", "Upgrade Chain")}>
            <span className="v2-char-adv-label">
              {t("board.characterTrait.tierChain", "Upgrade Chain")}
            </span>
            {chain.map((member, idx) => {
              const memberName = getCharacterTraitName(member, byTrait, i18n);
              const memberIcon = resolveCharacterTraitIconUrl(member, route.siteId);
              const roman = CHARACTER_TRAIT_TIER_ROMAN[idx] || String(idx + 1);
              const active = member.key === trait.key;
              const target = `/character/traits/${encodeURIComponent(member.key)}`;
              return (
                <a
                  key={member.key}
                  href={buildHref(target)}
                  className={`v2-trait-tier-link ${active ? "is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onSelectTrait(member.key);
                  }}
                >
                  <span className="v2-muted v2-num">{roman}</span>
                  {memberIcon ? <img src={memberIcon} alt="" /> : null}
                  <span>{memberName}</span>
                </a>
              );
            })}
          </nav>
        ) : null}

        {/* Layer 2: Modifiers by Scope */}
        {modifierScopes.length > 0 ? (
          <section className="v2-char-section">
            <h2>{t("board.characterTrait.modifiers", "Modifiers")}</h2>
            <div className="v2-trait-mod-groups">
              {modifierScopes.map((sc) => (
                <div key={sc.key} className="v2-trait-mod-card">
                  <h3>
                    {sc.icons.map((src) => (
                      <img key={src} src={src} alt="" aria-hidden="true" />
                    ))}
                    <span>{t(sc.labelKey, pickBilingualText(locale, sc.zh, sc.en))}</span>
                  </h3>
                  <div>
                    {sc.entries.map((mod, idx) => (
                      <div key={`${mod.key}:${idx}`} className="v2-trait-mod-row">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span>{getTraitModifierLabel(mod, i18n)}</span>
                          <button
                            type="button"
                            className="v2-icon-btn"
                            style={{ width: 20, height: 20 }}
                            title={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                            aria-label={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                            onClick={() => navigate(`/modifiers/${encodeURIComponent(mod.key)}`)}
                          >
                            <LucideIcon name="search" size={11} />
                          </button>
                        </span>
                        <strong className={`v2-trait-mod-val ${getTraitModifierPolarityClass(mod)}`}>
                          {formatTraitModifierValue(mod, locale)}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Layer 2: Replace / Replaced By Relations */}
        {trait.replace_keys?.length || trait.replaced_by_keys?.length ? (
          <section className="v2-char-section">
            <h2>{t("board.characterTrait.relations", "Replacement & Mutual Exclusion")}</h2>
            <dl className="v2-field-dl">
              {trait.replace_keys?.length ? (
                <div className="v2-field-row">
                  <dt>{t("board.characterTrait.replaces", "Replaces / Mutually Exclusive")}</dt>
                  <dd>
                    <div className="v2-pill-flow">
                      {trait.replace_keys.map((k) => {
                        const targetTrait = byTrait.get(k);
                        const label = getCharacterTraitName(targetTrait || k, byTrait, i18n);
                        const icon = resolveCharacterTraitIconUrl(targetTrait, route.siteId);
                        const interactive = Boolean(targetTrait);
                        const target = `/character/traits/${encodeURIComponent(k)}`;
                        return (
                          <EntityPill
                            key={k}
                            colorGroup={9}
                            iconSrc={icon || undefined}
                            label={label}
                            interactive={interactive}
                            href={interactive ? buildHref(target) : undefined}
                            onClick={interactive ? () => onSelectTrait(k) : undefined}
                          />
                        );
                      })}
                    </div>
                  </dd>
                </div>
              ) : null}
              {trait.replaced_by_keys?.length ? (
                <div className="v2-field-row">
                  <dt>{t("board.characterTrait.replacedBy", "Replaced By Higher Tier")}</dt>
                  <dd>
                    <div className="v2-pill-flow">
                      {trait.replaced_by_keys.map((k) => {
                        const targetTrait = byTrait.get(k);
                        const label = getCharacterTraitName(targetTrait || k, byTrait, i18n);
                        const icon = resolveCharacterTraitIconUrl(targetTrait, route.siteId);
                        const interactive = Boolean(targetTrait);
                        const target = `/character/traits/${encodeURIComponent(k)}`;
                        return (
                          <EntityPill
                            key={k}
                            colorGroup={9}
                            iconSrc={icon || undefined}
                            label={label}
                            interactive={interactive}
                            href={interactive ? buildHref(target) : undefined}
                            onClick={interactive ? () => onSelectTrait(k) : undefined}
                          />
                        );
                      })}
                    </div>
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}

        {/* Layer 3: Acquisition Conditions & Weight */}
        {possibleSections.length > 0 || trait.weight_raw ? (
          <section className="v2-char-section">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h2>{t("board.characterTrait.rules", "Conditions & Generation Weight")}</h2>
              {simpleWeightScalar ? (
                <span className="v2-char-meta-chip v2-num">
                  <span className="v2-muted">{t("board.characterTrait.weight", "Base Weight")}:</span>
                  <strong>{simpleWeightScalar}</strong>
                </span>
              ) : null}
            </div>
            {possibleSections.length > 0 ? (
              <PdxScriptCard
                sections={possibleSections}
                scope="character"
                selfEntityKey={trait.key}
                extraClass="pdx-card-wide-label"
                inline
              />
            ) : null}
            {weightSections.length > 0 ? (
              <PdxScriptCard
                sections={weightSections}
                scope="character"
                selfEntityKey={trait.key}
                inline
              />
            ) : !simpleWeightScalar && trait.weight_raw ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "var(--text-sm)" }}>
                <span className="v2-muted">{t("board.characterTrait.weight", "Generation Weight")}:</span>
                <strong className="v2-num">{String(trait.weight_raw)}</strong>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Layer 2: Holders */}
        <section className="v2-char-section">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <h2>
              {t("board.characterTrait.holders", "Historical Characters with Trait")}{" "}
              <span className="v2-muted v2-num">({formatNumber(holders.length, locale, 0)})</span>
            </h2>
            {holders.length > 0 ? (
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => onFilterCharactersByTrait(trait.key)}
              >
                <LucideIcon name="filter" size={13} />
                <span>{t("board.characterTrait.filterCharacters", "Filter in Character List")}</span>
              </button>
            ) : null}
          </div>

          {holders.length > 0 ? (
            <div className="v2-trait-holders-grid">
              {holders.map((ch) => {
                const displayName = getCharacterDisplayName(ch, i18n);
                const portrait = resolveCharacterPortrait(ch, portraitsMap, route.siteId);
                const target = `/character/${encodeURIComponent(ch.key)}`;
                return (
                  <a
                    key={ch.key}
                    href={buildHref(target)}
                    className="v2-trait-holder-chip"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate(target);
                    }}
                  >
                    <img
                      src={portrait ? portrait.thumb : CHARACTER_DEFAULT_PORTRAIT_URL}
                      alt=""
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.dataset.fb !== "1") {
                          e.currentTarget.dataset.fb = "1";
                          e.currentTarget.src = CHARACTER_DEFAULT_PORTRAIT_URL;
                        }
                      }}
                    />
                    <span title={displayName}>{displayName}</span>
                  </a>
                );
              })}
            </div>
          ) : (
            <span className="v2-muted">{t("ui.none", "None")}</span>
          )}
        </section>

        {/* Source File */}
        {trait.source_file ? (
          <section className="v2-char-section">
            <div className="v2-char-source-row">
              <span className="v2-muted">{t("board.character.field.sources", "Source File")}</span>
              <code className="v2-mono">{trait.source_file}</code>
            </div>
          </section>
        ) : null}
      </article>
    </div>
  );
}

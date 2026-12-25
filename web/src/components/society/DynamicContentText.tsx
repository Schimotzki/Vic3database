import { tLocale } from "@/core/i18n";
import { Fragment, useMemo } from "react";
import { NestedTooltip } from "@/components/NestedTooltip";
import { useApp } from "@/core/app-context";
import { parseDynamicContentSegments } from "@/core/domain/society-engine";

interface DynamicContentTextProps {
  text?: string | null;
  className?: string;
}

/**
 * Renders cleaned Victoria 3 content text (journal descriptions, event title/desc/flavor/options,
 * decision text) with all `@...!`, `#bold`, `[Concept(...)]` macros stripped and runtime dynamic
 * expressions (`[ROOT.GetCountry...]`, `[SCOPE...]`) presented as hoverable semantic tokens.
 */
export function DynamicContentText({ text, className }: DynamicContentTextProps) {
  const { locale, i18n, t } = useApp();

  const segments = useMemo(
    () => parseDynamicContentSegments(String(text || ""), locale, i18n.dataMessages),
    [text, locale, i18n.dataMessages],
  );

  if (segments.length === 0) return null;

  const dynamicTypeLabel = t("board.content.dynamicTextType", "Dynamic text");
  const dynamicDesc = t(
    "board.content.dynamicTextDescription",
    "This text is resolved from the current game context. The database shows its meaning and original expression, not a specific entity.",
  );

  const nodes = segments.map((seg, idx) => {
    if (seg.kind === "text") {
      return <Fragment key={idx}>{seg.text}</Fragment>;
    }
    const displayToken = tLocale(locale, "v2.ui.40b1927c", "({v0})", { v0: seg.label });
    return (
      <NestedTooltip
        key={idx}
        title={`${dynamicTypeLabel} · ${seg.label}`}
        content={
          <div className="v2-soc-dynamic-tip">
            <p style={{ margin: 0 }}>{dynamicDesc}</p>
            {seg.variants && seg.variants.length > 0 ? (
              <div className="v2-soc-dynamic-variants">
                <div className="v2-soc-dynamic-variants-title">
                  {tLocale(locale, "v2.ui.1ed6cbce", "Possible in-game text:")}
                  {seg.optional ? (
                    <span className="v2-muted">
                      {tLocale(locale, "v2.ui.6375c42f", " (optional; may be empty)")}
                    </span>
                  ) : null}
                </div>
                <ul>
                  {seg.variants.map((v, vIdx) => (
                    <li key={vIdx}>{v}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <code className="v2-mono">{seg.expression}</code>
          </div>
        }
      >
        <span className="v2-soc-dynamic-token" tabIndex={0}>
          {displayToken}
        </span>
      </NestedTooltip>
    );
  });

  if (className) {
    return <span className={className}>{nodes}</span>;
  }
  return <>{nodes}</>;
}

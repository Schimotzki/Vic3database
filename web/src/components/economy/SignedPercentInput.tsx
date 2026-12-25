import { useEffect, useRef, useState } from "react";

export const EMPLOYEE_BONUS_PRESETS = [0, -5, -10, -15, -25, -35, -50] as const;

export function clampEmployeeBonusPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const clamped = Math.max(-95, Math.min(500, Math.round(val * 10) / 10));
  return clamped === 0 ? 0 : clamped;
}

const SIGNED_DECIMAL_DRAFT_RE = /^[+-]?\d*\.?\d*$/;

function parseDraftNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "+" || trimmed === "." || trimmed === "-." || trimmed === "+.") {
    return null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function SignedPercentInput({
  value,
  onCommit,
  placeholder = "0",
  className = "v2-input tnum",
  ariaLabel,
  title,
}: {
  value: number;
  onCommit: (next: number) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  title?: string;
}) {
  const [draft, setDraft] = useState(() => String(value));
  const focusedRef = useRef(false);
  const lastCommittedRef = useRef(value);

  useEffect(() => {
    const externalChange = value !== lastCommittedRef.current;
    lastCommittedRef.current = value;
    if (!focusedRef.current || externalChange) {
      setDraft(String(value));
    }
  }, [value]);

  const commitValue = (next: number) => {
    lastCommittedRef.current = next;
    onCommit(next);
  };

  const commitFinal = (raw: string) => {
    const parsed = parseDraftNumber(raw);
    const next = parsed === null ? 0 : clampEmployeeBonusPct(parsed);
    setDraft(String(next));
    commitValue(next);
  };

  return (
    <input
      className={className}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      aria-label={ariaLabel}
      title={title}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/\s+/g, "");
        if (!SIGNED_DECIMAL_DRAFT_RE.test(raw)) return;
        setDraft(raw);
        if (raw === "") {
          commitValue(0);
          return;
        }
        const parsed = parseDraftNumber(raw);
        if (parsed !== null) {
          commitValue(clampEmployeeBonusPct(parsed));
        }
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        commitFinal(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commitFinal(draft);
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const step = e.shiftKey ? 5 : 1;
          const base = parseDraftNumber(draft) ?? value;
          const next = clampEmployeeBonusPct(base + (e.key === "ArrowUp" ? step : -step));
          setDraft(String(next));
          commitValue(next);
        }
      }}
    />
  );
}

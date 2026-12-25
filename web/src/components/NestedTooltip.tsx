import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface NestedTooltipProps {
  title: string;
  content: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Paradox-style Nested Tooltip foundation (Milestone 5).
 * Supports hover lock-in so users can move the cursor into the tooltip card
 * and inspect nested entity pills without the popover collapsing.
 */
export function NestedTooltip({ title, content, children }: NestedTooltipProps) {
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback((measuredWidth?: number, measuredHeight?: number) => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 10;
    const cardWidth = measuredWidth ?? Math.min(360, window.innerWidth - margin * 2);
    const estHeight = measuredHeight ?? 200;

    // Horizontal: prefer left-aligned with anchor, flip/clamp cleanly within viewport
    let left = rect.left;
    if (left + cardWidth > window.innerWidth - margin) {
      left = Math.max(margin, rect.right - cardWidth);
    }
    left = Math.max(margin, Math.min(window.innerWidth - cardWidth - margin, left));

    // Vertical: prefer below anchor; if clipped at bottom, flip above anchor; if still tight, clamp inside viewport
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top: number;
    if (spaceBelow >= estHeight + 8) {
      top = rect.bottom + 8;
    } else if (spaceAbove >= estHeight + 8) {
      top = rect.top - estHeight - 8;
    } else if (spaceBelow >= spaceAbove) {
      top = Math.max(margin, window.innerHeight - estHeight - margin);
    } else {
      top = margin;
    }
    setPos({ top: Math.round(top), left: Math.round(left) });
  }, []);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const cardRect = cardRef.current.getBoundingClientRect();
    if (cardRect.width > 0 && cardRect.height > 0) {
      updatePosition(cardRect.width, cardRect.height);
    }
  }, [open, updatePosition]);

  const scheduleOpen = useCallback(() => {
    clearTimers();
    openTimerRef.current = window.setTimeout(() => {
      updatePosition();
      setOpen(true);
    }, 70);
  }, [clearTimers, updatePosition]);

  const scheduleClose = useCallback(() => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 180);
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (!open) return;
    const onDocPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (anchorRef.current?.contains(target) || cardRef.current?.contains(target)) return;
      clearTimers();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [open, clearTimers]);

  return (
    <span
      ref={anchorRef}
      className="v2-tooltip-anchor"
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocus={scheduleOpen}
      onBlur={scheduleClose}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("a, button")) return;
        e.stopPropagation();
        clearTimers();
        updatePosition();
        setOpen((prev) => !prev);
      }}
    >
      {children}
      {open
        ? createPortal(
            <div
              ref={cardRef}
              className="v2-tooltip-card"
              role="tooltip"
              style={{ top: pos.top, left: pos.left }}
              onMouseEnter={clearTimers}
              onMouseLeave={scheduleClose}
            >
              <div className="v2-tooltip-head">{title}</div>
              <div>{content}</div>
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}

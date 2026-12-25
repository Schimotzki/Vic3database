import React, { useEffect, useState } from "react";
import type { IconWithFallback } from "@/core/domain/economy-boards-engine";

interface EconomyImgProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  icon: IconWithFallback | string;
  fallbackNode?: React.ReactNode;
}

/**
 * Zero-broken-image icon renderer for Buildings, Goods, Prestige Goods, PMs, and Companies.
 * Automatically tries primary (e.g. site-specific /vc/assets/...) -> fallback (/assets/... or base good)
 * -> hides or renders fallbackNode so naturalWidth === 0 never leaks into DOM.
 */
export function EconomyImg({ icon, fallbackNode = null, alt = "", ...rest }: EconomyImgProps) {
  const primary = typeof icon === "string" ? icon : icon.src;
  const secondary = typeof icon === "string" ? "" : icon.fallback || "";
  const [stage, setStage] = useState<0 | 1 | 2>(primary ? 0 : secondary ? 1 : 2);

  useEffect(() => {
    setStage(primary ? 0 : secondary ? 1 : 2);
  }, [primary, secondary]);

  const currentSrc = stage === 0 ? primary : stage === 1 ? secondary : "";
  if (!currentSrc) {
    return <>{fallbackNode}</>;
  }

  return (
    <img
      {...rest}
      src={currentSrc}
      alt={alt}
      decoding="async"
      onError={() => {
        if (stage === 0 && secondary && secondary !== primary) {
          setStage(1);
        } else {
          setStage(2);
        }
      }}
    />
  );
}

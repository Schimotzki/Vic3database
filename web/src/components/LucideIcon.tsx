import { lucideIconUrl } from "@/core/i18n";

interface LucideIconProps {
  name: string;
  size?: number;
  className?: string;
}

export function LucideIcon({ name, size = 16, className = "" }: LucideIconProps) {
  const url = lucideIconUrl(name);
  return (
    <span
      className={`v2-lucide ${className}`.trim()}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        maskImage: `url("${url}")`,
        WebkitMaskImage: `url("${url}")`,
      }}
    />
  );
}

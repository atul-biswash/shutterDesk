import { cn } from "@/lib/utils";
import { BRAND_NAME } from "@/lib/brand";

export function CalotypeMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M35.89 13.29A16 16 0 1 0 35.89 34.71"
        fill="none"
        strokeWidth={7}
        className="stroke-brand"
      />
      <circle cx={24} cy={24} r={5.5} className="fill-text-primary" />
      <circle cx={40} cy={24} r={2.75} className="fill-brand" />
    </svg>
  );
}

const sizes = {
  sm: { mark: "w-7 h-7", word: "text-[22px]", gap: "gap-2" },
  md: { mark: "w-9 h-9", word: "text-[28px]", gap: "gap-2.5" },
  lg: { mark: "w-12 h-12", word: "text-[38px]", gap: "gap-3" },
} as const;

export function CalotypeLogo({
  size = "md",
  className,
}: {
  size?: keyof typeof sizes;
  className?: string;
}) {
  const s = sizes[size];
  return (
    <span
      className={cn("inline-flex items-center", s.gap, className)}
      aria-label={BRAND_NAME}
      role="img"
    >
      <CalotypeMark className={s.mark} />
      <span
        aria-hidden="true"
        className={cn(
          "font-serif leading-none tracking-[-0.02em] text-text-primary",
          s.word
        )}
      >
        calotype
      </span>
    </span>
  );
}

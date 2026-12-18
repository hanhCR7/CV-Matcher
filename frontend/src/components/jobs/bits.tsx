import type { ReactNode } from "react";
import { controlBaseClass, selectBaseClass } from "@/components/ui";

const CHIP_STYLES = {
  default: "border-line bg-subtle text-soft",
  accent: "border-accent/25 bg-accent-soft text-accent",
  positive: "border-positive/25 bg-positive-soft text-positive",
  info: "border-accent/25 bg-accent-soft text-accent",
  amber: "border-amber/30 bg-amber-soft text-amber",
  danger: "border-danger/35 bg-danger-soft text-danger font-semibold",
} as const;

export type ChipTone = keyof typeof CHIP_STYLES;

export function Chip({
  tone = "default",
  icon,
  className = "",
  children,
}: {
  tone?: ChipTone;
  icon?: "check" | "missing";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-xs font-medium leading-5 ${CHIP_STYLES[tone]} ${className}`}
    >
      {icon === "check" && (
        <svg
          className="h-3 w-3 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      )}
      {icon === "missing" && (
        <svg
          className="h-3 w-3 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      )}
      <span>{children}</span>
    </span>
  );
}

export function ChipList({
  items,
  tone,
  icon,
  prefix,
}: {
  items: string[];
  tone?: ChipTone;
  icon?: "check" | "missing";
  prefix?: string;
}) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <Chip key={`${s}-${i}`} tone={tone} icon={icon}>
          {prefix}
          {s}
        </Chip>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="surface-card flex flex-col items-center justify-center border-dashed border-line-strong px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[10px] border border-line bg-subtle text-soft">
        {icon ?? (
          <svg
            className="h-5.5 w-5.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect width="18" height="18" x="3" y="3" rx="2.5" />
            <path d="M9 9h6" />
            <path d="M9 13h6" />
            <path d="M9 17h4" />
          </svg>
        )}
      </div>
      <div className="font-display text-base font-semibold text-ink">{title}</div>
      {children && <div className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-soft">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Card({
  interactive = false,
  className = "",
  children,
}: {
  interactive?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`surface-card p-5 sm:p-6 ${interactive ? "surface-card-interactive" : ""} ${className}`}>
      {children}
    </div>
  );
}

export const inputClass = controlBaseClass;
export const selectClass = selectBaseClass;

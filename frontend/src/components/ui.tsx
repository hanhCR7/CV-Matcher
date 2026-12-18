import Link from "next/link";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

/* =========================================================================
   Base Form Controls — Đồng bộ chiều cao, khoảng cách, bo góc 10px & focus
   ========================================================================= */
export const controlBaseClass =
  "w-full rounded-[10px] border border-line bg-field px-3.5 py-2 text-sm text-ink placeholder:text-muted transition-colors duration-150 hover:border-line-strong focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";

export const selectBaseClass = `${controlBaseClass} ui-select cursor-pointer`;

export function Spinner({ label, className = "" }: { label?: string; className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2.5 text-sm font-medium text-soft ${className}`} role="status">
      <span className="h-4.5 w-4.5 shrink-0 animate-spin rounded-full border-2 border-line border-t-accent" />
      {label && <span>{label}</span>}
    </div>
  );
}

export function FullScreenSpinner({ label }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="surface-card flex items-center gap-3 px-5 py-3.5">
        <Spinner label={label ?? "Đang tải dữ liệu…"} />
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton-block rounded-[6px] ${className}`} aria-hidden="true" />;
}

/* =========================================================================
   Alerts (Error, Success, Warning, Info) + Optional Action (e.g. Retry)
   ========================================================================= */
const ALERT_STYLES = {
  error: {
    box: "border-danger/30 bg-danger-soft text-danger",
    icon: (
      <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    ),
  },
  ok: {
    box: "border-positive/30 bg-positive-soft text-positive",
    icon: (
      <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
        <polyline points="22 4 12 14.01 9 11.01" />
      </svg>
    ),
  },
  warn: {
    box: "border-amber/30 bg-amber-soft text-amber",
    icon: (
      <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
  },
  info: {
    box: "border-accent/25 bg-accent-soft text-accent",
    icon: (
      <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
    ),
  },
} as const;

export function Alert({
  kind = "error",
  action,
  className = "",
  children,
}: {
  kind?: keyof typeof ALERT_STYLES;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const meta = ALERT_STYLES[kind];
  return (
    <div
      className={`mb-4 flex flex-wrap items-start justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 text-sm leading-relaxed ${meta.box} ${className}`}
      role={kind === "error" ? "alert" : "status"}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {meta.icon}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* =========================================================================
   Fields (Input, Select, Textarea, SearchInput)
   ========================================================================= */
export function Field({
  label,
  hint,
  id,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; id: string }) {
  return (
    <div className="mb-4 text-left">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-ink">
        {label} {hint && <span className="font-normal text-soft">{hint}</span>}
      </label>
      <input id={id} {...props} className={`${controlBaseClass} h-10 ${className}`} />
    </div>
  );
}

export function SelectField({
  label,
  id,
  className = "",
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; id?: string }) {
  if (!label) {
    return (
      <select id={id} {...props} className={`${selectBaseClass} h-10 ${className}`}>
        {children}
      </select>
    );
  }
  return (
    <div className="mb-4 text-left">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-ink">
        {label}
      </label>
      <select id={id} {...props} className={`${selectBaseClass} h-10 ${className}`}>
        {children}
      </select>
    </div>
  );
}

export function TextareaField({
  label,
  hint,
  id,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; id: string }) {
  return (
    <div className="mb-4 text-left">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-ink">
        {label} {hint && <span className="font-normal text-soft">{hint}</span>}
      </label>
      <textarea id={id} {...props} className={`${controlBaseClass} py-2.5 ${className}`} />
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  onClear,
  placeholder = "Tìm kiếm…",
  ariaLabel = "Tìm kiếm",
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`${controlBaseClass} h-10 pl-9.5 ${value ? "pr-9" : ""}`}
      />
      {value && (
        <button
          type="button"
          aria-label="Xóa từ khóa tìm kiếm"
          onClick={() => (onClear ? onClear() : onChange(""))}
          className="absolute right-2 inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink"
        >
          <svg
            className="h-3.5 w-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

/* =========================================================================
   Buttons & ButtonLink — Thống nhất kích thước, màu nhấn Lam Hồ Sơ phẳng rõ
   ========================================================================= */
export const BUTTON_VARIANTS = {
  primary:
    "border-accent bg-accent text-white hover:border-accent-hover hover:bg-accent-hover active:translate-y-px",
  secondary:
    "border-line bg-field text-ink hover:border-line-strong hover:bg-subtle active:translate-y-px",
  ghost:
    "border-transparent bg-transparent text-soft hover:bg-subtle hover:text-ink",
  danger:
    "border-danger/30 bg-danger-soft text-danger hover:border-danger hover:bg-danger hover:text-white active:translate-y-px",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;

export function buttonClasses({
  variant = "primary",
  small = false,
  className = "",
}: {
  variant?: ButtonVariant;
  small?: boolean;
  className?: string;
}) {
  const size = small
    ? "h-8.5 px-3 text-xs rounded-[8px]"
    : "h-10 px-4 text-sm rounded-[10px]";
  return `inline-flex cursor-pointer items-center justify-center gap-1.5 border font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 ${size} ${BUTTON_VARIANTS[variant]} ${className}`;
}

export function Button({
  variant = "primary",
  small = false,
  loading = false,
  className = "",
  disabled,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  small?: boolean;
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={buttonClasses({ variant, small, className })}
    >
      {loading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  small = false,
  className = "",
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  small?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClasses({ variant, small, className })}>
      {children}
    </Link>
  );
}

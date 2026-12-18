export function Brand({ sub, compact = false }: { sub?: string; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-[10px] bg-accent text-white ${
          compact ? "h-8.5 w-8.5" : "h-9.5 w-9.5"
        }`}
      >
        <svg
          className={compact ? "h-4.5 w-4.5" : "h-5 w-5"}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="m9 15 2 2 4-4" />
        </svg>
      </div>
      <div className="min-w-0">
        <div
          className={`font-display font-bold tracking-tight text-ink ${
            compact ? "text-base leading-tight" : "text-lg leading-tight"
          }`}
        >
          CV Matcher
        </div>
        {sub && <div className="truncate text-xs text-soft">{sub}</div>}
      </div>
    </div>
  );
}

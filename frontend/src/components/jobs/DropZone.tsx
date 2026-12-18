"use client";

import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { hasAllowedExt } from "@/lib/jobs";

/**
 * Khung kéo-thả / chọn file. Thiết kế gọn theo dải ngang trên màn rộng để tiết kiệm
 * không gian dọc cho bảng ứng viên, vẫn bấm/focus bàn phím rõ ràng.
 */
export function DropZone({
  accept,
  multiple = false,
  disabled = false,
  compact = false,
  title,
  hint,
  buttonLabel,
  onFiles,
  onRejected,
  testId,
}: {
  accept: string;
  multiple?: boolean;
  disabled?: boolean;
  compact?: boolean;
  title: ReactNode;
  hint?: ReactNode;
  buttonLabel: string;
  onFiles: (files: File[]) => void;
  onRejected?: (names: string[]) => void;
  testId?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  function handle(list: FileList | null) {
    if (!list || disabled) return;
    const all = Array.from(list);
    const ok = all.filter((f) => hasAllowedExt(f.name, accept));
    const bad = all.filter((f) => !hasAllowedExt(f.name, accept)).map((f) => f.name);
    if (bad.length) onRejected?.(bad);
    if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    handle(e.dataTransfer.files);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputRef.current?.click();
    }
  }

  return (
    <div
      data-testid={testId}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      onClick={() => {
        if (!disabled) inputRef.current?.click();
      }}
      className={`group cursor-pointer rounded-[14px] border border-dashed transition-colors duration-150 ${
        compact
          ? "flex flex-col items-start justify-between gap-3.5 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
          : "flex flex-col items-center justify-center px-6 py-8 text-center"
      } ${
        over
          ? "border-accent bg-accent-soft"
          : "border-line-strong bg-card hover:border-accent/70 hover:bg-subtle/45"
      } ${disabled ? "pointer-events-none opacity-60" : ""}`}
    >
      <div
        className={`flex ${
          compact
            ? "min-w-0 flex-1 items-start gap-3.5 text-left"
            : "w-full flex-col items-center gap-3 text-center"
        }`}
      >
        <div
          aria-hidden="true"
          className={`flex shrink-0 items-center justify-center rounded-[10px] border transition-colors duration-150 ${
            compact ? "mt-0.5 h-10 w-10" : "h-11 w-11"
          } ${
            over
              ? "border-accent bg-accent text-white"
              : "border-line bg-subtle text-accent group-hover:border-accent/35"
          }`}
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>

        <div className={compact ? "min-w-0" : "w-full max-w-lg"}>
          <div className="font-display text-sm font-semibold text-ink sm:text-[15px]">{title}</div>
          {hint && (
            <p
              className={`text-xs leading-relaxed text-soft ${
                compact ? "mt-0.5 max-w-2xl" : "mx-auto mt-1.5 text-balance"
              }`}
            >
              {hint}
            </p>
          )}
        </div>
      </div>

      <Button
        type="button"
        variant="secondary"
        small
        className={compact ? "w-full shrink-0 sm:w-auto" : "mt-4"}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          inputRef.current?.click();
        }}
      >
        <svg
          className="h-3.5 w-3.5 text-soft"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
        <span>{buttonLabel}</span>
      </Button>

      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={multiple}
        accept={accept}
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

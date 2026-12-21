"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { canCreateJob, useAuth } from "@/lib/auth";
import { createJobFromFile, createJobFromText, errorMessage, JD_ACCEPT } from "@/lib/jobs";
import { Alert, Button, ButtonLink, Field, Spinner, TextareaField } from "@/components/ui";
import { Card } from "@/components/jobs/bits";
import { DropZone } from "@/components/jobs/DropZone";

type Mode = "text" | "file";

export default function NewJobPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("text");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!canCreateJob(user)) {
    return (
      <div className="mx-auto max-w-3xl animate-fade-up">
        <h1 className="font-display text-2xl font-bold tracking-tight">Tạo vị trí mới</h1>
        <div className="mt-6">
          <Alert kind="warn">Chỉ nhà tuyển dụng hoặc quản trị viên mới có quyền tạo vị trí tuyển dụng.</Alert>
        </div>
        <ButtonLink href="/jobs" variant="secondary" small>
          ← Về danh sách vị trí
        </ButtonLink>
      </div>
    );
  }

  const canSubmit = !busy && (mode === "text" ? text.trim().length > 0 : !!file);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    try {
      const job = mode === "text" ? await createJobFromText(text, title) : await createJobFromFile(file!);
      router.push(`/jobs/${job.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => setMode(m)}
      disabled={busy}
      className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold transition duration-200 ${
        mode === m ? "bg-panel-solid text-ink shadow-xs" : "text-soft hover:text-ink"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-3xl animate-fade-up" data-testid="new-job-page">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-soft transition hover:text-ink"
      >
        <span>←</span>
        <span>Vị trí tuyển dụng</span>
      </Link>

      <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight sm:text-[28px]">Tạo vị trí mới</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-soft">
        Dán nội dung JD hoặc tải file lên. Hệ thống dùng AI trích xuất kỹ năng bắt buộc, ưu tiên, số năm kinh nghiệm và tạo vector ngữ nghĩa phục vụ đối chiếu CV.
      </p>

      <form onSubmit={onSubmit} className="mt-6">
        <Card>
          <div role="tablist" className="mb-6 inline-flex rounded-2xl border border-line bg-subtle p-1">
            {tab("text", "Dán nội dung JD")}
            {tab("file", "Tải file JD")}
          </div>

          {error && <Alert>{error}</Alert>}

          {mode === "text" ? (
            <>
              <Field
                id="job-title"
                label="Tên vị trí"
                hint="(không bắt buộc – để trống để AI tự đặt)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Backend Developer (Python / FastAPI)"
                disabled={busy}
              />
              <TextareaField
                id="job-text"
                label="Nội dung JD"
                className="min-h-72 resize-y font-mono text-[13px] leading-relaxed"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Mô tả công việc, yêu cầu kỹ năng, kinh nghiệm, học vấn, quyền lợi…"
                disabled={busy}
              />
              <div className="-mt-2 text-right text-xs tabular-nums text-soft">
                {text.length.toLocaleString("vi-VN")} ký tự
              </div>
            </>
          ) : (
            <>
              <DropZone
                accept={JD_ACCEPT}
                disabled={busy}
                title="Kéo & thả file JD vào đây"
                hint="Hỗ trợ PDF (kể cả PDF scan), DOCX, TXT, Markdown hoặc ảnh chụp JD (PNG, JPG, WEBP — tự động nhận dạng OCR). Tên vị trí và các tiêu chí sẽ được trích xuất tự động."
                buttonLabel="Chọn file JD"
                onFiles={(f) => {
                  setFile(f[0]);
                  setError("");
                }}
                onRejected={(names) => setError(`Định dạng không được hỗ trợ: ${names.join(", ")}`)}
              />
              {file && (
                <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft px-4 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <svg className="h-4 w-4 shrink-0 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    <span className="truncate font-semibold text-accent">{file.name}</span>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 cursor-pointer text-xs font-semibold text-soft transition hover:text-danger"
                    onClick={() => setFile(null)}
                    disabled={busy}
                  >
                    Bỏ chọn
                  </button>
                </div>
              )}
            </>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <div>
              {busy && <Spinner label="AI đang phân tích JD, có thể mất vài giây…" />}
            </div>
            <div className="flex items-center gap-2.5">
              <ButtonLink href="/jobs" variant="secondary">
                Hủy
              </ButtonLink>
              <Button type="submit" disabled={!canSubmit} loading={busy}>
                {busy ? "Đang phân tích…" : "Tạo vị trí"}
              </Button>
            </div>
          </div>
        </Card>
      </form>
    </div>
  );
}

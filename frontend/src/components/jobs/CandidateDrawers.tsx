"use client";

import type { FormEvent } from "react";
import { CANDIDATE_STATUS_LABEL, CANDIDATE_STATUS_ORDER } from "@/lib/jobs";
import type { CandidateStatus, InterviewGuide } from "@/lib/types";
import { Alert, Button, controlBaseClass, selectBaseClass, Spinner } from "@/components/ui";
import { Chip } from "./bits";

export function CandidatePipelineDrawer({
  candidateId,
  candidateEmail,
  lastNotifiedStatus = null,
  emailEnabled,
  draftStatus,
  draftNote,
  notifyEmail,
  emailMessage,
  busy,
  error,
  ok,
  onChangeStatus,
  onChangeNote,
  onChangeNotifyEmail,
  onChangeEmailMessage,
  onSubmit,
  onClose,
}: {
  candidateId: string;
  candidateEmail: string;
  lastNotifiedStatus?: CandidateStatus | null;
  emailEnabled: boolean;
  draftStatus: CandidateStatus;
  draftNote: string;
  notifyEmail: boolean;
  emailMessage: string;
  busy: boolean;
  error: string;
  ok: string;
  onChangeStatus: (st: CandidateStatus) => void;
  onChangeNote: (val: string) => void;
  onChangeNotifyEmail: (checked: boolean) => void;
  onChangeEmailMessage: (val: string) => void;
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="mt-3.5 animate-fade-up rounded-[12px] border border-line bg-subtle/55 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">
          Quy trình tuyển dụng & ghi chú nội bộ
        </span>
        <span className="text-xs text-soft">Ứng viên không nhìn thấy ghi chú nội bộ</span>
      </div>

      {error && <Alert>{error}</Alert>}
      {ok && <Alert kind="ok">{ok}</Alert>}

      <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
        <div>
          <label htmlFor={`st-${candidateId}`} className="mb-1 block text-xs font-semibold text-ink">
            Trạng thái hồ sơ
          </label>
          <select
            id={`st-${candidateId}`}
            value={draftStatus}
            onChange={(e) => onChangeStatus(e.target.value as CandidateStatus)}
            className={`${selectBaseClass} h-9.5! py-1.5! text-xs! font-semibold`}
          >
            {CANDIDATE_STATUS_ORDER.map((st) => (
              <option key={st} value={st}>
                {CANDIDATE_STATUS_LABEL[st]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`note-${candidateId}`} className="mb-1 block text-xs font-semibold text-ink">
            Ghi chú nội bộ của HR
          </label>
          <textarea
            id={`note-${candidateId}`}
            rows={2}
            value={draftNote}
            onChange={(e) => onChangeNote(e.target.value)}
            placeholder="Nhận xét phỏng vấn, mức lương kỳ vọng, điểm cần hỏi kỹ…"
            className={`${controlBaseClass} py-2! text-xs!`}
          />
        </div>
      </div>

      {emailEnabled && (
        <div className="mt-3 border-t border-line pt-3">
          <label
            className={`inline-flex items-center gap-2 text-xs font-semibold ${
              candidateEmail ? "cursor-pointer text-ink" : "cursor-not-allowed text-muted"
            }`}
          >
            <input
              type="checkbox"
              disabled={!candidateEmail}
              checked={Boolean(candidateEmail) && notifyEmail}
              onChange={(e) => onChangeNotifyEmail(e.target.checked)}
              className="h-4 w-4"
            />
            <span>
              Gửi email thông báo trạng thái <b>{CANDIDATE_STATUS_LABEL[draftStatus]}</b> tới ứng viên
              {candidateEmail
                ? ` (${candidateEmail})`
                : " (Không có địa chỉ email hợp lệ trong hồ sơ — cần liên hệ qua SĐT)"}
            </span>
          </label>
          {candidateEmail && lastNotifiedStatus === draftStatus && (
            <p className="mt-1 pl-6 text-[11px] text-amber">
              Đã gửi thông báo trạng thái này trước đó — tích chọn nếu muốn gửi lại.
            </p>
          )}
          {candidateEmail && notifyEmail && (
            <textarea
              rows={2}
              value={emailMessage}
              onChange={(e) => onChangeEmailMessage(e.target.value)}
              placeholder="Lời nhắn thêm trong email (ví dụ: Lịch phỏng vấn 14h00 Thứ Năm tại văn phòng / link Google Meet…)"
              className={`${controlBaseClass} mt-2 py-2! text-xs!`}
            />
          )}
        </div>
      )}

      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="secondary" small onClick={onClose} disabled={busy}>
          Đóng
        </Button>
        <Button type="submit" small loading={busy}>
          {emailEnabled && candidateEmail && notifyEmail ? "Lưu & gửi email" : "Lưu cập nhật"}
        </Button>
      </div>
    </form>
  );
}

export function CandidateInterviewDrawer({
  guide,
  busy,
  error,
  copied,
  onCopy,
  onRegenerate,
  onClose,
}: {
  guide: InterviewGuide | null;
  busy: boolean;
  error: string;
  copied: boolean;
  onCopy: () => void;
  onRegenerate: () => void;
  onClose: () => void;
}) {
  return (
    <div
      data-testid="interview-guide-drawer"
      className="mt-3.5 animate-fade-up rounded-[12px] border border-line bg-subtle/55 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-[13px] font-semibold text-ink">
            Bộ câu hỏi phỏng vấn cá nhân hóa
          </h4>
          <p className="text-xs text-soft">
            Soạn riêng theo kinh nghiệm dự án, kỹ năng còn thiếu và điểm cần lưu ý của ứng viên (ẩn với ứng viên).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {guide && (
            <>
              <Button type="button" variant="secondary" small onClick={onCopy} disabled={busy}>
                {copied ? "Đã sao chép" : "Sao chép"}
              </Button>
              <Button type="button" variant="secondary" small onClick={onRegenerate} loading={busy}>
                Tạo lại
              </Button>
            </>
          )}
          <Button type="button" variant="secondary" small onClick={onClose} disabled={busy}>
            Đóng
          </Button>
        </div>
      </div>

      {error && (
        <Alert
          action={
            <Button type="button" variant="secondary" small onClick={onRegenerate} loading={busy}>
              Thử lại
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {busy && !guide && (
        <div className="py-4">
          <Spinner label="AI đang phân tích hồ sơ và soạn câu hỏi phỏng vấn riêng cho ứng viên…" />
        </div>
      )}

      {guide && (
        <div className="flex flex-col gap-3">
          {guide.focus_summary && (
            <div className="rounded-[10px] border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-xs leading-relaxed text-ink">
              <span className="font-semibold text-accent">Trọng tâm buổi phỏng vấn: </span>
              {guide.focus_summary}
            </div>
          )}

          <ol className="flex flex-col gap-2.5">
            {guide.questions.map((item, idx) => (
              <li
                key={idx}
                className="rounded-[10px] border border-line bg-card p-3.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-xs font-bold tabular-nums text-accent">
                    Q{idx + 1}
                  </span>
                  {item.category && <Chip tone="info">{item.category}</Chip>}
                </div>
                <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-ink">
                  {item.question}
                </p>
                {(item.why_ask || item.expected_signals) && (
                  <div className="mt-2.5 grid gap-2 border-t border-line pt-2.5 text-xs leading-relaxed sm:grid-cols-2">
                    {item.why_ask && (
                      <div>
                        <span className="font-semibold text-soft">Mục đích hỏi: </span>
                        <span className="text-ink/90">{item.why_ask}</span>
                      </div>
                    )}
                    {item.expected_signals && (
                      <div>
                        <span className="font-semibold text-positive">Tín hiệu kỳ vọng: </span>
                        <span className="text-ink/90">{item.expected_signals}</span>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

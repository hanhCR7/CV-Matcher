"use client";

import { Alert, Button, controlBaseClass } from "@/components/ui";
import { Chip } from "./bits";

export type SkillLensMode = "missing" | "matched";

export interface SkillCoverageItem {
  skill: string;
  norm: string;
  matched: number;
  missing: number;
  total: number;
}

export function ScoringWeightsPanel({
  draftWeight,
  savedWeight,
  isWeightDirty,
  candidatesCount,
  rankChangedCount,
  busy,
  error,
  onChangeDraftWeight,
  onRevert,
  onClose,
  onSave,
}: {
  draftWeight: number;
  savedWeight: number;
  isWeightDirty: boolean;
  candidatesCount: number;
  rankChangedCount: number;
  busy: boolean;
  error: string;
  onChangeDraftWeight: (w: number) => void;
  onRevert: () => void;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <div
      data-testid="scoring-weights-panel"
      className="surface-card mt-3.5 animate-fade-up p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-ink">
            Tùy chỉnh tỷ lệ chấm điểm cho vị trí này
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-soft">
            Kéo thanh gạt hoặc chọn cấu hình gợi ý để cân đối giữa <b className="text-ink">Độ khớp từ khóa kỹ năng</b> và <b className="text-ink">Chiều sâu kinh nghiệm thực tế</b>. Thứ hạng ứng viên bên dưới cập nhật tức thì mà không tốn thêm lượt gọi AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { label: "Ưu tiên kỹ năng cứng (70/30)", weight: 70 },
              { label: "Cân bằng chuẩn (40/60)", weight: 40 },
              { label: "Ưu tiên kinh nghiệm sâu (20/80)", weight: 20 },
            ] as const
          ).map((preset) => {
            const selected = draftWeight === preset.weight;
            return (
              <button
                key={preset.weight}
                type="button"
                onClick={() => onChangeDraftWeight(preset.weight)}
                className={`inline-flex h-7.5 cursor-pointer items-center rounded-[7px] border px-2.5 text-xs font-semibold transition-colors ${
                  selected
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line bg-subtle/60 text-soft hover:border-line-strong hover:text-ink"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mt-4 rounded-[12px] border border-line bg-subtle/45 p-3.5 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-[10px] border border-line bg-card px-3.5 py-2.5">
            <div>
              <div className="text-xs font-semibold text-ink">Khớp kỹ năng & từ khóa JD</div>
              <div className="text-[11px] text-soft">Đếm kỹ năng bắt buộc & độ tương đồng ngữ nghĩa</div>
            </div>
            <span className="font-display text-xl font-bold tabular-nums text-accent">
              {draftWeight}%
            </span>
          </div>

          <div className="flex items-center justify-between rounded-[10px] border border-line bg-card px-3.5 py-2.5">
            <div>
              <div className="text-xs font-semibold text-ink">Kinh nghiệm thực tế (AI đánh giá)</div>
              <div className="text-[11px] text-soft">Chất lượng dự án, số năm KN & mức độ liên quan</div>
            </div>
            <span className="font-display text-xl font-bold tabular-nums text-positive">
              {100 - draftWeight}%
            </span>
          </div>
        </div>

        <div className="mt-3.5">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={draftWeight}
            onChange={(e) => onChangeDraftWeight(Number(e.target.value))}
            aria-label="Thanh gạt tỷ lệ trọng số kỹ năng và kinh nghiệm AI"
            data-testid="embedding-weight-slider"
            className="h-2 w-full cursor-pointer accent-accent"
          />
          <div className="mt-1 flex justify-between text-[11px] font-medium tabular-nums text-muted">
            <span>0% Kỹ năng · 100% Kinh nghiệm AI</span>
            <span>50% / 50%</span>
            <span>100% Kỹ năng · 0% Kinh nghiệm AI</span>
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-soft">
          {isWeightDirty ? (
            candidatesCount > 0 ? (
              rankChangedCount > 0 ? (
                <>
                  Đang xem trước trực tiếp: <b className="text-accent">{rankChangedCount} hồ sơ đổi vị trí xếp hạng</b> so với mức đang lưu ({savedWeight}/{100 - savedWeight}).
                </>
              ) : (
                <>
                  Đang xem trước trực tiếp so với mức đã lưu ({savedWeight}/{100 - savedWeight}) — điểm tổng đã tính lại, thứ tự hạng không đổi.
                </>
              )
            ) : (
              <>
                Tỷ lệ mới ({draftWeight}/{100 - draftWeight}) sẽ áp dụng cho mọi hồ sơ nộp vào vị trí này sau khi lưu.
              </>
            )
          ) : (
            <>
              Đang áp dụng tỷ lệ đã lưu: <b className="text-ink">{savedWeight}% Kỹ năng / {100 - savedWeight}% Kinh nghiệm AI</b>.
            </>
          )}
        </span>

        <div className="flex items-center gap-2">
          {isWeightDirty && (
            <Button
              type="button"
              variant="secondary"
              small
              disabled={busy}
              onClick={onRevert}
            >
              Hoàn tác ({savedWeight}/{100 - savedWeight})
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            small
            disabled={busy}
            onClick={onClose}
          >
            Đóng
          </Button>
          <Button
            type="button"
            small
            data-testid="save-weights-btn"
            loading={busy}
            disabled={!isWeightDirty}
            onClick={onSave}
          >
            Lưu tỷ lệ chấm điểm
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AutoTriagePanel({
  newCandidatesCount,
  enableShortlist,
  shortlistFrom,
  enableReject,
  rejectBelow,
  previewShortlistCount,
  previewRejectCount,
  busy,
  error,
  onChangeEnableShortlist,
  onChangeShortlistFrom,
  onChangeEnableReject,
  onChangeRejectBelow,
  onClose,
  onApply,
}: {
  newCandidatesCount: number;
  enableShortlist: boolean;
  shortlistFrom: number;
  enableReject: boolean;
  rejectBelow: number;
  previewShortlistCount: number;
  previewRejectCount: number;
  busy: boolean;
  error: string;
  onChangeEnableShortlist: (checked: boolean) => void;
  onChangeShortlistFrom: (val: number) => void;
  onChangeEnableReject: (checked: boolean) => void;
  onChangeRejectBelow: (val: number) => void;
  onClose: () => void;
  onApply: () => void;
}) {
  return (
    <div
      data-testid="auto-triage-panel"
      className="surface-card mt-3.5 animate-fade-up p-4 sm:p-5"
    >
      <div>
        <h3 className="font-display text-base font-bold text-ink">
          Sàng lọc nhanh theo ngưỡng điểm phù hợp
        </h3>
        <p className="mt-0.5 text-xs text-soft">
          Chỉ áp dụng cho <b className="text-ink">{newCandidatesCount} hồ sơ đang ở trạng thái Mới nộp</b>. Các hồ sơ bạn đã xử lý trước đó được giữ nguyên.
        </p>
      </div>

      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line bg-subtle/45 p-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={enableShortlist}
              onChange={(e) => onChangeEnableShortlist(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Đưa vào Shortlist khi điểm từ</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100}
              disabled={!enableShortlist}
              value={shortlistFrom}
              onChange={(e) => onChangeShortlistFrom(Number(e.target.value))}
              aria-label="Ngưỡng điểm Shortlist"
              className={`${controlBaseClass} h-8.5! w-18! px-2! py-1! text-center text-xs! font-bold tabular-nums`}
            />
            <Chip tone="positive">{previewShortlistCount} hồ sơ</Chip>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line bg-subtle/45 p-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={enableReject}
              onChange={(e) => onChangeEnableReject(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Chuyển sang Từ chối khi điểm dưới</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100}
              disabled={!enableReject}
              value={rejectBelow}
              onChange={(e) => onChangeRejectBelow(Number(e.target.value))}
              aria-label="Ngưỡng điểm Từ chối"
              className={`${controlBaseClass} h-8.5! w-18! px-2! py-1! text-center text-xs! font-bold tabular-nums`}
            />
            <Chip tone="danger">{previewRejectCount} hồ sơ</Chip>
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-soft">
          Hồ sơ nằm ở khoảng điểm giữa sẽ giữ nguyên trạng thái <b>Mới nộp</b> để bạn xem xét thủ công.
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            small
            onClick={onClose}
            disabled={busy}
          >
            Đóng
          </Button>
          <Button
            type="button"
            small
            loading={busy}
            disabled={
              (!enableShortlist && !enableReject) ||
              (enableShortlist && enableReject && rejectBelow > shortlistFrom) ||
              previewShortlistCount + previewRejectCount === 0
            }
            onClick={onApply}
          >
            Áp dụng ({previewShortlistCount + previewRejectCount} hồ sơ)
          </Button>
        </div>
      </div>
    </div>
  );
}

const LENS_COLLAPSE_COUNT = 8;

export function JdSkillLens({
  coverage,
  lensSkill,
  lensMode,
  expandAll,
  onToggleExpandAll,
  onSelectSkill,
  onChangeMode,
}: {
  coverage: SkillCoverageItem[];
  lensSkill: string | null;
  lensMode: SkillLensMode;
  expandAll: boolean;
  onToggleExpandAll: () => void;
  onSelectSkill: (skill: string | null, defaultMode?: SkillLensMode) => void;
  onChangeMode: (mode: SkillLensMode) => void;
}) {
  if (!coverage.length) return null;

  const shownLensSkills = expandAll ? coverage : coverage.slice(0, LENS_COLLAPSE_COUNT);
  const hiddenLensCount = coverage.length - shownLensSkills.length;
  const activeLensMeta = lensSkill ? coverage.find((s) => s.skill === lensSkill) ?? null : null;

  return (
    <div className="surface-card mt-3 p-3.5 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-ink">
            Ống kính kỹ năng bắt buộc của JD
          </span>
          <span className="text-xs text-soft">
            — Bấm vào một kỹ năng để lọc nhanh ứng viên đang thiếu hoặc đã đáp ứng
          </span>
        </div>
        {coverage.length > LENS_COLLAPSE_COUNT && (
          <button
            type="button"
            onClick={onToggleExpandAll}
            className="cursor-pointer text-xs font-semibold text-accent hover:underline"
          >
            {expandAll ? "Thu gọn danh sách" : `Xem đủ ${coverage.length} kỹ năng`}
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectSkill(null)}
          className={`inline-flex h-7.5 cursor-pointer items-center rounded-[6px] border px-2.5 text-xs font-semibold transition-colors ${
            lensSkill === null
              ? "border-accent bg-accent text-white"
              : "border-line bg-subtle text-soft hover:border-line-strong hover:text-ink"
          }`}
        >
          Tất cả kỹ năng
        </button>

        {shownLensSkills.map((item) => {
          const selected = lensSkill === item.skill;
          const scarce = item.matched === 0 || item.matched / item.total < 0.35;
          return (
            <button
              key={item.skill}
              type="button"
              onClick={() => {
                if (selected) {
                  onSelectSkill(null);
                } else {
                  onSelectSkill(item.skill, item.missing > 0 ? "missing" : "matched");
                }
              }}
              title={`${item.matched}/${item.total} ứng viên đã có · ${item.missing} ứng viên còn thiếu`}
              className={`inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-[6px] border px-2.5 text-xs transition-colors ${
                selected
                  ? "border-accent bg-accent-soft font-semibold text-accent ring-1 ring-accent/30"
                  : "border-line bg-card font-medium text-ink hover:border-line-strong hover:bg-subtle/60"
              }`}
            >
              <span>{item.skill}</span>
              <span
                className={`rounded-[4px] px-1 py-0.25 text-[11px] font-semibold tabular-nums leading-none ${
                  scarce ? "bg-danger-soft text-danger" : "bg-subtle text-soft"
                }`}
              >
                {item.matched}/{item.total}
              </span>
            </button>
          );
        })}

        {hiddenLensCount > 0 && (
          <button
            type="button"
            onClick={onToggleExpandAll}
            className="inline-flex h-7.5 cursor-pointer items-center rounded-[6px] border border-dashed border-line-strong px-2.5 text-xs font-semibold text-soft hover:border-accent hover:text-accent"
          >
            +{hiddenLensCount} kỹ năng khác
          </button>
        )}
      </div>

      {activeLensMeta && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-soft">
              Đang soi kỹ năng <b className="text-ink">{activeLensMeta.skill}</b>:
            </span>
            <div className="inline-flex rounded-[8px] border border-line bg-subtle p-0.5">
              <button
                type="button"
                onClick={() => onChangeMode("missing")}
                className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lensMode === "missing"
                    ? "bg-card text-danger shadow-2xs"
                    : "text-soft hover:text-ink"
                }`}
              >
                Đang thiếu ({activeLensMeta.missing})
              </button>
              <button
                type="button"
                onClick={() => onChangeMode("matched")}
                className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lensMode === "matched"
                    ? "bg-card text-positive shadow-2xs"
                    : "text-soft hover:text-ink"
                }`}
              >
                Đã đáp ứng ({activeLensMeta.matched})
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectSkill(null)}
            className="cursor-pointer font-semibold text-accent hover:underline"
          >
            Bỏ lọc kỹ năng
          </button>
        </div>
      )}
    </div>
  );
}

export function LedgerStat({
  label,
  value,
  tone,
  active,
  className = "",
  onClick,
}: {
  label: string;
  value: number;
  tone: string;
  active?: boolean;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex cursor-pointer flex-col items-start bg-card px-4 py-3 text-left transition-colors hover:bg-subtle ${
        active ? "bg-subtle/65!" : ""
      } ${className}`}
    >
      <span className="text-xs font-medium text-soft">{label}</span>
      <span className={`mt-0.5 font-display text-xl font-bold tabular-nums ${tone}`}>{value}</span>
    </button>
  );
}

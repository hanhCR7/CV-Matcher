"use client";

import type { FormEvent } from "react";
import type { AuthConfig } from "@/lib/types";
import { Alert, Button, Field } from "@/components/ui";
import { GoogleButton } from "@/components/GoogleButton";

export type AuthMode = "login" | "otp_2fa" | "register" | "forgot" | "reset" | "pending_verify";

export function OtpVerifyView({
  email,
  otpCode,
  busy,
  info,
  error,
  onChangeOtp,
  onSubmit,
  onResend,
  onBack,
}: {
  email: string;
  otpCode: string;
  busy: boolean;
  info: string;
  error: string;
  onChangeOtp: (code: string) => void;
  onSubmit: (e: FormEvent) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </div>
      <h1 className="mb-1.5 font-display text-[22px] font-bold tracking-tight">Nhập mã xác thực OTP</h1>
      <p className="mb-5 text-sm leading-relaxed text-soft">
        Bước xác thực thứ 2: nhập mã 6 chữ số vừa được gửi tới email <b className="text-ink">{email.trim()}</b>.
      </p>
      {info && <Alert kind="ok">{info}</Alert>}
      {error && <Alert>{error}</Alert>}
      <form onSubmit={onSubmit}>
        <Field
          id="otp-code"
          label="Mã OTP (6 chữ số)"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="••••••"
          maxLength={6}
          autoFocus
          required
          value={otpCode}
          onChange={(e) => onChangeOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="text-center font-display text-xl font-bold tracking-[0.35em] tabular-nums"
        />
        <Button type="submit" className="w-full" loading={busy} disabled={otpCode.length !== 6}>
          {busy ? "Đang xác thực…" : "Xác nhận đăng nhập"}
        </Button>
      </form>
      <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-[13px]">
        <button
          type="button"
          className="cursor-pointer font-semibold text-soft transition hover:text-ink"
          onClick={onBack}
        >
          ← Quay lại
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onResend}
          className="cursor-pointer font-semibold text-accent hover:underline disabled:opacity-50"
        >
          Gửi lại mã OTP
        </button>
      </div>
    </>
  );
}

export function ForgotPasswordView({
  emailEnabled,
  email,
  busy,
  info,
  error,
  onChangeEmail,
  onSubmit,
  onBack,
}: {
  emailEnabled: boolean;
  email: string;
  busy: boolean;
  info: string;
  error: string;
  onChangeEmail: (val: string) => void;
  onSubmit: (e: FormEvent) => void;
  onBack: () => void;
}) {
  return (
    <>
      <h1 className="mb-1.5 font-display text-[22px] font-bold tracking-tight">Quên mật khẩu</h1>
      <p className="mb-5 text-sm leading-relaxed text-soft">
        Nhập email tài khoản của bạn để nhận liên kết đặt lại mật khẩu.
      </p>
      {!emailEnabled ? (
        <Alert kind="warn">
          Hệ thống hiện chưa cấu hình máy chủ gửi email (SMTP). Vui lòng liên hệ quản trị viên để được đặt lại mật khẩu.
        </Alert>
      ) : (
        <form onSubmit={onSubmit}>
          <Field
            id="forgot-email"
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="ban@congty.com"
            required
            value={email}
            onChange={(e) => onChangeEmail(e.target.value)}
          />
          {error && <Alert>{error}</Alert>}
          {info && <Alert kind="ok">{info}</Alert>}
          <Button type="submit" className="w-full" loading={busy}>
            {busy ? "Đang gửi…" : "Gửi liên kết đặt lại mật khẩu"}
          </Button>
        </form>
      )}
      <p className="mt-5 border-t border-line pt-4 text-center text-[13px] text-soft">
        <button
          type="button"
          className="cursor-pointer font-semibold text-accent hover:underline"
          onClick={onBack}
        >
          ← Quay lại đăng nhập
        </button>
      </p>
    </>
  );
}

export function ResetPasswordView({
  password,
  confirmPassword,
  busy,
  error,
  onChangePassword,
  onChangeConfirmPassword,
  onSubmit,
  onBack,
}: {
  password: string;
  confirmPassword: string;
  busy: boolean;
  error: string;
  onChangePassword: (val: string) => void;
  onChangeConfirmPassword: (val: string) => void;
  onSubmit: (e: FormEvent) => void;
  onBack: () => void;
}) {
  return (
    <>
      <h1 className="mb-1.5 font-display text-[22px] font-bold tracking-tight">Tạo mật khẩu mới</h1>
      <p className="mb-5 text-sm leading-relaxed text-soft">
        Nhập mật khẩu mới cho tài khoản của bạn (tối thiểu 8 ký tự).
      </p>
      <form onSubmit={onSubmit}>
        <Field
          id="reset-pw"
          label="Mật khẩu mới"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={password}
          onChange={(e) => onChangePassword(e.target.value)}
        />
        <Field
          id="reset-confirm"
          label="Xác nhận mật khẩu mới"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={confirmPassword}
          onChange={(e) => onChangeConfirmPassword(e.target.value)}
        />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>
          {busy ? "Đang lưu…" : "Đặt lại mật khẩu"}
        </Button>
      </form>
      <p className="mt-5 border-t border-line pt-4 text-center text-[13px] text-soft">
        <button
          type="button"
          className="cursor-pointer font-semibold text-accent hover:underline"
          onClick={onBack}
        >
          ← Quay lại đăng nhập
        </button>
      </p>
    </>
  );
}

export function PendingVerifyView({
  emailEnabled,
  email,
  busy,
  info,
  error,
  onChangeEmail,
  onSubmit,
  onBack,
}: {
  emailEnabled: boolean;
  email: string;
  busy: boolean;
  info: string;
  error: string;
  onChangeEmail: (val: string) => void;
  onSubmit: (e: FormEvent) => void;
  onBack: () => void;
}) {
  return (
    <>
      <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-info-soft text-info">
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      </div>
      <h1 className="mb-1.5 font-display text-[22px] font-bold tracking-tight">Xác minh email</h1>
      <p className="mb-5 text-sm leading-relaxed text-soft">
        Mở liên kết xác minh trong hộp thư của bạn để hoàn tất kích hoạt tài khoản.
      </p>
      {error && <Alert>{error}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}
      {emailEnabled && (
        <form onSubmit={onSubmit}>
          <Field
            id="verify-email"
            label="Email nhận liên kết xác minh"
            type="email"
            required
            value={email}
            onChange={(e) => onChangeEmail(e.target.value)}
          />
          <Button type="submit" variant="secondary" className="w-full" loading={busy}>
            {busy ? "Đang gửi…" : "Gửi lại email xác minh"}
          </Button>
        </form>
      )}
      <p className="mt-5 border-t border-line pt-4 text-center text-[13px] text-soft">
        <button
          type="button"
          className="cursor-pointer font-semibold text-accent hover:underline"
          onClick={onBack}
        >
          ← Quay lại đăng nhập
        </button>
      </p>
    </>
  );
}

export function PrimaryAuthView({
  setup,
  mode,
  config,
  name,
  email,
  password,
  busy,
  notice,
  info,
  error,
  onSwitchMode,
  onChangeName,
  onChangeEmail,
  onChangePassword,
  onSubmit,
  onGoogle,
}: {
  setup: boolean;
  mode: AuthMode;
  config: AuthConfig | null;
  name: string;
  email: string;
  password: string;
  busy: boolean;
  notice: string;
  info: string;
  error: string;
  onSwitchMode: (next: AuthMode) => void;
  onChangeName: (val: string) => void;
  onChangeEmail: (val: string) => void;
  onChangePassword: (val: string) => void;
  onSubmit: (e: FormEvent) => void;
  onGoogle: (credential: string) => void;
}) {
  return (
    <>
      {!setup && config?.registration_enabled && (mode === "login" || mode === "register") && (
        <div className="mb-6 grid grid-cols-2 rounded-xl border border-line bg-subtle p-1">
          <button
            type="button"
            onClick={() => onSwitchMode("login")}
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
              mode === "login" ? "bg-panel-solid text-ink shadow-xs" : "text-soft hover:text-ink"
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode("register")}
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
              mode === "register" ? "bg-panel-solid text-ink shadow-xs" : "text-soft hover:text-ink"
            }`}
          >
            Đăng ký
          </button>
        </div>
      )}

      <h1 className="mb-1.5 font-display text-[22px] font-bold tracking-tight">
        {setup ? "Thiết lập quản trị viên" : mode === "register" ? "Tạo tài khoản mới" : "Chào mừng trở lại"}
      </h1>
      <p className="mb-5 text-sm leading-relaxed text-soft">
        {setup
          ? "Hệ thống chưa có tài khoản nào. Tài khoản đầu tiên này sẽ giữ vai trò Quản trị viên."
          : mode === "register"
            ? "Tài khoản mới có vai trò Ứng viên (nộp & tự đối chiếu CV). Nếu là HR, bạn có thể xin quyền Nhà tuyển dụng sau."
            : "Đăng nhập để tiếp tục sàng lọc & đối chiếu CV với JD."}
      </p>

      {notice && <Alert kind="warn">{notice}</Alert>}
      {info && <Alert kind="ok">{info}</Alert>}

      <form onSubmit={onSubmit}>
        {(setup || mode === "register") && (
          <Field
            id="name"
            label="Họ tên"
            autoComplete="name"
            placeholder="Nguyễn Văn A"
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
          />
        )}
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="ban@congty.com"
          required
          value={email}
          onChange={(e) => onChangeEmail(e.target.value)}
        />
        <Field
          id="password"
          label="Mật khẩu"
          type="password"
          placeholder="••••••••"
          autoComplete={!setup && mode === "login" ? "current-password" : "new-password"}
          required
          value={password}
          onChange={(e) => onChangePassword(e.target.value)}
        />
        {!setup && mode === "login" && (
          <div className="-mt-2 mb-4 text-right">
            <button
              type="button"
              className="cursor-pointer text-xs font-semibold text-accent hover:underline"
              onClick={() => onSwitchMode("forgot")}
            >
              Quên mật khẩu?
            </button>
          </div>
        )}
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>
          {setup ? "Tạo tài khoản quản trị" : mode === "register" ? "Tạo tài khoản" : "Đăng nhập"}
        </Button>
      </form>

      {!setup && config?.google_client_id && (
        <GoogleButton
          clientId={config.google_client_id}
          text={mode === "register" ? "signup_with" : "signin_with"}
          onCredential={onGoogle}
        />
      )}

      {!setup && (
        <p className="mt-5 text-center text-[13px] text-soft">
          {mode === "login" && config?.registration_enabled && (
            <>
              Chưa có tài khoản?{" "}
              <button
                type="button"
                className="cursor-pointer font-semibold text-accent hover:underline"
                onClick={() => onSwitchMode("register")}
              >
                Đăng ký ngay
              </button>
            </>
          )}
          {mode === "register" && (
            <>
              Đã có tài khoản?{" "}
              <button
                type="button"
                className="cursor-pointer font-semibold text-accent hover:underline"
                onClick={() => onSwitchMode("login")}
              >
                Đăng nhập
              </button>
            </>
          )}
        </p>
      )}
    </>
  );
}

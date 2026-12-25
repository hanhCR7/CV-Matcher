"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { FullScreenSpinner, Spinner } from "@/components/ui";
import { Brand } from "@/components/Brand";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  ForgotPasswordView,
  OtpVerifyView,
  PendingVerifyView,
  PrimaryAuthView,
  ResetPasswordView,
  type AuthMode,
} from "@/components/auth/AuthStepViews";

export default function LoginPage() {
  return (
    <Suspense fallback={<FullScreenSpinner />}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const {
    user,
    config,
    loading,
    notice,
    login,
    register,
    setupAdmin,
    loginWithGoogle,
    resendLoginOtp,
    verifyLoginOtp,
    verifyEmail,
  } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const verifyToken = searchParams.get("verify");
  const resetToken = searchParams.get("reset");

  const [mode, setMode] = useState<AuthMode>(() => (resetToken ? "reset" : "login"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpToken, setOtpToken] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(!!verifyToken);
  const verifiedRef = useRef(false);

  // Đã đăng nhập thì rời trang này; trang gốc sẽ điều hướng theo vai trò.
  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  // Tự động xác minh email khi mở link ?verify=<token> (đăng ký lần đầu -> vào thẳng ứng dụng).
  useEffect(() => {
    if (!verifyToken || verifiedRef.current) return;
    verifiedRef.current = true;
    verifyEmail(verifyToken)
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Không xác minh được email.");
        setMode("pending_verify");
      })
      .finally(() => setVerifying(false));
  }, [verifyToken, verifyEmail]);

  const onGoogle = useCallback(
    async (credential: string) => {
      setError("");
      setInfo("");
      try {
        await loginWithGoogle(credential);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Đăng nhập Google thất bại.");
      }
    },
    [loginWithGoogle],
  );

  if (loading || user) return <FullScreenSpinner />;

  if (verifying) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="glass-card rounded-2xl px-6 py-5">
          <Spinner label="Đang xác minh địa chỉ email của bạn…" />
        </div>
      </main>
    );
  }

  const setup = !!config?.setup_required;

  function switchMode(next: AuthMode) {
    setMode(next);
    setError("");
    setInfo("");
    if (next !== "otp_2fa") {
      setOtpToken(null);
      setOtpCode("");
    }
  }

  async function onSubmitAuth(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (setup) {
        await setupAdmin(email.trim(), name.trim(), password);
      } else if (mode === "register") {
        const res = await register(email.trim(), name.trim(), password);
        if (res.verificationRequired) {
          setBusy(false);
          setMode("pending_verify");
          setInfo(
            `Chúng tôi đã gửi liên kết xác minh tới ${email.trim()}. Hãy mở email để kích hoạt và vào thẳng ứng dụng.`,
          );
        }
      } else {
        const res = await login(email.trim(), password);
        if (res.otpToken) {
          setOtpToken(res.otpToken);
          setOtpCode("");
          setMode("otp_2fa");
          setInfo(`Mã xác thực OTP (6 chữ số) đã được gửi tới ${email.trim()}.`);
          setBusy(false);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Có lỗi xảy ra.";
      setError(msg);
      if (msg.toLowerCase().includes("chưa xác minh email")) {
        setMode("pending_verify");
      }
      setBusy(false);
    }
  }

  async function onVerify2faOtp(e: FormEvent) {
    e.preventDefault();
    if (!otpToken) return;
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await verifyLoginOtp(otpToken, otpCode.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mã OTP không hợp lệ.");
      setBusy(false);
    }
  }

  async function onResend2faOtp() {
    if (!otpToken) return;
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await resendLoginOtp(otpToken);
      setOtpCode("");
      setInfo(`Đã gửi mã OTP mới tới ${email.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi lại được mã OTP.");
    } finally {
      setBusy(false);
    }
  }

  async function onResendVerification(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await api("/auth/resend-verification", { method: "POST", json: { email: email.trim() } });
      setInfo(`Đã gửi lại email xác minh tới ${email.trim()} (nếu tài khoản tồn tại và chưa xác minh).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi lại được email.");
    } finally {
      setBusy(false);
    }
  }

  async function onForgotPassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await api("/auth/forgot-password", { method: "POST", json: { email: email.trim() } });
      setInfo("Nếu email này đã có tài khoản, liên kết đặt lại mật khẩu đã được gửi vào hộp thư của bạn.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi được email đặt lại mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  async function onResetPassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (password !== confirmPassword) {
      setError("Mật khẩu mới và xác nhận mật khẩu không khớp.");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/reset-password", {
        method: "POST",
        json: { token: resetToken ?? "", new_password: password },
      });
      setPassword("");
      setConfirmPassword("");
      router.replace("/login");
      setMode("login");
      setInfo("Đã đặt lại mật khẩu thành công. Hãy đăng nhập bằng mật khẩu mới.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đặt lại được mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen grid-cols-1 lg:grid-cols-[1.08fr_0.92fr]">
      {/* Cột trái (Desktop): Editorial Showcase minh họa giá trị đối chiếu AI */}
      <section
        aria-label="Giới thiệu CV Matcher"
        className="relative hidden flex-col justify-between border-r border-line bg-subtle/55 p-10 lg:flex xl:p-14"
      >
        <div>
          <Brand sub="Đối chiếu CV & JD thông minh bằng AI" />
        </div>

        <div className="my-10 max-w-lg animate-fade-up">
          <p className="text-xs font-semibold tracking-wide text-soft uppercase">
            Hệ thống đối chiếu CV – JD
          </p>

          <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-ink xl:text-[34px]">
            Phân tích mức độ phù hợp hồ sơ với mô tả công việc
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-soft">
            Hỗ trợ đọc PDF, DOCX và ảnh scan OCR, kết hợp tìm kiếm ngữ nghĩa và LLM để xếp hạng ứng viên theo kỹ năng bắt buộc và gợi ý câu hỏi phỏng vấn.
          </p>

          {/* Thẻ minh họa kết quả đối chiếu mẫu */}
          <div className="surface-card mt-7 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-positive/25 bg-positive-soft font-display text-base font-bold tabular-nums text-positive">
                  92
                </div>
                <div>
                  <div className="text-sm font-bold text-ink">Nguyễn Minh Anh</div>
                  <div className="text-xs text-soft">Senior Python Backend · 5 năm KN</div>
                </div>
              </div>
              <span className="inline-flex items-center rounded-[6px] border border-positive/25 bg-positive-soft px-2 py-0.5 text-xs font-semibold text-positive">
                Rất phù hợp
              </span>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-soft">Độ phủ kỹ năng bắt buộc</span>
                <span className="font-semibold tabular-nums text-ink">3/4 kỹ năng</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-subtle">
                <div className="h-full w-3/4 rounded-full bg-positive" />
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap gap-1.5">
              {["Python", "FastAPI", "PostgreSQL"].map((sk) => (
                <span
                  key={sk}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-positive/25 bg-positive-soft px-2 py-0.5 text-xs font-medium text-positive"
                >
                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  {sk}
                </span>
              ))}
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-danger/30 bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
                <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
                Kubernetes
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-line pt-5 text-xs text-soft">
          <div>
            <div className="font-semibold text-ink">Lọc hàng loạt</div>
            <div className="mt-0.5">Tải nhiều CV nền, tự xếp hạng</div>
          </div>
          <div>
            <div className="font-semibold text-ink">Minh bạch AI</div>
            <div className="mt-0.5">Chỉnh trọng số & so sánh cạnh nhau</div>
          </div>
          <div>
            <div className="font-semibold text-ink">Phỏng vấn sâu</div>
            <div className="mt-0.5">Sinh câu hỏi đúng điểm thiếu</div>
          </div>
        </div>
      </section>

      {/* Cột phải: Khung xác thực phẳng, gọn gàng */}
      <section className="relative flex flex-col items-center justify-center bg-panel px-4 py-12 sm:px-8">
        <div className="fixed top-4 right-4 z-20">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-108 animate-fade-up">
          <div className="mb-6 flex justify-center lg:hidden">
            <Brand sub="Đối chiếu CV & JD thông minh bằng AI" />
          </div>

          <div className="surface-card rounded-2xl p-6 sm:p-8">
            {!setup && mode === "otp_2fa" ? (
              <OtpVerifyView
                email={email}
                otpCode={otpCode}
                busy={busy}
                info={info}
                error={error}
                onChangeOtp={setOtpCode}
                onSubmit={onVerify2faOtp}
                onResend={onResend2faOtp}
                onBack={() => switchMode("login")}
              />
            ) : !setup && mode === "forgot" ? (
              <ForgotPasswordView
                emailEnabled={!!config?.email_enabled}
                email={email}
                busy={busy}
                info={info}
                error={error}
                onChangeEmail={setEmail}
                onSubmit={onForgotPassword}
                onBack={() => switchMode("login")}
              />
            ) : !setup && mode === "reset" ? (
              <ResetPasswordView
                password={password}
                confirmPassword={confirmPassword}
                busy={busy}
                error={error}
                onChangePassword={setPassword}
                onChangeConfirmPassword={setConfirmPassword}
                onSubmit={onResetPassword}
                onBack={() => {
                  router.replace("/login");
                  switchMode("login");
                }}
              />
            ) : !setup && mode === "pending_verify" ? (
              <PendingVerifyView
                emailEnabled={!!config?.email_enabled}
                email={email}
                busy={busy}
                info={info}
                error={error}
                onChangeEmail={setEmail}
                onSubmit={onResendVerification}
                onBack={() => switchMode("login")}
              />
            ) : (
              <PrimaryAuthView
                setup={setup}
                mode={mode}
                config={config}
                name={name}
                email={email}
                password={password}
                busy={busy}
                notice={notice ?? ""}
                info={info}
                error={error}
                onSwitchMode={switchMode}
                onChangeName={setName}
                onChangeEmail={setEmail}
                onChangePassword={setPassword}
                onSubmit={onSubmitAuth}
                onGoogle={onGoogle}
              />
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

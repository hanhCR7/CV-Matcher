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
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-32 h-96 w-96 rounded-full bg-accent/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-32 -bottom-32 h-96 w-96 rounded-full bg-info/10 blur-3xl"
      />

      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle />
      </div>

      <div className="relative z-10 w-full max-w-108 animate-fade-up">
        <div className="mb-6 flex justify-center">
          <Brand sub="Đối chiếu CV & JD thông minh bằng AI" />
        </div>

        <div className="glass-panel rounded-3xl border p-7 sm:p-8">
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
    </main>
  );
}

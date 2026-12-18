"use client";

import { useCallback, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { ROLE_LABEL, useAuth } from "@/lib/auth";
import { errorMessage, formatDate } from "@/lib/jobs";
import type { User } from "@/lib/types";
import { Alert, Button, Field } from "@/components/ui";
import { Card, Chip } from "@/components/jobs/bits";
import { GoogleButton } from "@/components/GoogleButton";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function AccountPage() {
  const { user, config, setUser, requestRecruiter } = useAuth();
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwOk, setPwOk] = useState("");

  const [googleError, setGoogleError] = useState("");
  const [googleOk, setGoogleOk] = useState("");

  const onGoogleLink = useCallback(
    async (credential: string) => {
      setGoogleError("");
      setGoogleOk("");
      try {
        const updated = await api<User>("/auth/google/link", { method: "POST", json: { credential } });
        setUser(updated);
        setGoogleOk("Đã gắn tài khoản Google thành công. Lần sau bạn có thể đăng nhập bằng Google.");
      } catch (err) {
        setGoogleError(errorMessage(err));
      }
    },
    [setUser],
  );

  if (!user) return null;

  const initial = (user.name || user.email || "U").trim().charAt(0).toUpperCase();

  async function onRequestRecruiter() {
    setReqBusy(true);
    setReqError("");
    try {
      await requestRecruiter();
    } catch (err) {
      setReqError(errorMessage(err));
    } finally {
      setReqBusy(false);
    }
  }

  async function onChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwError("");
    setPwOk("");
    if (newPassword !== confirmPassword) {
      setPwError("Mật khẩu mới và xác nhận mật khẩu không khớp.");
      return;
    }
    setPwBusy(true);
    try {
      // Backend thu hồi mọi token cũ khi đổi mật khẩu và tự đặt lại cookie phiên mới cho phiên hiện tại.
      await api("/auth/change-password", {
        method: "POST",
        json: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwOk("Đã đổi mật khẩu thành công. Các thiết bị khác đang đăng nhập sẽ bị đăng xuất.");
    } catch (err) {
      setPwError(errorMessage(err));
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div data-testid="account-page" className="mx-auto max-w-3xl animate-fade-up">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-[28px]">Tài khoản của tôi</h1>
          <p className="mt-1.5 text-sm text-soft">Quản lý hồ sơ cá nhân, quyền truy cập, mật khẩu và giao diện.</p>
        </div>
        <ThemeToggle />
      </div>

      <div className="mt-6 flex flex-col gap-6">
        {/* Profile Summary Card */}
        <Card>
          <div className="flex flex-wrap items-center gap-4 border-b border-line pb-5">
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-accent to-info font-display text-xl font-bold text-white shadow-sm"
            >
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-ink">{user.name}</h2>
                <Chip tone={user.role === "admin" ? "danger" : user.role === "recruiter" ? "accent" : "info"}>
                  {ROLE_LABEL[user.role]}
                </Chip>
              </div>
              <div className="mt-0.5 break-all text-sm text-soft">{user.email}</div>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-1 gap-y-3 text-sm sm:grid-cols-[160px_1fr]">
            <dt className="text-soft">Họ tên hiển thị</dt>
            <dd className="font-semibold text-ink">{user.name}</dd>
            <dt className="text-soft">Địa chỉ Email</dt>
            <dd className="break-all">{user.email}</dd>
            <dt className="text-soft">Trạng thái tài khoản</dt>
            <dd>
              {user.is_active ? <Chip tone="accent">Đang hoạt động</Chip> : <Chip tone="danger">Đã khóa</Chip>}
            </dd>
            <dt className="text-soft">Ngày tham gia</dt>
            <dd className="tabular-nums">{formatDate(user.created_at)}</dd>
          </dl>

          {user.role === "viewer" && (
            <div className="mt-6 border-t border-line pt-5">
              {user.recruiter_requested_at ? (
                <Alert kind="info" className="mb-0">
                  Yêu cầu cấp quyền <b>Nhà tuyển dụng</b> của bạn đang chờ quản trị viên xét duyệt.
                </Alert>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-subtle/50 p-4">
                  <div>
                    <div className="text-sm font-semibold text-ink">Nâng cấp lên Nhà tuyển dụng</div>
                    <p className="mt-0.5 text-xs text-soft">
                      Cho phép đăng vị trí JD mới, tải lên hàng loạt CV và xem bảng xếp hạng ứng viên.
                    </p>
                  </div>
                  <Button variant="secondary" small onClick={onRequestRecruiter} loading={reqBusy}>
                    Xin quyền nhà tuyển dụng
                  </Button>
                </div>
              )}
              {reqError && <Alert className="mt-3 mb-0">{reqError}</Alert>}
            </div>
          )}
        </Card>

        {/* Change Password Card */}
        <Card>
          <h2 className="font-display text-lg font-bold">Đổi mật khẩu</h2>
          <p className="mt-1 text-xs leading-relaxed text-soft">
            Nếu bạn đăng nhập lần đầu bằng Google và chưa đặt mật khẩu, hãy nhờ quản trị viên đặt mật khẩu khởi tạo cho tài khoản.
          </p>
          <form onSubmit={onChangePassword} className="mt-5 max-w-md">
            {pwError && <Alert>{pwError}</Alert>}
            {pwOk && <Alert kind="ok">{pwOk}</Alert>}
            <Field
              id="pw-current"
              label="Mật khẩu hiện tại"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Field
              id="pw-new"
              label="Mật khẩu mới"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={6}
              required
            />
            <Field
              id="pw-confirm"
              label="Xác nhận mật khẩu mới"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={6}
              required
            />
            <Button type="submit" loading={pwBusy}>
              {pwBusy ? "Đang cập nhật…" : "Đổi mật khẩu"}
            </Button>
          </form>
        </Card>

        {/* Google Link Card */}
        {config?.google_client_id && (
          <Card>
            <h2 className="font-display text-lg font-bold">Liên kết tài khoản Google</h2>
            <p className="mt-1 text-sm leading-relaxed text-soft">
              Gắn tài khoản Google có cùng địa chỉ email (<b className="text-ink">{user.email}</b>) để đăng nhập một chạm ở những lần sau.
            </p>
            <div className="mt-5">
              {googleError && <Alert>{googleError}</Alert>}
              {googleOk && <Alert kind="ok">{googleOk}</Alert>}
              <div className="max-w-sm">
                <GoogleButton
                  clientId={config.google_client_id}
                  text="continue_with"
                  showDivider={false}
                  onCredential={onGoogleLink}
                />
              </div>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

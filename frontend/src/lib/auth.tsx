"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, clearLegacyToken, hasSession, setUnauthorizedHandler } from "./api";
import type { AuthConfig, LoginResponse, RegisterResponse, Role, TokenResponse, User } from "./types";

interface AuthContextValue {
  user: User | null;
  config: AuthConfig | null;
  /** true cho đến khi biết chắc người dùng đã đăng nhập hay chưa */
  loading: boolean;
  /** thông báo hiện ở màn hình đăng nhập (ví dụ: phiên đã hết hạn) */
  notice: string;
  login: (email: string, password: string) => Promise<{ otpToken: string | null }>;
  register: (email: string, name: string, password: string) => Promise<{ verificationRequired: boolean }>;
  setupAdmin: (email: string, name: string, password: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  resendLoginOtp: (otpToken: string) => Promise<void>;
  verifyLoginOtp: (otpToken: string, code: string) => Promise<void>;
  verifyEmail: (token: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  requestRecruiter: () => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  const refreshConfig = useCallback(async () => {
    try {
      setConfig(await api<AuthConfig>("/auth/config"));
    } catch {
      /* giữ cấu hình cũ */
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!hasSession()) return;
    try {
      setUser(await api<User>("/auth/me"));
    } catch {
      /* 401 đã được xử lý bởi handler bên dưới */
    }
  }, []);

  // Token hết hạn / tài khoản bị khóa ở bất kỳ lời gọi API nào => về trạng thái chưa đăng nhập.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setNotice("Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.");
      refreshConfig();
    });
    return () => setUnauthorizedHandler(null);
  }, [refreshConfig]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refreshConfig();
      clearLegacyToken(); // token cũ từng lưu ở localStorage (trước khi chuyển sang cookie HttpOnly)
      if (hasSession()) await refreshUser();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshConfig, refreshUser]);

  // Admin duyệt quyền hoặc đổi vai trò ở nơi khác: cập nhật khi người dùng quay lại tab.
  useEffect(() => {
    const onFocus = () => {
      if (hasSession()) refreshUser();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshUser]);

  // Token nằm trong cookie HttpOnly do backend đặt, nên chỉ cần lưu thông tin người dùng.
  const finish = useCallback((res: TokenResponse) => {
    setUser(res.user);
    setNotice("");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      config,
      loading,
      notice,
      login: async (email, password) => {
        const res = await api<LoginResponse>("/auth/login", { method: "POST", json: { email, password } });
        if (res.otp_required && res.otp_token) {
          return { otpToken: res.otp_token };
        }
        if (res.user) {
          finish({ access_token: res.access_token ?? "", token_type: res.token_type, user: res.user });
        }
        return { otpToken: null };
      },
      register: async (email, name, password) => {
        const res = await api<RegisterResponse>("/auth/register", { method: "POST", json: { email, name, password } });
        if (res.verification_required) {
          return { verificationRequired: true };
        }
        finish({ access_token: res.access_token ?? "", token_type: res.token_type, user: res.user });
        return { verificationRequired: false };
      },
      setupAdmin: async (email, name, password) => {
        finish(await api<TokenResponse>("/auth/setup", { method: "POST", json: { email, name, password } }));
        await refreshConfig();
      },
      loginWithGoogle: async (credential) =>
        finish(await api<TokenResponse>("/auth/google", { method: "POST", json: { credential } })),
      resendLoginOtp: async (otpToken) => {
        await api("/auth/otp/resend", { method: "POST", json: { otp_token: otpToken } });
      },
      verifyLoginOtp: async (otpToken, code) =>
        finish(await api<TokenResponse>("/auth/otp/verify", { method: "POST", json: { otp_token: otpToken, code } })),
      verifyEmail: async (token) =>
        finish(await api<TokenResponse>("/auth/verify-email", { method: "POST", json: { token } })),
      logout: () => {
        setUser(null);
        setNotice("");
        // Backend xóa cookie phiên; xong mới làm mới cấu hình đăng nhập.
        api("/auth/logout", { method: "POST" })
          .catch(() => {})
          .finally(() => refreshConfig());
      },
      refreshUser,
      refreshConfig,
      requestRecruiter: async () => setUser(await api<User>("/auth/request-recruiter", { method: "POST" })),
      setUser,
    }),
    [user, config, loading, notice, finish, refreshUser, refreshConfig],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải được dùng bên trong <AuthProvider>");
  return ctx;
}

// ---- Quy tắc phân quyền trên giao diện (server mới là nơi quyết định thật sự) ----
export function canCreateJob(user: User | null): boolean {
  return !!user && (user.role === "admin" || user.role === "recruiter");
}

/** Mọi tài khoản đã đăng nhập đều được tải CV lên một vị trí. */
export function canUploadCv(user: User | null): boolean {
  return !!user;
}

export function canModifyJob(user: User | null, job: { owner_id: string | null } | undefined | null): boolean {
  if (!user || !job) return false;
  return user.role === "admin" || (user.role === "recruiter" && job.owner_id === user.id);
}

export function canModifyCandidate(
  user: User | null,
  job: { owner_id: string | null } | undefined | null,
  candidate: { owner_id: string | null } | undefined | null,
): boolean {
  if (!user || !candidate) return false;
  return canModifyJob(user, job) || (candidate.owner_id !== null && candidate.owner_id === user.id);
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Quản trị viên",
  recruiter: "Nhà tuyển dụng",
  viewer: "Ứng viên",
};
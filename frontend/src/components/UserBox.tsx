"use client";

import { useState } from "react";
import { ROLE_LABEL, useAuth } from "@/lib/auth";
import { signOutGoogle } from "./GoogleButton";
import { ThemeToggle } from "./ThemeToggle";
import { Button, ButtonLink } from "./ui";

const ROLE_BADGE = {
  admin: "border-danger/30 bg-danger-soft text-danger",
  recruiter: "border-accent/25 bg-accent-soft text-accent",
  viewer: "border-line bg-subtle text-soft",
} as const;

export function UserBox() {
  const { user, logout, requestRecruiter } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!user) return null;

  const initial = (user.name || user.email || "U").trim().charAt(0).toUpperCase();

  async function onRequest() {
    setBusy(true);
    setError("");
    try {
      await requestRecruiter();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[12px] border border-line bg-subtle/55 p-3">
      <div className="flex items-start gap-2.5">
        <div
          aria-hidden="true"
          className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-[8px] border border-accent/20 bg-accent-soft font-display text-sm font-bold text-accent"
        >
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">{user.name}</div>
          <div className="truncate text-xs text-soft">{user.email}</div>
          <span
            className={`mt-1.5 inline-flex items-center rounded-[6px] border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${ROLE_BADGE[user.role]}`}
          >
            {ROLE_LABEL[user.role]}
          </span>
        </div>
      </div>

      {user.role === "viewer" &&
        (user.recruiter_requested_at ? (
          <p className="mt-2.5 rounded-[8px] border border-amber/25 bg-amber-soft px-2.5 py-1.5 text-xs text-amber">
            Yêu cầu quyền nhà tuyển dụng đang chờ duyệt.
          </p>
        ) : (
          <Button variant="secondary" small className="mt-2.5 w-full" onClick={onRequest} loading={busy}>
            Xin quyền nhà tuyển dụng
          </Button>
        ))}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
        <ButtonLink href="/account" variant="secondary" small className="flex-1">
          Tài khoản
        </ButtonLink>
        <ThemeToggle iconOnly />
        <Button
          variant="secondary"
          small
          title="Đăng xuất"
          onClick={() => {
            signOutGoogle();
            logout();
          }}
        >
          Đăng xuất
        </Button>
      </div>
    </div>
  );
}

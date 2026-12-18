"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useGuard } from "@/lib/useGuard";
import { canCreateJob, useAuth } from "@/lib/auth";
import { FullScreenSpinner } from "@/components/ui";
import { Brand } from "@/components/Brand";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserBox } from "@/components/UserBox";

function NavLink({
  href,
  active,
  icon,
  badge,
  badgeTone = "neutral",
  onClick,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  badge?: string | number;
  badgeTone?: "neutral" | "amber";
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`group relative flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-sm transition-colors duration-200 ${
        active
          ? "bg-accent-soft font-semibold text-accent"
          : "font-medium text-soft hover:bg-subtle hover:text-ink"
      }`}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 left-0 w-0.75 rounded-r-full bg-accent"
        />
      )}
      <span className="flex min-w-0 items-center gap-2.5">
        <span className={`shrink-0 transition-colors ${active ? "text-accent" : "text-muted group-hover:text-ink"}`}>
          {icon}
        </span>
        <span className="truncate">{children}</span>
      </span>
      {badge !== undefined && (
        <span
          className={`shrink-0 rounded-full border px-1.75 py-0.25 text-[11px] font-bold tabular-nums leading-tight ${
            badgeTone === "amber"
              ? "border-amber/30 bg-amber-soft text-amber"
              : "border-line bg-subtle text-soft"
          }`}
        >
          {badge}
        </span>
      )}
    </Link>
  );
}

// Khu dành cho người dùng (xem / tuyển dụng / tài khoản). Cần đăng nhập.
export default function AppLayout({ children }: { children: ReactNode }) {
  const { ready } = useGuard();
  const { user } = useAuth();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  if (!ready) return <FullScreenSpinner />;

  const closeDrawer = () => setDrawerOpen(false);

  const navItems = (
    <nav className="flex flex-col gap-1" aria-label="Điều hướng chính">
      <div className="mb-1 px-2.5 text-[11px] font-semibold text-muted">Không gian tuyển dụng</div>
      <NavLink
        href="/jobs"
        onClick={closeDrawer}
        active={pathname === "/jobs" || (pathname.startsWith("/jobs/") && pathname !== "/jobs/new")}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="7" height="9" x="3" y="3" rx="1.5" />
            <rect width="7" height="5" x="14" y="3" rx="1.5" />
            <rect width="7" height="9" x="14" y="12" rx="1.5" />
            <rect width="7" height="5" x="3" y="16" rx="1.5" />
          </svg>
        }
      >
        {canCreateJob(user) ? "Tổng quan & Vị trí" : "Vị trí tuyển dụng"}
      </NavLink>
      {canCreateJob(user) && (
        <NavLink
          href="/jobs/new"
          onClick={closeDrawer}
          active={pathname === "/jobs/new"}
          icon={
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 12h8" />
              <path d="M12 8v8" />
            </svg>
          }
        >
          Tạo vị trí JD mới
        </NavLink>
      )}
      <NavLink
        href="/account"
        onClick={closeDrawer}
        active={pathname === "/account"}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4.5" />
            <path d="M20 21a8 8 0 0 0-16 0" />
          </svg>
        }
      >
        Tài khoản của tôi
      </NavLink>
      {user?.role === "admin" && (
        <>
          <div className="my-2 border-t border-line" />
          <div className="mb-1 px-2.5 text-[11px] font-semibold text-muted">Quản trị hệ thống</div>
          <NavLink
            href="/admin"
            onClick={closeDrawer}
            active={false}
            icon={
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
              </svg>
            }
          >
            Khu quản trị Admin
          </NavLink>
        </>
      )}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Thanh đầu trang Mobile: dùng kính mờ vì nội dung thật sự trôi bên dưới khi cuộn */}
      <header className="overlay-glass sticky top-0 z-30 flex items-center justify-between border-b px-4 py-2.5 md:hidden">
        <Brand compact sub="Đối chiếu CV & JD" />
        <div className="flex items-center gap-2">
          <ThemeToggle iconOnly />
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-[10px] border border-line bg-field text-ink transition-colors hover:bg-subtle"
          >
            <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {drawerOpen ? (
                <>
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </>
              ) : (
                <>
                  <line x1="4" x2="20" y1="6" y2="6" />
                  <line x1="4" x2="20" y1="12" y2="12" />
                  <line x1="4" x2="20" y1="18" y2="18" />
                </>
              )}
            </svg>
          </button>
        </div>
      </header>

      {/* Ngăn kéo trượt Mobile: nổi trên trang nên dùng kính mờ & lớp nền mờ nhẹ */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[3px]"
            onClick={closeDrawer}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col gap-5 border-r border-line bg-panel p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <Brand compact sub="Đối chiếu CV & JD" />
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Đóng menu"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-soft transition-colors hover:bg-subtle hover:text-ink"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
            {navItems}
            <div className="flex-1" />
            <UserBox />
          </aside>
        </div>
      )}

      {/* Sidebar Desktop: bề mặt đặc cố định bên trái, không dùng kính mờ thừa */}
      <aside className="hidden shrink-0 flex-col gap-6 border-r border-line bg-panel p-5 md:sticky md:top-0 md:flex md:h-screen md:w-64">
        <Brand sub="Đối chiếu hồ sơ tuyển dụng" />
        {navItems}
        <div className="flex-1" />
        <UserBox />
      </aside>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 md:px-9 md:py-8">{children}</main>

      {/* Thanh điều hướng đáy kính mờ trên Mobile: thao tác nhanh bằng 1 tay */}
      <nav
        aria-label="Điều hướng nhanh trên di động"
        className="overlay-glass fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t px-2 pt-1.5 pb-2.5 md:hidden"
      >
        <Link
          href="/jobs"
          className={`flex flex-col items-center gap-0.5 rounded-[8px] px-3 py-1 text-[10.5px] font-semibold transition-colors ${
            pathname === "/jobs" || (pathname.startsWith("/jobs/") && pathname !== "/jobs/new")
              ? "text-accent"
              : "text-soft hover:text-ink"
          }`}
        >
          <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="7" height="9" x="3" y="3" rx="1.5" />
            <rect width="7" height="5" x="14" y="3" rx="1.5" />
            <rect width="7" height="9" x="14" y="12" rx="1.5" />
            <rect width="7" height="5" x="3" y="16" rx="1.5" />
          </svg>
          <span>{canCreateJob(user) ? "Dashboard" : "Vị trí"}</span>
        </Link>

        {canCreateJob(user) && (
          <Link
            href="/jobs/new"
            className={`flex flex-col items-center gap-0.5 rounded-[8px] px-3 py-1 text-[10.5px] font-semibold transition-colors ${
              pathname === "/jobs/new" ? "text-accent" : "text-soft hover:text-ink"
            }`}
          >
            <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 12h8" />
              <path d="M12 8v8" />
            </svg>
            <span>Tạo JD</span>
          </Link>
        )}

        <Link
          href="/account"
          className={`flex flex-col items-center gap-0.5 rounded-[8px] px-3 py-1 text-[10.5px] font-semibold transition-colors ${
            pathname === "/account" ? "text-accent" : "text-soft hover:text-ink"
          }`}
        >
          <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4.5" />
            <path d="M20 21a8 8 0 0 0-16 0" />
          </svg>
          <span>Tài khoản</span>
        </Link>

        {user?.role === "admin" && (
          <Link
            href="/admin"
            className="flex flex-col items-center gap-0.5 rounded-[8px] px-3 py-1 text-[10.5px] font-semibold text-soft transition-colors hover:text-ink"
          >
            <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
            </svg>
            <span>Quản trị</span>
          </Link>
        )}
      </nav>
    </div>
  );
}

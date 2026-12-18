"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useGuard } from "@/lib/useGuard";
import { FullScreenSpinner } from "@/components/ui";
import { Brand } from "@/components/Brand";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserBox } from "@/components/UserBox";

function AdminNavLink({
  href,
  active,
  icon,
  onClick,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`group relative flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors duration-200 ${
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
      <span className={`shrink-0 transition-colors ${active ? "text-accent" : "text-muted group-hover:text-ink"}`}>
        {icon}
      </span>
      <span>{children}</span>
    </Link>
  );
}

// Khu quản trị: giao diện riêng, chỉ admin vào được.
export default function AdminLayout({ children }: { children: ReactNode }) {
  const { ready } = useGuard({ admin: true });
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
    <nav className="flex flex-col gap-1" aria-label="Điều hướng quản trị">
      <AdminNavLink
        href="/admin"
        onClick={closeDrawer}
        active={pathname === "/admin"}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect width="7" height="9" x="3" y="3" rx="1" />
            <rect width="7" height="5" x="14" y="3" rx="1" />
            <rect width="7" height="9" x="14" y="12" rx="1" />
            <rect width="7" height="5" x="3" y="16" rx="1" />
          </svg>
        }
      >
        Tổng quan
      </AdminNavLink>
      <AdminNavLink
        href="/admin/users"
        onClick={closeDrawer}
        active={pathname.startsWith("/admin/users")}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        }
      >
        Quản lý người dùng
      </AdminNavLink>
      <AdminNavLink
        href="/admin/jobs"
        onClick={closeDrawer}
        active={pathname.startsWith("/admin/jobs")}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect width="20" height="14" x="2" y="7" rx="2" ry="2" />
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          </svg>
        }
      >
        Tất cả vị trí
      </AdminNavLink>
      <AdminNavLink
        href="/admin/audit"
        onClick={closeDrawer}
        active={pathname.startsWith("/admin/audit")}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
        }
      >
        Nhật ký hoạt động
      </AdminNavLink>
      <div className="my-2 border-t border-line" />
      <AdminNavLink
        href="/jobs"
        onClick={closeDrawer}
        active={false}
        icon={
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        }
      >
        Về khu tuyển dụng
      </AdminNavLink>
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Mobile Sticky Topbar */}
      <header className="overlay-glass sticky top-0 z-30 flex items-center justify-between border-b px-4 py-2.5 md:hidden">
        <div className="flex items-center gap-2.5">
          <Brand compact />
          <span className="rounded-[6px] border border-danger/25 bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger">
            Quản trị
          </span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle iconOnly />
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-expanded={drawerOpen}
            aria-label="Mở menu quản trị"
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

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true" aria-label="Menu quản trị">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[3px]" onClick={closeDrawer} />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col gap-5 border-r border-line bg-panel p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brand compact />
                <span className="rounded-[6px] border border-danger/25 bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger">
                  Quản trị
                </span>
              </div>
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

      {/* Desktop Editorial Sidebar */}
      <aside className="hidden shrink-0 flex-col gap-6 border-r border-line bg-panel p-5 md:sticky md:top-0 md:flex md:h-screen md:w-64">
        <div>
          <Brand sub="Hệ thống quản trị" />
          <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-[6px] border border-danger/25 bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger">
            <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
            <span>Khu quản trị Admin</span>
          </span>
        </div>
        {navItems}
        <div className="flex-1" />
        <UserBox />
      </aside>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 md:px-9 md:py-8">{children}</main>

      {/* Mobile Bottom Glass Navigation Bar */}
      <nav
        aria-label="Điều hướng quản trị nhanh trên di động"
        className="overlay-glass fixed right-0 bottom-0 left-0 z-30 grid grid-cols-5 border-t px-1 pt-1.5 pb-2.5 md:hidden"
      >
        <Link
          href="/admin"
          className={`flex flex-col items-center gap-0.5 rounded-[8px] py-1 text-[10px] font-semibold transition-colors ${
            pathname === "/admin" ? "text-accent" : "text-soft hover:text-ink"
          }`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="7" height="9" x="3" y="3" rx="1" />
            <rect width="7" height="5" x="14" y="3" rx="1" />
            <rect width="7" height="9" x="14" y="12" rx="1" />
            <rect width="7" height="5" x="3" y="16" rx="1" />
          </svg>
          <span>Tổng quan</span>
        </Link>
        <Link
          href="/admin/users"
          className={`flex flex-col items-center gap-0.5 rounded-[8px] py-1 text-[10px] font-semibold transition-colors ${
            pathname.startsWith("/admin/users") ? "text-accent" : "text-soft hover:text-ink"
          }`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
          </svg>
          <span>Người dùng</span>
        </Link>
        <Link
          href="/admin/jobs"
          className={`flex flex-col items-center gap-0.5 rounded-[8px] py-1 text-[10px] font-semibold transition-colors ${
            pathname.startsWith("/admin/jobs") ? "text-accent" : "text-soft hover:text-ink"
          }`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="20" height="14" x="2" y="7" rx="2" ry="2" />
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          </svg>
          <span>Tất cả JD</span>
        </Link>
        <Link
          href="/admin/audit"
          className={`flex flex-col items-center gap-0.5 rounded-[8px] py-1 text-[10px] font-semibold transition-colors ${
            pathname.startsWith("/admin/audit") ? "text-accent" : "text-soft hover:text-ink"
          }`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          <span>Nhật ký</span>
        </Link>
        <Link
          href="/jobs"
          className="flex flex-col items-center gap-0.5 rounded-[8px] py-1 text-[10px] font-semibold text-soft transition-colors hover:text-ink"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span>Tuyển dụng</span>
        </Link>
      </nav>
    </div>
  );
}

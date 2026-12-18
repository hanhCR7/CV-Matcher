"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth";

/**
 * Chặn trang cần đăng nhập ở phía giao diện:
 *  - chưa đăng nhập  => chuyển về /login
 *  - { admin: true } mà không phải admin => chuyển về /jobs
 * Trả về ready = true khi được phép hiển thị nội dung. (Server vẫn tự kiểm tra quyền ở mọi API.)
 */
export function useGuard(opts: { admin?: boolean } = {}): { ready: boolean } {
  const { user, loading } = useAuth();
  const router = useRouter();
  const needAdmin = !!opts.admin;

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (needAdmin && user.role !== "admin") router.replace("/jobs");
  }, [loading, user, needAdmin, router]);

  return { ready: !loading && !!user && (!needAdmin || user.role === "admin") };
}
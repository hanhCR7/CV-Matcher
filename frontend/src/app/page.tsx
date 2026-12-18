"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { FullScreenSpinner } from "@/components/ui";

// Trang gốc chỉ để điều hướng: chưa đăng nhập -> /login, admin -> /admin, còn lại -> /jobs.
export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(!user ? "/login" : user.role === "admin" ? "/admin" : "/jobs");
  }, [loading, user, router]);

  return <FullScreenSpinner />;
}
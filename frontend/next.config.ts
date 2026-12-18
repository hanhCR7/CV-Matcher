import type { NextConfig } from "next";

// Địa chỉ FastAPI. Trình duyệt chỉ nói chuyện với Next.js (cùng origin), Next.js chuyển
// mọi yêu cầu /api/* sang FastAPI nên không cần cấu hình CORS.
const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  // Xuất gói standalone gọn nhẹ cho Docker runner (không cần copy nguyên node_modules).
  output: "standalone",
  // Cho Turbopack xử lý Tailwind trong file .css (do create-next-app tạo sẵn).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },
};

export default nextConfig;

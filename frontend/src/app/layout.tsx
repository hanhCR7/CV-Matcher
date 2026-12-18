import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "CV Matcher",
  description: "Đối chiếu CV với JD bằng embedding và LLM",
};

// Đặt giao diện sáng/tối trước khi trang vẽ ra, tránh bị nháy trắng khi đang dùng chế độ tối.
const themeScript = `try{var t=localStorage.getItem('theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* Font tải ở trình duyệt (không cần mạng lúc build); nếu không tải được sẽ dùng font hệ thống. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- layout gốc của App Router: áp dụng cho mọi trang */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-app text-ink">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
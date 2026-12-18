# CV-JD Matcher — Frontend (Next.js)

Ứng dụng giao diện người dùng của hệ thống **CV-JD Matcher**, xây dựng trên **Next.js 16 (App Router)**, **React 19**, **TypeScript** và **Tailwind CSS v4**.

## Chạy môi trường phát triển

Khuyến nghị chạy từ thư mục gốc dự án qua `Makefile`:

```bash
make dev
# hoặc chỉ bật riêng giao diện:
make frontend
```

Hoặc chạy trực tiếp trong thư mục này:

```bash
npm install
BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

Mọi request tới `/api/*` sẽ được Next.js tự động proxy sang `BACKEND_URL` (mặc định `http://127.0.0.1:8000`) để giữ phiên đăng nhập cookie `HttpOnly` + CSRF hoạt động cùng origin.

// Gọi API FastAPI qua proxy /api của Next.js.
//
// Phiên đăng nhập nằm trong cookie HttpOnly do backend đặt (JavaScript không đọc được, nên lỗi XSS
// không lấy cắp được token). Với request ghi dữ liệu, ta gửi thêm header CSRF lấy từ cookie
// `cvm_csrf` (cookie này đọc được và chỉ trang cùng origin mới đọc/gửi lại được).

const CSRF_COOKIE = "cvm_csrf";
const CSRF_HEADER = "X-CSRF-Token";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Khóa cũ khi token còn nằm trong localStorage: xóa đi để không còn token nào sót lại ở đó.
const LEGACY_TOKEN_KEY = "cvm_token";

export function clearLegacyToken(): void {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    /* trình duyệt chặn localStorage: bỏ qua */
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split("; ")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

/** Có vẻ đang có phiên đăng nhập (cookie phiên là HttpOnly nên dùng cookie CSRF đi kèm để đoán). */
export function hasSession(): boolean {
  return !!readCookie(CSRF_COOKIE);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// AuthProvider đăng ký hàm này để biết khi nào phiên hết hạn hoặc tài khoản bị khóa.
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

type ApiInit = Omit<RequestInit, "body"> & {
  /** Dữ liệu JSON gửi đi (tự đặt Content-Type). */
  json?: unknown;
  /** FormData cho tải file lên. */
  body?: FormData;
};

export async function api<T = unknown>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, body, headers: extraHeaders, ...rest } = init;
  const headers = new Headers(extraHeaders);
  const method = (rest.method ?? "GET").toUpperCase();
  const hadSession = hasSession();

  if (!SAFE_METHODS.has(method)) {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers.set(CSRF_HEADER, csrf);
  }

  let payload: BodyInit | undefined = body;
  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
    payload = JSON.stringify(json);
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...rest, headers, body: payload, credentials: "same-origin" });
  } catch {
    throw new ApiError("Không kết nối được tới máy chủ. Hãy kiểm tra backend đã chạy chưa.", 0);
  }

  if (!res.ok) {
    let message = res.statusText || `Lỗi ${res.status}`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") message = data.detail;
    } catch {
      /* phản hồi không phải JSON */
    }
    // 401 khi đang có phiên: phiên hết hạn / bị thu hồi / tài khoản bị khóa.
    if (res.status === 401 && hadSession) unauthorizedHandler?.();
    throw new ApiError(message, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

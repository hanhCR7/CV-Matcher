"""Password hashing, access tokens and login throttling."""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone

import jwt

logger = logging.getLogger("cv-jd-matcher")

_redis_client = None
_redis_init_done = False
_redis_lock = threading.Lock()


def _get_redis():
    """Khởi tạo lười Redis client nếu `REDIS_URL` được cấu hình; trả về `None` để fallback RAM."""
    global _redis_client, _redis_init_done
    url = os.environ.get("REDIS_URL", "").strip()
    if not url:
        return None
    if _redis_init_done:
        return _redis_client
    with _redis_lock:
        if _redis_init_done:
            return _redis_client
        try:
            import redis  # type: ignore[import-untyped]

            client = redis.Redis.from_url(url, socket_connect_timeout=1.5, socket_timeout=1.5, decode_responses=True)
            client.ping()
            _redis_client = client
        except Exception as exc:  # noqa: BLE001
            logger.warning("Không kết nối được Redis (%s); fallback rate limit trong RAM.", exc)
            _redis_client = None
        _redis_init_done = True
    return _redis_client


def reset_redis_client() -> None:
    """Đặt lại trạng thái kết nối Redis (dùng trong kiểm thử)."""
    global _redis_client, _redis_init_done
    with _redis_lock:
        _redis_client = None
        _redis_init_done = False

ROLES = ("admin", "recruiter", "viewer")
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_email(email: str) -> str:
    email = (email or "").strip().lower()
    if len(email) > 254 or not _EMAIL_RE.match(email):
        raise ValueError("Email không hợp lệ.")
    return email


def validate_password(password: str) -> None:
    password = password or ""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Mật khẩu phải có ít nhất {MIN_PASSWORD_LENGTH} ký tự.")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise ValueError(f"Mật khẩu tối đa {MAX_PASSWORD_LENGTH} ký tự.")


# ---- passwords: scrypt của thư viện chuẩn, tham số lưu ngay trong hash ----
_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 1
_SCRYPT_MAXMEM = 64 * 1024 * 1024


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R,
                            p=_SCRYPT_P, dklen=32, maxmem=_SCRYPT_MAXMEM)
    return "scrypt${}${}${}${}${}".format(
        _SCRYPT_N, _SCRYPT_R, _SCRYPT_P,
        base64.b64encode(salt).decode("ascii"), base64.b64encode(digest).decode("ascii"))


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt_b64, hash_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(hash_b64)
        digest = hashlib.scrypt(password.encode("utf-8"), salt=base64.b64decode(salt_b64),
                                n=int(n), r=int(r), p=int(p), dklen=len(expected),
                                maxmem=_SCRYPT_MAXMEM)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected)


_dummy_hash: str | None = None


def dummy_hash() -> str:
    """Hash giả: email không tồn tại vẫn tốn thời gian xác minh như email thật."""
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = hash_password(secrets.token_urlsafe(16))
    return _dummy_hash


# ---- tokens ----
_JWT_ALGORITHM = "HS256"
_ephemeral_secret: str | None = None


def access_token_minutes() -> int:
    try:
        return max(1, int(os.environ.get("ACCESS_TOKEN_MINUTES", "480")))
    except ValueError:
        return 480


def _jwt_secret() -> str:
    global _ephemeral_secret
    secret = os.environ.get("JWT_SECRET", "").strip()
    if secret:
        return secret
    if _ephemeral_secret is None:
        _ephemeral_secret = secrets.token_urlsafe(48)
        logger.warning("JWT_SECRET chưa được đặt: đang dùng khóa tạm, mọi người sẽ phải đăng nhập "
                       "lại mỗi khi server khởi động lại. Hãy đặt JWT_SECRET trong file .env.")
    return _ephemeral_secret


# ---- cookie phiên đăng nhập + chống CSRF ----
SESSION_COOKIE = "cvm_session"  # chứa JWT, HttpOnly: JavaScript không đọc được
CSRF_COOKIE = "cvm_csrf"        # đọc được bằng JS; request ghi phải gửi lại qua header CSRF_HEADER
CSRF_HEADER = "x-csrf-token"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def cookie_secure() -> bool:
    """Bật COOKIE_SECURE=true khi chạy sau HTTPS (production) để cookie chỉ đi qua HTTPS."""
    return os.environ.get("COOKIE_SECURE", "false").strip().lower() in ("1", "true", "yes", "on")


def set_session_cookies(response, token: str) -> None:
    max_age = access_token_minutes() * 60
    common = {"max_age": max_age, "path": "/", "secure": cookie_secure(), "samesite": "lax"}
    response.set_cookie(SESSION_COOKIE, token, httponly=True, **common)
    response.set_cookie(CSRF_COOKIE, secrets.token_urlsafe(32), httponly=False, **common)


def clear_session_cookies(response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=cookie_secure(), samesite="lax", httponly=True)
    response.delete_cookie(CSRF_COOKIE, path="/", secure=cookie_secure(), samesite="lax")


def csrf_valid(cookie_value: str | None, header_value: str | None) -> bool:
    """Double-submit: header phải trùng cookie. Trang web khác không đọc/đặt được cookie của ta."""
    if not cookie_value or not header_value:
        return False
    return hmac.compare_digest(cookie_value, header_value)


def hash_otp(email: str, code: str) -> str:
    """Băm mã OTP gắn với email bằng khóa bí mật của server để không lưu OTP thô trong DB."""
    msg = f"{email.strip().lower()}:{code.strip()}".encode("utf-8")
    return hmac.new(_jwt_secret().encode("utf-8"), msg, hashlib.sha256).hexdigest()


def create_access_token(user_id: str, token_version: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": user_id, "ver": token_version, "iat": now,
               "exp": now + timedelta(minutes=access_token_minutes())}
    return jwt.encode(payload, _jwt_secret(), algorithm=_JWT_ALGORITHM)


def decode_access_token(token: str) -> tuple[str, int] | None:
    """Trả về (user_id, token_version) nếu token hợp lệ. Token cũ không có `ver` được coi là 0."""
    try:
        payload = jwt.decode(token, _jwt_secret(), algorithms=[_JWT_ALGORITHM],
                             options={"require": ["exp", "sub"]})
    except jwt.PyJWTError:
        return None
    if payload.get("purpose") not in (None, "access"):
        return None
    sub = payload.get("sub")
    ver = payload.get("ver", 0)
    if not isinstance(sub, str) or not isinstance(ver, int):
        return None
    return sub, ver


def create_email_verify_token(user_id: str, email: str, hours: int = 24) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "purpose": "verify_email",
        "iat": now,
        "exp": now + timedelta(hours=hours),
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=_JWT_ALGORITHM)


def decode_email_verify_token(token: str) -> tuple[str, str] | None:
    try:
        payload = jwt.decode(token, _jwt_secret(), algorithms=[_JWT_ALGORITHM],
                             options={"require": ["exp", "sub", "email", "purpose"]})
    except jwt.PyJWTError:
        return None
    if payload.get("purpose") != "verify_email":
        return None
    sub, email = payload.get("sub"), payload.get("email")
    if not isinstance(sub, str) or not isinstance(email, str):
        return None
    return sub, email


def create_password_reset_token(user_id: str, token_version: int, minutes: int = 30) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "ver": token_version,
        "purpose": "reset_password",
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=_JWT_ALGORITHM)


def decode_password_reset_token(token: str) -> tuple[str, int] | None:
    try:
        payload = jwt.decode(token, _jwt_secret(), algorithms=[_JWT_ALGORITHM],
                             options={"require": ["exp", "sub", "ver", "purpose"]})
    except jwt.PyJWTError:
        return None
    if payload.get("purpose") != "reset_password":
        return None
    sub, ver = payload.get("sub"), payload.get("ver")
    if not isinstance(sub, str) or not isinstance(ver, int):
        return None
    return sub, ver


def create_login_2fa_token(user_id: str, email: str, token_version: int, minutes: int = 10) -> str:
    """Token chứng nhận người dùng đã vượt qua bước 1 (Email + Mật khẩu), dùng để xác thực mã OTP bước 2."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "ver": token_version,
        "purpose": "login_2fa",
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=_JWT_ALGORITHM)


def decode_login_2fa_token(token: str) -> tuple[str, str, int] | None:
    try:
        payload = jwt.decode(token, _jwt_secret(), algorithms=[_JWT_ALGORITHM],
                             options={"require": ["exp", "sub", "email", "ver", "purpose"]})
    except jwt.PyJWTError:
        return None
    if payload.get("purpose") != "login_2fa":
        return None
    sub, email, ver = payload.get("sub"), payload.get("email"), payload.get("ver")
    if not isinstance(sub, str) or not isinstance(email, str) or not isinstance(ver, int):
        return None
    return sub, email, ver


# ---- chặn đăng nhập sai nhiều lần (Redis sliding-window, fallback RAM theo từng process) ----
class LoginThrottle:
    def __init__(self, max_failures: int = 5, window_seconds: int = 900, prefix: str = "login"):
        self.max_failures = max_failures
        self.window = window_seconds
        self.prefix = prefix
        self._failures: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _redis_key(self, key: str) -> str:
        digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]
        return f"cvm:throttle:{self.prefix}:{digest}"

    def _recent(self, key: str, now: float) -> list[float]:
        recent = [t for t in self._failures.get(key, []) if now - t < self.window]
        if recent:
            self._failures[key] = recent
        else:
            self._failures.pop(key, None)
        return recent

    def retry_after(self, key: str) -> int:
        client = _get_redis()
        if client is not None:
            now_wall = time.time()
            rkey = self._redis_key(key)
            try:
                client.zremrangebyscore(rkey, "-inf", now_wall - self.window)
                count = int(client.zcard(rkey))
                if count < self.max_failures:
                    return 0
                oldest = client.zrange(rkey, 0, 0, withscores=True)
                if not oldest:
                    return 0
                oldest_ts = float(oldest[0][1])
                return max(1, int(oldest_ts + self.window - now_wall) + 1)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Lỗi đọc Redis rate limit (%s); fallback RAM.", exc)

        now = time.monotonic()
        with self._lock:
            recent = self._recent(key, now)
            if len(recent) < self.max_failures:
                return 0
            return max(1, int(recent[0] + self.window - now) + 1)

    def record_failure(self, key: str) -> None:
        client = _get_redis()
        if client is not None:
            now_wall = time.time()
            rkey = self._redis_key(key)
            member = f"{now_wall}:{secrets.token_hex(4)}"
            try:
                client.zadd(rkey, {member: now_wall})
                client.zremrangebyscore(rkey, "-inf", now_wall - self.window)
                client.expire(rkey, self.window + 60)
                return
            except Exception as exc:  # noqa: BLE001
                logger.warning("Lỗi ghi Redis rate limit (%s); fallback RAM.", exc)

        now = time.monotonic()
        with self._lock:
            if len(self._failures) > 10_000:
                for k in list(self._failures):
                    self._recent(k, now)
            self._failures.setdefault(key, []).append(now)

    def reset(self, key: str) -> None:
        client = _get_redis()
        if client is not None:
            try:
                client.delete(self._redis_key(key))
            except Exception as exc:  # noqa: BLE001
                logger.warning("Lỗi xóa Redis rate limit (%s); tiếp tục xóa RAM.", exc)
        with self._lock:
            self._failures.pop(key, None)


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


login_throttle = LoginThrottle(
    max_failures=_env_int("LOGIN_MAX_FAILURES", 5),
    window_seconds=_env_int("LOGIN_LOCK_MINUTES", 15) * 60,
    prefix="login",
)
register_throttle = LoginThrottle(
    max_failures=_env_int("REGISTER_MAX_PER_HOUR", 10),
    window_seconds=3600,
    prefix="register",
)
email_throttle = LoginThrottle(
    max_failures=_env_int("EMAIL_ACTION_MAX_PER_15M", 5),
    window_seconds=900,
    prefix="email",
)


def registration_enabled() -> bool:
    return os.environ.get("ALLOW_REGISTRATION", "true").strip().lower() not in ("0", "false", "no", "off")


def require_email_verification(smtp_configured: bool = False) -> bool:
    """Mặc định (`auto`): tự bật xác minh email khi có cấu hình SMTP; có thể ép `true` hoặc `false`."""
    raw = os.environ.get("REQUIRE_EMAIL_VERIFICATION", "auto").strip().lower()
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    return smtp_configured


def require_login_otp(smtp_configured: bool = False) -> bool:
    """Mặc định (`auto`): tự bật xác thực 2 bước (2FA OTP qua email) khi đăng nhập mật khẩu nếu đã cấu hình SMTP."""
    raw = os.environ.get("REQUIRE_LOGIN_OTP", "auto").strip().lower()
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    return smtp_configured
"""Login, thiết lập lần đầu, xác minh email, quên mật khẩu và "tôi là ai"."""
from __future__ import annotations

import logging
import math
import os

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from google.auth import exceptions as google_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from ..auth import otp_store, security, user_store
from ..core import audit, mailer
from ..core.models import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    GoogleLoginRequest,
    LoginRequest,
    LoginResponse,
    OtpResendRequest,
    OtpVerifyRequest,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    SetupRequest,
    TokenResponse,
    UserOut,
    VerifyEmailRequest,
)
from ..core.permissions import get_current_user

logger = logging.getLogger("cv-jd-matcher")
router = APIRouter(prefix="/api/auth", tags=["auth"])


def _token_response(user: user_store.User, response: Response) -> TokenResponse:
    """Trả token trong body (cho client API) đồng thời đặt cookie HttpOnly (cho giao diện web)."""
    token = security.create_access_token(user.id, user.token_version)
    security.set_session_cookies(response, token)
    return TokenResponse(access_token=token, user=user.public())


@router.get("/config")
def auth_config():
    """Công khai: cho trang đăng nhập biết cần hiện gì."""
    smtp_ok = mailer.is_configured()
    return {
        "setup_required": user_store.count_users() == 0,
        "google_client_id": os.environ.get("GOOGLE_CLIENT_ID", "").strip() or None,
        "registration_enabled": security.registration_enabled(),
        "email_enabled": smtp_ok,
        "email_verification_required": security.require_email_verification(smtp_ok),
        "login_otp_required": security.require_login_otp(smtp_ok),
    }


@router.post("/setup", response_model=TokenResponse)
def setup_first_admin(payload: SetupRequest, response: Response):
    """Tạo tài khoản đầu tiên (luôn là admin). Chỉ dùng được khi chưa có user nào."""
    if user_store.count_users() > 0:
        raise HTTPException(409, "Hệ thống đã được thiết lập, hãy đăng nhập.")
    try:
        email = security.normalize_email(payload.email)
        security.validate_password(payload.password)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    required = os.environ.get("ADMIN_EMAIL", "").strip().lower()
    if required and email != required:
        raise HTTPException(403, "Email này không được phép tạo tài khoản quản trị đầu tiên.")

    name = payload.name.strip() or email.split("@")[0]
    user = user_store.create_first_admin(email, name, security.hash_password(payload.password))
    if user is None:
        raise HTTPException(409, "Hệ thống đã được thiết lập, hãy đăng nhập.")
    audit.record(
        "admin.setup",
        actor=user,
        target_id=user.id,
        target_label=user.email,
        detail="Thiết lập quản trị viên đầu tiên",
    )
    return _token_response(user, response)


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, request: Request, response: Response):
    email = (payload.email or "").strip().lower()
    client = request.client.host if request.client else "unknown"
    key = f"{client}|{email}"

    wait = security.login_throttle.retry_after(key)
    if wait:
        raise HTTPException(
            429,
            f"Đăng nhập sai quá nhiều lần. Hãy thử lại sau {math.ceil(wait / 60)} phút.",
            headers={"Retry-After": str(wait)},
        )

    user = user_store.get_by_email(email)
    stored = user.password_hash if user else None
    password = payload.password or ""
    if len(password) > security.MAX_PASSWORD_LENGTH:
        ok = False
    else:
        ok = security.verify_password(password, stored or security.dummy_hash()) and bool(stored)

    if not (user and ok):
        security.login_throttle.record_failure(key)
        raise HTTPException(401, "Email hoặc mật khẩu không đúng.")
    if not user.is_active:
        raise HTTPException(403, "Tài khoản đã bị vô hiệu hóa. Hãy liên hệ quản trị viên.")

    smtp_ok = mailer.is_configured()
    if security.require_email_verification(smtp_ok) and not user.email_verified:
        raise HTTPException(
            403,
            "Tài khoản chưa xác minh email. Hãy kiểm tra hộp thư hoặc yêu cầu gửi lại email xác minh.",
        )

    security.login_throttle.reset(key)

    if security.require_login_otp(smtp_ok):
        code = otp_store.issue_otp(user.email)
        try:
            mailer.send_login_otp_email(user.email, user.name, code)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Không gửi được mã OTP đăng nhập tới %s", user.email)
            raise HTTPException(503, "Không gửi được mã OTP qua email lúc này. Hãy thử lại sau.") from exc
        otp_token = security.create_login_2fa_token(user.id, user.email, user.token_version)
        return LoginResponse(otp_required=True, otp_token=otp_token)

    token = security.create_access_token(user.id, user.token_version)
    security.set_session_cookies(response, token)
    return LoginResponse(access_token=token, user=user.public(), otp_required=False)


@router.get("/me", response_model=UserOut)
def me(user: user_store.User = Depends(get_current_user)):
    return user.public()


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    user: user_store.User = Depends(get_current_user),
):
    """Người dùng tự đổi mật khẩu của mình."""
    if not user.password_hash or not security.verify_password(payload.current_password, user.password_hash):
        raise HTTPException(400, "Mật khẩu hiện tại không đúng.")
    try:
        security.validate_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    updated = user_store.update_user(user.id, password_hash=security.hash_password(payload.new_password))
    token = security.create_access_token(updated.id, updated.token_version)
    security.set_session_cookies(response, token)
    return {"ok": True, "access_token": token}


@router.post("/logout")
def logout(response: Response):
    """Xóa cookie phiên. Không cần đăng nhập để gọi, để phiên hết hạn vẫn dọn được cookie."""
    security.clear_session_cookies(response)
    return {"ok": True}


@router.post("/register", response_model=RegisterResponse)
def register(payload: RegisterRequest, request: Request, response: Response):
    """Ai cũng có thể tự đăng ký: tài khoản mới luôn là viewer."""
    if not security.registration_enabled():
        raise HTTPException(403, "Hệ thống đang tắt chức năng tự đăng ký. Hãy liên hệ quản trị viên.")
    if user_store.count_users() == 0:
        raise HTTPException(409, "Hệ thống chưa có quản trị viên. Hãy tạo tài khoản quản trị đầu tiên trước.")

    key = request.client.host if request.client else "unknown"
    wait = security.register_throttle.retry_after(key)
    if wait:
        raise HTTPException(429, "Đăng ký quá nhiều lần. Hãy thử lại sau.", headers={"Retry-After": str(wait)})
    security.register_throttle.record_failure(key)

    try:
        email = security.normalize_email(payload.email)
        security.validate_password(payload.password)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    name = payload.name.strip() or email.split("@")[0]
    try:
        user = user_store.create_user(email, name, "viewer", security.hash_password(payload.password), email_verified=False)
    except user_store.EmailTaken as exc:
        raise HTTPException(409, "Email này đã có tài khoản.") from exc

    smtp_ok = mailer.is_configured()
    need_verify = security.require_email_verification(smtp_ok)
    if smtp_ok:
        verify_token = security.create_email_verify_token(user.id, user.email)
        try:
            mailer.send_verification_email(user.email, user.name, verify_token)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Không gửi được email xác minh tới %s", user.email)
            if need_verify:
                raise HTTPException(
                    503,
                    "Tài khoản đã được tạo nhưng chưa gửi được email xác minh. Hãy thử bấm 'Gửi lại email xác minh'.",
                ) from exc

    if need_verify:
        return RegisterResponse(access_token=None, user=user.public(), verification_required=True)

    token = security.create_access_token(user.id, user.token_version)
    security.set_session_cookies(response, token)
    return RegisterResponse(access_token=token, user=user.public(), verification_required=False)


@router.post("/verify-email", response_model=TokenResponse)
def verify_email(payload: VerifyEmailRequest, response: Response):
    decoded = security.decode_email_verify_token(payload.token.strip())
    if decoded is None:
        raise HTTPException(400, "Liên kết xác minh không hợp lệ hoặc đã hết hạn.")
    user_id, email = decoded
    user = user_store.get_by_id(user_id)
    if user is None or user.email != email:
        raise HTTPException(400, "Liên kết xác minh không còn hiệu lực.")
    if not user.is_active:
        raise HTTPException(403, "Tài khoản đã bị vô hiệu hóa. Hãy liên hệ quản trị viên.")
    if not user.email_verified:
        user = user_store.update_user(user.id, email_verified=True)
        audit.record("user.verify_email", actor=user, target_id=user.id, target_label=user.email)
    return _token_response(user, response)


@router.post("/resend-verification")
def resend_verification(payload: ResendVerificationRequest, request: Request):
    if not mailer.is_configured():
        raise HTTPException(503, "Hệ thống chưa cấu hình gửi email (SMTP).")
    email = (payload.email or "").strip().lower()
    client = request.client.host if request.client else "unknown"
    key = f"verify|{client}|{email}"
    wait = security.email_throttle.retry_after(key)
    if wait:
        raise HTTPException(429, "Bạn yêu cầu gửi email quá nhanh. Hãy thử lại sau ít phút.", headers={"Retry-After": str(wait)})
    security.email_throttle.record_failure(key)

    user = user_store.get_by_email(email)
    if user is not None and user.is_active and not user.email_verified:
        token = security.create_email_verify_token(user.id, user.email)
        try:
            mailer.send_verification_email(user.email, user.name, token)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Không gửi lại được email xác minh tới %s", user.email)
            raise HTTPException(503, "Không gửi được email lúc này, hãy thử lại sau.") from exc
    return {"ok": True}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request):
    if not mailer.is_configured():
        raise HTTPException(503, "Hệ thống chưa cấu hình gửi email (SMTP). Hãy liên hệ quản trị viên để đặt lại mật khẩu.")
    email = (payload.email or "").strip().lower()
    client = request.client.host if request.client else "unknown"
    key = f"reset|{client}|{email}"
    wait = security.email_throttle.retry_after(key)
    if wait:
        raise HTTPException(429, "Bạn yêu cầu gửi email quá nhanh. Hãy thử lại sau ít phút.", headers={"Retry-After": str(wait)})
    security.email_throttle.record_failure(key)

    user = user_store.get_by_email(email)
    if user is not None and user.is_active:
        token = security.create_password_reset_token(user.id, user.token_version)
        try:
            mailer.send_password_reset_email(user.email, user.name, token)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Không gửi được email đặt lại mật khẩu tới %s", user.email)
            raise HTTPException(503, "Không gửi được email lúc này, hãy thử lại sau.") from exc
    return {"ok": True}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest):
    try:
        security.validate_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    decoded = security.decode_password_reset_token(payload.token.strip())
    if decoded is None:
        raise HTTPException(400, "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.")
    user_id, ver = decoded
    user = user_store.get_by_id(user_id)
    if user is None or not user.is_active or user.token_version != ver:
        raise HTTPException(400, "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã được sử dụng.")

    updated = user_store.update_user(
        user.id,
        password_hash=security.hash_password(payload.new_password),
        email_verified=True,
    )
    audit.record(
        "user.password_reset_self",
        actor=updated,
        target_id=updated.id,
        target_label=updated.email,
        detail="Đặt lại mật khẩu qua email",
    )
    return {"ok": True}


# ------------------------------------------------------- 2FA Email OTP ----


def _resolve_2fa_user(otp_token: str) -> user_store.User:
    decoded = security.decode_login_2fa_token((otp_token or "").strip())
    if decoded is None:
        raise HTTPException(401, "Phiên xác thực OTP không hợp lệ hoặc đã hết hạn. Hãy đăng nhập lại.")
    user_id, email, ver = decoded
    user = user_store.get_by_id(user_id)
    if user is None or user.email != email or user.token_version != ver:
        raise HTTPException(401, "Phiên xác thực OTP không còn hiệu lực. Hãy đăng nhập lại.")
    if not user.is_active:
        raise HTTPException(403, "Tài khoản đã bị vô hiệu hóa. Hãy liên hệ quản trị viên.")
    return user


@router.post("/otp/resend")
def resend_login_otp(payload: OtpResendRequest, request: Request):
    """Gửi lại mã OTP 2FA cho người dùng vừa vượt qua bước kiểm tra mật khẩu."""
    if not mailer.is_configured():
        raise HTTPException(503, "Hệ thống chưa cấu hình gửi email (SMTP).")
    user = _resolve_2fa_user(payload.otp_token)

    client = request.client.host if request.client else "unknown"
    key = f"otp|{client}|{user.email}"
    wait = security.email_throttle.retry_after(key)
    if wait:
        raise HTTPException(
            429,
            "Bạn yêu cầu gửi mã OTP quá nhanh. Hãy thử lại sau ít phút.",
            headers={"Retry-After": str(wait)},
        )
    security.email_throttle.record_failure(key)

    code = otp_store.issue_otp(user.email)
    try:
        mailer.send_login_otp_email(user.email, user.name, code)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Không gửi lại được mã OTP tới %s", user.email)
        raise HTTPException(503, "Không gửi được mã OTP lúc này, hãy thử lại sau.") from exc
    return {"ok": True}


@router.post("/otp/verify", response_model=TokenResponse)
def verify_login_otp(payload: OtpVerifyRequest, request: Request, response: Response):
    """Xác thực mã OTP 6 chữ số ở bước 2 của đăng nhập 2FA."""
    user = _resolve_2fa_user(payload.otp_token)

    client = request.client.host if request.client else "unknown"
    key = f"{client}|{user.email}"
    wait = security.login_throttle.retry_after(key)
    if wait:
        raise HTTPException(
            429,
            f"Nhập sai quá nhiều lần. Hãy thử lại sau {math.ceil(wait / 60)} phút.",
            headers={"Retry-After": str(wait)},
        )

    if not otp_store.verify_and_consume_otp(user.email, payload.code):
        security.login_throttle.record_failure(key)
        raise HTTPException(401, "Mã OTP không đúng hoặc đã hết hạn.")

    security.login_throttle.reset(key)
    return _token_response(user, response)


@router.post("/request-recruiter", response_model=UserOut)
def request_recruiter(user: user_store.User = Depends(get_current_user)):
    """Viewer xin được nâng lên nhà tuyển dụng; admin sẽ duyệt."""
    if user.role != "viewer":
        raise HTTPException(400, "Tài khoản của bạn đã có quyền tạo và quản lý job.")
    if user.recruiter_requested_at is not None:
        raise HTTPException(409, "Yêu cầu của bạn đang chờ quản trị viên duyệt.")
    updated = user_store.update_user(user.id, recruiter_requested_at=True)
    audit.record(
        "user.request_recruiter",
        actor=updated,
        target_id=updated.id,
        target_label=updated.email,
        detail="Xin nâng quyền lên nhà tuyển dụng",
    )
    return updated.public()


# ------------------------------------------------------------- Google ----
_google_request = google_requests.Request()


def _verify_google(credential: str) -> dict:
    """Kiểm tra ID token của Google (chữ ký, hạn dùng, người phát hành, và token này
    đúng là cấp cho ứng dụng CỦA BẠN). Trả về các claim; lỗi thì ném HTTPException."""
    client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        raise HTTPException(503, "Chưa cấu hình đăng nhập Google (thiếu GOOGLE_CLIENT_ID).")
    try:
        claims = google_id_token.verify_oauth2_token(
            credential, _google_request, client_id, clock_skew_in_seconds=10
        )
    except ValueError as exc:
        raise HTTPException(401, "Đăng nhập Google không hợp lệ hoặc đã hết hạn.") from exc
    except google_exceptions.GoogleAuthError as exc:
        raise HTTPException(503, "Không kết nối được tới Google, hãy thử lại sau.") from exc
    if not claims.get("email_verified") or not claims.get("email") or not claims.get("sub"):
        raise HTTPException(401, "Tài khoản Google này chưa xác minh email.")
    return claims


@router.post("/google", response_model=TokenResponse)
def google_login(payload: GoogleLoginRequest, request: Request, response: Response):
    """Đăng nhập bằng Google. Nếu tài khoản cùng email đã xác minh email thì tự động liên kết an toàn."""
    claims = _verify_google(payload.credential)
    sub, email = claims["sub"], claims["email"].strip().lower()

    user = user_store.get_by_google_sub(sub)
    if user is None:
        existing = user_store.get_by_email(email)
        if existing is not None:
            if existing.email_verified and existing.google_sub is None:
                # Cả tài khoản hiện có lẫn Google đều đã xác minh chính chủ email => tự gắn an toàn.
                user = user_store.link_google(existing.id, sub)
                audit.record(
                    "user.google_auto_link",
                    actor=user,
                    target_id=user.id,
                    target_label=user.email,
                    detail="Tự động liên kết Google với tài khoản đã xác minh email",
                )
            else:
                raise HTTPException(
                    409,
                    "Email này đã có tài khoản chưa xác minh hoặc gắn với Google khác. "
                    "Hãy xác minh email hoặc đăng nhập bằng mật khẩu rồi gắn Google trong phần Tài khoản.",
                )
        else:
            if not security.registration_enabled():
                raise HTTPException(403, "Hệ thống đang tắt chức năng tự đăng ký. Hãy liên hệ quản trị viên.")
            if user_store.count_users() == 0:
                raise HTTPException(409, "Hệ thống chưa có quản trị viên. Hãy tạo tài khoản quản trị đầu tiên trước.")
            key = request.client.host if request.client else "unknown"
            wait = security.register_throttle.retry_after(key)
            if wait:
                raise HTTPException(429, "Đăng ký quá nhiều lần. Hãy thử lại sau.", headers={"Retry-After": str(wait)})
            security.register_throttle.record_failure(key)
            name = (claims.get("name") or "").strip() or email.split("@")[0]
            try:
                user = user_store.create_user(
                    email, name, "viewer", password_hash=None, google_sub=sub, email_verified=True
                )
            except user_store.EmailTaken as exc:
                raise HTTPException(409, "Email này đã có tài khoản.") from exc

    if not user.is_active:
        raise HTTPException(403, "Tài khoản đã bị vô hiệu hóa. Hãy liên hệ quản trị viên.")
    return _token_response(user, response)


@router.post("/google/link", response_model=UserOut)
def google_link(payload: GoogleLoginRequest, user: user_store.User = Depends(get_current_user)):
    """Người đang đăng nhập gắn thêm tài khoản Google, để lần sau đăng nhập bằng Google."""
    claims = _verify_google(payload.credential)
    if claims["email"].strip().lower() != user.email:
        raise HTTPException(400, "Email của tài khoản Google phải trùng với email tài khoản này.")
    try:
        updated = user_store.link_google(user.id, claims["sub"])
    except user_store.GoogleTaken as exc:
        raise HTTPException(409, "Tài khoản Google này đã được gắn với một tài khoản khác.") from exc
    audit.record(
        "user.google_link",
        actor=updated,
        target_id=updated.id,
        target_label=updated.email,
        detail="Liên kết tài khoản Google",
    )
    return updated.public()

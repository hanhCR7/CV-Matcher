"""Lưu trữ tệp CV gốc tương thích S3 / MinIO (tải lười `boto3`).

Khi cấu hình `S3_BUCKET`, hệ thống lưu tệp CV gốc lên Object Storage thay vì bỏ đi sau
khi xóa `upload_jobs.content`, đồng thời cấp presigned URL ngắn hạn để HR xem/tải lại PDF gốc.
Khi chưa cấu hình `S3_BUCKET`, mọi hàm suy giảm mềm (no-op) để dev/test không cần MinIO.
"""
from __future__ import annotations

import logging
import mimetypes
import os
import re
import threading

logger = logging.getLogger("cv-jd-matcher")

_client = None
_presign_client = None
_bucket_ready: set[str] = set()
_client_lock = threading.Lock()
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _bucket() -> str:
    return os.environ.get("S3_BUCKET", "").strip()


def is_enabled() -> bool:
    return bool(_bucket())


def _build_boto_client(endpoint_url: str):
    import boto3  # type: ignore[import-untyped]
    from botocore.client import Config  # type: ignore[import-untyped]

    kwargs = {
        "service_name": "s3",
        "region_name": os.environ.get("S3_REGION", "us-east-1").strip() or "us-east-1",
        "config": Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    }
    if endpoint_url:
        kwargs["endpoint_url"] = endpoint_url
    access_key = os.environ.get("S3_ACCESS_KEY", "").strip()
    secret_key = os.environ.get("S3_SECRET_KEY", "").strip()
    if access_key and secret_key:
        kwargs["aws_access_key_id"] = access_key
        kwargs["aws_secret_access_key"] = secret_key
    return boto3.client(**kwargs)


def _get_client():
    global _client
    if not is_enabled():
        return None
    if _client is not None:
        return _client
    with _client_lock:
        if _client is not None:
            return _client
        try:
            _client = _build_boto_client(os.environ.get("S3_ENDPOINT_URL", "").strip())
        except Exception as exc:  # noqa: BLE001
            logger.warning("Không khởi tạo được S3/MinIO client (%s).", exc)
            return None
    return _client


def _get_presign_client():
    """Client ký presigned URL dùng `S3_PUBLIC_ENDPOINT_URL` (vd `http://localhost:9000`) nếu có,
    để trình duyệt ngoài Docker mở được link mà không làm hỏng chữ ký S3v4."""
    global _presign_client
    public_ep = os.environ.get("S3_PUBLIC_ENDPOINT_URL", "").strip()
    internal_ep = os.environ.get("S3_ENDPOINT_URL", "").strip()
    if not public_ep or public_ep == internal_ep:
        return _get_client()
    if _presign_client is not None:
        return _presign_client
    with _client_lock:
        if _presign_client is not None:
            return _presign_client
        try:
            _presign_client = _build_boto_client(public_ep)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Không khởi tạo được S3/MinIO presign client (%s).", exc)
            return None
    return _presign_client


def _ensure_bucket(client, bucket: str) -> None:
    if bucket in _bucket_ready:
        return
    try:
        client.head_bucket(Bucket=bucket)
        _bucket_ready.add(bucket)
    except Exception:  # noqa: BLE001 - thử tạo bucket mới trên MinIO/dev nếu chưa tồn tại
        try:
            client.create_bucket(Bucket=bucket)
            _bucket_ready.add(bucket)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Không kiểm tra/tạo được bucket %s: %s", bucket, exc)


def reset_client() -> None:
    """Đặt lại S3 client (chủ yếu dùng trong kiểm thử)."""
    global _client, _presign_client
    with _client_lock:
        _client = None
        _presign_client = None
        _bucket_ready.clear()


def build_key(job_id: str, candidate_id: str, filename: str) -> str:
    safe_name = _SAFE_FILENAME_RE.sub("_", os.path.basename(filename or "cv.bin")).strip("._") or "cv.bin"
    return f"cvs/{job_id}/{candidate_id}/{safe_name}"


def put_bytes(key: str, content: bytes, *, content_type: str | None = None) -> bool:
    """Tải tệp lên bucket S3/MinIO; trả về `True` nếu thành công."""
    client = _get_client()
    bucket = _bucket()
    if client is None or not bucket:
        return False
    _ensure_bucket(client, bucket)
    ctype = content_type or mimetypes.guess_type(key)[0] or "application/octet-stream"
    try:
        client.put_object(Bucket=bucket, Key=key, Body=content, ContentType=ctype)
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning("Lỗi tải tệp CV lên S3/MinIO (%s): %s", key, exc)
        return False


def presigned_get_url(key: str, *, expires_seconds: int = 300) -> str | None:
    """Tạo đường dẫn tải tạm thời có thời hạn (presigned URL) cho tệp CV gốc."""
    client = _get_presign_client()
    bucket = _bucket()
    if client is None or not bucket or not key:
        return None
    try:
        return client.generate_presigned_url(
            "get_object",
            Params={"Bucket": bucket, "Key": key},
            ExpiresIn=max(30, int(expires_seconds)),
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("Lỗi tạo presigned URL cho %s: %s", key, exc)
        return None


def delete_object(key: str) -> bool:
    client = _get_client()
    bucket = _bucket()
    if client is None or not bucket or not key:
        return False
    try:
        client.delete_object(Bucket=bucket, Key=key)
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning("Lỗi xóa tệp CV trên S3/MinIO (%s): %s", key, exc)
        return False

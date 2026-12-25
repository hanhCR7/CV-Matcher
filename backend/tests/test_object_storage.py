"""Unit tests cho S3/MinIO object storage (`app.job.object_storage`)."""
from __future__ import annotations

from app.job import object_storage


class FakeS3Client:
    def __init__(self, label: str = "internal"):
        self.label = label
        self.objects: dict[tuple[str, str], tuple[bytes, str]] = {}
        self.buckets: set[str] = set()

    def head_bucket(self, Bucket: str):
        if Bucket not in self.buckets:
            raise RuntimeError("NoSuchBucket")

    def create_bucket(self, Bucket: str):
        self.buckets.add(Bucket)

    def put_object(self, Bucket: str, Key: str, Body: bytes, ContentType: str):
        self.objects[(Bucket, Key)] = (Body, ContentType)

    def generate_presigned_url(self, operation: str, Params: dict, ExpiresIn: int):
        return f"https://{self.label}/{Params['Bucket']}/{Params['Key']}?exp={ExpiresIn}"

    def delete_object(self, Bucket: str, Key: str):
        self.objects.pop((Bucket, Key), None)


def test_object_storage_disabled_without_bucket(monkeypatch):
    monkeypatch.delenv("S3_BUCKET", raising=False)
    object_storage.reset_client()
    assert object_storage.is_enabled() is False
    assert object_storage.put_bytes("cvs/j/c/a.pdf", b"data") is False
    assert object_storage.presigned_get_url("cvs/j/c/a.pdf") is None


def test_object_storage_put_presign_and_delete(monkeypatch):
    fake = FakeS3Client("minio.local")
    monkeypatch.setenv("S3_BUCKET", "cv-matcher")
    monkeypatch.delenv("S3_PUBLIC_ENDPOINT_URL", raising=False)
    object_storage.reset_client()
    monkeypatch.setattr(object_storage, "_get_client", lambda: fake)

    key = object_storage.build_key("job-1", "cand-1", "Nguyen Van A (CV).pdf")
    assert key.startswith("cvs/job-1/cand-1/")
    assert " " not in key

    assert object_storage.put_bytes(key, b"%PDF-fake") is True
    assert "cv-matcher" in fake.buckets  # tự động tạo bucket nếu chưa tồn tại
    assert fake.objects[("cv-matcher", key)][0] == b"%PDF-fake"

    url = object_storage.presigned_get_url(key, expires_seconds=600)
    assert url == f"https://minio.local/cv-matcher/{key}?exp=600"

    assert object_storage.delete_object(key) is True
    assert ("cv-matcher", key) not in fake.objects


def test_object_storage_uses_public_endpoint_for_presigned_url(monkeypatch):
    internal = FakeS3Client("minio:9000")
    public = FakeS3Client("localhost:9000")
    monkeypatch.setenv("S3_BUCKET", "cv-matcher")
    monkeypatch.setenv("S3_ENDPOINT_URL", "http://minio:9000")
    monkeypatch.setenv("S3_PUBLIC_ENDPOINT_URL", "http://localhost:9000")
    object_storage.reset_client()
    monkeypatch.setattr(
        object_storage,
        "_build_boto_client",
        lambda ep: public if ep == "http://localhost:9000" else internal,
    )

    assert object_storage.put_bytes("cvs/j/c/a.pdf", b"pdf") is True
    assert ("cv-matcher", "cvs/j/c/a.pdf") in internal.objects
    url = object_storage.presigned_get_url("cvs/j/c/a.pdf", expires_seconds=300)
    assert url == "https://localhost:9000/cv-matcher/cvs/j/c/a.pdf?exp=300"

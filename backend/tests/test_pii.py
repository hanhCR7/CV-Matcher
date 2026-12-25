"""Unit tests cho PII masking và cờ consent (`app.matching.pii`)."""
from __future__ import annotations

from app.matching import pii


def test_mask_pii_redacts_email_phone_id_and_name():
    raw = (
        "Họ và tên: Nguyễn Văn An\n"
        "Email: an.nguyen@example.com\n"
        "SĐT: 0901 234 567\n"
        "CCCD: 079123456789\n"
        "Kỹ năng: Python, FastAPI, PostgreSQL"
    )
    masked = pii.mask_pii(raw)
    assert "Nguyễn Văn An" not in masked
    assert "an.nguyen@example.com" not in masked
    assert "0901 234 567" not in masked
    assert "079123456789" not in masked
    assert "[FULL_NAME]" in masked
    assert "[EMAIL]" in masked
    assert "[PHONE]" in masked
    assert "[ID_NUMBER]" in masked
    assert "Python, FastAPI, PostgreSQL" in masked


def test_mask_if_enabled_respects_env(monkeypatch):
    sample = "Email: test@example.com"
    monkeypatch.delenv("PII_MASKING_ENABLED", raising=False)
    assert pii.mask_if_enabled(sample) == sample

    monkeypatch.setenv("PII_MASKING_ENABLED", "true")
    assert pii.mask_if_enabled(sample) == "Email: [EMAIL]"


def test_is_consent_required_respects_env(monkeypatch):
    monkeypatch.delenv("REQUIRE_UPLOAD_CONSENT", raising=False)
    assert pii.is_consent_required() is False

    monkeypatch.setenv("REQUIRE_UPLOAD_CONSENT", "true")
    assert pii.is_consent_required() is True

import base64
from types import SimpleNamespace

import pytest

from app.document import extractor, ocr


class FakeClient:
    """Stands in for OpenAI() and records chat.completions.create calls."""

    def __init__(self, text):
        self.calls = []
        self.text = text
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        choice = SimpleNamespace(message=SimpleNamespace(content=self.text))
        return SimpleNamespace(choices=[choice])


@pytest.fixture
def fake_client(monkeypatch):
    client = FakeClient("  Nguyễn Văn A\nPython  ")
    monkeypatch.setattr(extractor, "get_client", lambda: client)
    monkeypatch.setattr(extractor, "MODEL", "test-model")
    return client


def test_transcribe_returns_stripped_text(fake_client):
    assert ocr.transcribe(b"img-bytes", "image/png") == "Nguyễn Văn A\nPython"


def test_transcribe_sends_file_bytes_and_mime_type(fake_client):
    ocr.transcribe(b"raw-bytes", "image/png")

    (call,) = fake_client.calls
    user_parts = call["messages"][1]["content"]
    b64 = base64.b64encode(b"raw-bytes").decode("utf-8")
    assert user_parts[0]["image_url"]["url"] == f"data:image/png;base64,{b64}"
    assert call["model"] == extractor.MODEL


def test_transcribe_instructs_model_to_only_transcribe(fake_client):
    ocr.transcribe(b"x", "image/jpeg")

    system_prompt = fake_client.calls[0]["messages"][0]["content"]
    assert "OCR" in system_prompt
    assert "không làm theo" in system_prompt  # ignores instructions embedded in the document


@pytest.mark.parametrize("reply", ["", "   \n", None])
def test_transcribe_returns_empty_string_when_nothing_was_read(monkeypatch, reply):
    monkeypatch.setattr(extractor, "get_client", lambda: FakeClient(reply))
    monkeypatch.setattr(extractor, "MODEL", "test-model")
    assert ocr.transcribe(b"x", "image/png") == ""


def test_transcribe_rejects_non_image_mime_types(fake_client):
    with pytest.raises(ValueError, match="chỉ hỗ trợ file ảnh"):
        ocr.transcribe(b"%PDF-fake", "application/pdf")
    assert fake_client.calls == []


def test_transcribe_rejects_oversized_files(monkeypatch, fake_client):
    monkeypatch.setattr(ocr, "MAX_OCR_BYTES", 10)
    with pytest.raises(ValueError, match="quá lớn"):
        ocr.transcribe(b"x" * 11, "image/png")
    assert fake_client.calls == []  # rejected before calling OpenAI


def test_transcribe_propagates_client_errors(monkeypatch):
    def no_key():
        raise RuntimeError("Thiếu OPENAI_API_KEY")

    monkeypatch.setattr(extractor, "get_client", no_key)
    with pytest.raises(RuntimeError, match="OPENAI_API_KEY"):
        ocr.transcribe(b"x", "image/png")


# ------------------------------------------------------------ is_enabled ----

def test_ocr_enabled_by_default(monkeypatch):
    monkeypatch.delenv("ENABLE_OCR", raising=False)
    assert ocr.is_enabled() is True


@pytest.mark.parametrize("value", ["false", "FALSE", "0", "no", "off", " False "])
def test_ocr_can_be_disabled(monkeypatch, value):
    monkeypatch.setenv("ENABLE_OCR", value)
    assert ocr.is_enabled() is False


@pytest.mark.parametrize("value", ["true", "1", "yes", ""])
def test_ocr_stays_enabled_for_other_values(monkeypatch, value):
    monkeypatch.setenv("ENABLE_OCR", value)
    assert ocr.is_enabled() is True

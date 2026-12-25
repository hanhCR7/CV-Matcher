import base64
import io
from types import SimpleNamespace

from PIL import Image
import pytest

from app.document import extractor, ocr


def _make_blank_pdf(num_pages: int = 1, *, width: int = 612, height: int = 792) -> bytes:
    """Tạo file PDF hợp lệ có `num_pages` trang không chứa lớp text (mô phỏng PDF scan)."""
    objects: list[bytes] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"",  # placeholder cho /Pages
    ]
    kids = []
    for _ in range(num_pages):
        content_id = len(objects) + 1
        objects.append(b"<< /Length 0 >>\nstream\n\nendstream")
        page_id = len(objects) + 1
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width} {height}] /Contents {content_id} 0 R >>".encode()
        )
        kids.append(f"{page_id} 0 R")
    objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {num_pages} >>".encode()

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for idx, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{idx} 0 obj\n".encode() + body + b"\nendobj\n"
    xref_pos = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode()
    return bytes(out)


class FakeClient:
    """Stands in for OpenAI() and records chat.completions.create calls."""

    def __init__(self, text_or_list):
        self.calls = []
        self._replies = list(text_or_list) if isinstance(text_or_list, list) else None
        self.text = None if isinstance(text_or_list, list) else text_or_list
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        reply = self._replies.pop(0) if self._replies is not None else self.text
        choice = SimpleNamespace(message=SimpleNamespace(content=reply))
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


def test_transcribe_rejects_unsupported_mime_types(fake_client):
    with pytest.raises(ValueError, match="chỉ hỗ trợ file ảnh .* hoặc PDF scan"):
        ocr.transcribe(b"PK\x03\x04", "application/zip")
    assert fake_client.calls == []


def test_transcribe_rejects_corrupt_pdf_before_calling_openai(fake_client):
    with pytest.raises(ValueError, match="Không đọc được cấu trúc file PDF"):
        ocr.transcribe(b"%PDF-corrupt-bytes", "application/pdf")
    assert fake_client.calls == []


def test_transcribe_renders_multipage_scanned_pdf_to_png_in_ram(monkeypatch):
    client = FakeClient(["  Trang 1: Nguyễn Văn A  ", "   ", "Trang 3: Kinh nghiệm FastAPI"])
    monkeypatch.setattr(extractor, "get_client", lambda: client)
    monkeypatch.setattr(extractor, "MODEL", "test-model")

    result = ocr.transcribe(_make_blank_pdf(3), "application/pdf")
    assert result == "Trang 1: Nguyễn Văn A\n\nTrang 3: Kinh nghiệm FastAPI"
    assert len(client.calls) == 3

    for idx, call in enumerate(client.calls, start=1):
        parts = call["messages"][1]["content"]
        data_url = parts[0]["image_url"]["url"]
        assert data_url.startswith("data:image/png;base64,")
        raw_png = base64.b64decode(data_url.split(",", 1)[1])
        assert raw_png.startswith(b"\x89PNG\r\n\x1a\n")
        assert f"trang {idx}/3" in parts[1]["text"]


def test_transcribe_enforces_max_pdf_pages_limit(fake_client, monkeypatch):
    monkeypatch.setenv("OCR_MAX_PDF_PAGES", "2")
    with pytest.raises(ValueError, match="vượt quá giới hạn OCR tối đa 2 trang"):
        ocr.transcribe(_make_blank_pdf(3), "application/pdf")
    assert fake_client.calls == []


def test_render_pdf_clamps_huge_poster_dimensions_to_protect_ram():
    png_pages = ocr.render_pdf_to_png_pages(_make_blank_pdf(1, width=4000, height=5000))
    assert len(png_pages) == 1
    with Image.open(io.BytesIO(png_pages[0])) as img:
        assert max(img.size) <= ocr.MAX_RENDER_DIMENSION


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


@pytest.mark.parametrize(
    "raw, expected",
    [(None, "high"), ("low", "low"), ("AUTO", "auto"), ("high", "high"), ("invalid", "high")],
)
def test_image_detail_reads_env_with_safe_fallback(monkeypatch, raw, expected):
    if raw is None:
        monkeypatch.delenv("OCR_DETAIL", raising=False)
    else:
        monkeypatch.setenv("OCR_DETAIL", raw)
    assert ocr.image_detail() == expected


def test_transcribe_passes_configured_ocr_detail(fake_client, monkeypatch):
    monkeypatch.setenv("OCR_DETAIL", "low")
    ocr.transcribe(b"raw-bytes", "image/png")
    (call,) = fake_client.calls
    assert call["messages"][1]["content"][0]["image_url"]["detail"] == "low"

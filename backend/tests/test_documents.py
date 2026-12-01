"""Test fitur lampiran dokumen (ekstraksi server-side + doc_id).

Tanpa Supabase / provider LLM. Jalankan:
  python -m pytest backend/tests/test_documents.py -q
"""

import os
import sys

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-that-is-long-enough-32chars")
os.environ.setdefault("ADMIN_PASSWORD_HASH", "$2b$12$abcdefghijklmnopqrstuuS4pU0CxAAKx4tVhKq8yjLaQG9m7kyK6")

URL = "/api/user/documents/extract"
MAX_BYTES = 2 * 1024 * 1024
MAX_CHARS = 120_000


@pytest.fixture
def make_client(monkeypatch, tmp_path):
    """Factory TestClient dengan status langganan yang bisa diatur per test."""
    from fastapi.testclient import TestClient

    from backend.api.main import app
    from backend.api.users import get_current_user
    from backend.database import db as db_module
    from backend.database.db import DatabaseService

    # Isolasi penyimpanan lokal per test agar tidak menyentuh data/storage asli.
    monkeypatch.setattr(db_module, "LOCAL_DATA_DIR", str(tmp_path))

    clients = []

    def _make(allowed: bool = True) -> TestClient:
        app.dependency_overrides[get_current_user] = lambda: {"id": "u-test", "username": "tester"}
        monkeypatch.setattr(
            DatabaseService,
            "can_use_document_feature",
            staticmethod(lambda user: allowed),
        )
        c = TestClient(app)
        clients.append(c)
        return c

    yield _make
    app.dependency_overrides.pop(get_current_user, None)


def test_extract_txt_stores_content_server_side(make_client):
    from backend.database.db import DatabaseService

    c = make_client()
    res = c.post(URL, files={"file": ("catatan.txt", b"halo dunia", "text/plain")})
    assert res.status_code == 200
    doc = res.json()["document"]
    assert doc["title"] == "catatan.txt"
    assert doc["char_count"] == len("halo dunia")
    assert doc["truncated"] is False
    assert doc["id"]
    # Isi dokumen TIDAK dikirim ke client, tapi tersimpan di server.
    assert "content" not in doc
    stored = DatabaseService.get_user_document("u-test", doc["id"])
    assert stored is not None
    assert stored["content"] == "halo dunia"


def test_extract_markdown(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("rahasia.md", b"# Judul\n\nisi", "text/markdown")})
    assert res.status_code == 200
    assert res.json()["document"]["title"] == "rahasia.md"


def test_rejects_unsupported_extension(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("program.exe", b"MZ", "application/octet-stream")})
    assert res.status_code == 400
    assert "Format" in res.json()["detail"]


def test_rejects_empty_file(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("kosong.txt", b"", "text/plain")})
    assert res.status_code == 400


def test_rejects_oversized_file(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("besar.txt", b"x" * (MAX_BYTES + 1), "text/plain")})
    assert res.status_code == 413


def test_truncates_long_content(make_client):
    from backend.database.db import DatabaseService

    c = make_client()
    res = c.post(URL, files={"file": ("panjang.txt", b"a" * (MAX_CHARS + 50), "text/plain")})
    assert res.status_code == 200
    doc = res.json()["document"]
    assert doc["truncated"] is True
    stored = DatabaseService.get_user_document("u-test", doc["id"])
    assert len(stored["content"]) == MAX_CHARS


def test_blocks_user_without_doc_access(make_client):
    c = make_client(allowed=False)
    res = c.post(URL, files={"file": ("catatan.txt", b"halo", "text/plain")})
    assert res.status_code == 403
    assert "dokumen" in res.json()["detail"].lower()


def test_chat_loads_owned_document_into_orchestrator(monkeypatch):
    """Regresi: `document_ids` harus dimuat dari storage dan diteruskan ke orchestrator."""
    import json

    from fastapi.testclient import TestClient

    from backend.api import chat as chat_api
    from backend.api.main import app
    from backend.database.db import DatabaseService

    captured: dict = {}
    stored = {
        "id": "doc-123",
        "title": "catatan.txt",
        "content": "RAHASIA-123 isi dokumen",
        "char_count": 21,
        "truncated": False,
    }

    async def fake_stream(*args, **kwargs):
        captured["query"] = args[0] if args else kwargs.get("query")
        captured["user_documents"] = kwargs.get("user_documents")
        yield f"data: {json.dumps({'content': 'ok'})}\n\n"
        yield "data: [DONE]\n\n"

    monkeypatch.setattr(chat_api.agent_orchestrator, "stream_chat_response", fake_stream)
    monkeypatch.setattr(
        chat_api,
        "get_current_chat_user_optional",
        lambda request: {"id": "u1", "display_name": "Budi"},
    )
    monkeypatch.setattr(DatabaseService, "can_use_document_feature", staticmethod(lambda user: True))
    monkeypatch.setattr(DatabaseService, "list_user_documents", staticmethod(lambda uid, ids=None: [stored]))
    monkeypatch.setattr(
        DatabaseService,
        "get_user_by_id",
        staticmethod(lambda uid: {"id": "u1", "display_name": "Budi"}),
    )
    monkeypatch.setattr(DatabaseService, "get_user_profile", staticmethod(lambda uid: {}))
    monkeypatch.setattr(chat_api, "_active_daily_plan", lambda user: None)
    monkeypatch.setattr(DatabaseService, "is_prompt_quota_exhausted", staticmethod(lambda user: False))
    monkeypatch.setattr(DatabaseService, "get_token_stats", staticmethod(lambda days: {"budget": 0, "remaining": 0}))
    monkeypatch.setattr(DatabaseService, "get_app_settings", staticmethod(lambda: {}))
    monkeypatch.setattr(DatabaseService, "get_config_table", staticmethod(lambda table: {}))

    c = TestClient(app)
    res = c.post(
        "/api/chat",
        json={"message": "ringkas dokumen ini", "document_ids": ["doc-123"]},
    )

    assert res.status_code == 200
    assert captured["query"] == "ringkas dokumen ini"
    assert captured["user_documents"] == [stored]


def test_chat_rejects_unowned_document(monkeypatch):
    from fastapi.testclient import TestClient

    from backend.api import chat as chat_api
    from backend.api.main import app
    from backend.database.db import DatabaseService

    monkeypatch.setattr(
        chat_api,
        "get_current_chat_user_optional",
        lambda request: {"id": "u1", "display_name": "Budi"},
    )
    monkeypatch.setattr(DatabaseService, "can_use_document_feature", staticmethod(lambda user: True))
    monkeypatch.setattr(DatabaseService, "list_user_documents", staticmethod(lambda uid, ids=None: []))
    monkeypatch.setattr(
        DatabaseService,
        "get_user_by_id",
        staticmethod(lambda uid: {"id": "u1", "display_name": "Budi"}),
    )
    monkeypatch.setattr(DatabaseService, "get_user_profile", staticmethod(lambda uid: {}))
    monkeypatch.setattr(chat_api, "_active_daily_plan", lambda user: None)
    monkeypatch.setattr(DatabaseService, "is_prompt_quota_exhausted", staticmethod(lambda user: False))
    monkeypatch.setattr(DatabaseService, "get_token_stats", staticmethod(lambda days: {"budget": 0, "remaining": 0}))
    monkeypatch.setattr(DatabaseService, "get_app_settings", staticmethod(lambda: {}))
    monkeypatch.setattr(DatabaseService, "get_config_table", staticmethod(lambda table: {}))

    c = TestClient(app)
    res = c.post("/api/chat", json={"message": "ringkas", "document_ids": ["doc-missing"]})
    assert res.status_code == 404


def test_openai_messages_embed_document_before_query():
    """Isi dokumen harus muncul di pesan user terakhir, tepat sebelum pertanyaan."""
    from backend.agent.agent import _build_openai_messages

    msgs = _build_openai_messages(
        "jelaskan",
        [],
        "SYSTEM",
        document_context="[Dokumen: cv.pdf]\nSKILL-PYTHON-RAG\n[Akhir dokumen: cv.pdf]",
    )
    assert msgs[0] == {"role": "system", "content": "SYSTEM"}
    last = msgs[-1]
    assert last["role"] == "user"
    assert "SKILL-PYTHON-RAG" in last["content"]
    assert "cv.pdf" in last["content"]
    assert "jelaskan" in last["content"]


def test_openai_messages_without_document_is_plain_query():
    from backend.agent.agent import _build_openai_messages

    msgs = _build_openai_messages("jelaskan", [], "SYSTEM")
    assert msgs[-1] == {"role": "user", "content": "jelaskan"}


# ── P2: validasi magic-byte, batas halaman PDF, OCR fallback ──


def test_rejects_pdf_that_is_not_really_pdf(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("palsu.pdf", b"MZ\x90\x00 not a pdf", "application/pdf")})
    assert res.status_code == 400
    assert "PDF" in res.json()["detail"]


def test_rejects_binary_disguised_as_text(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("data.txt", b"hello\x00world\x00", "text/plain")})
    assert res.status_code == 400
    assert "biner" in res.json()["detail"].lower()


def test_rejects_pdf_content_with_text_extension(make_client):
    c = make_client()
    res = c.post(URL, files={"file": ("catatan.txt", b"%PDF-1.4 fake", "text/plain")})
    assert res.status_code == 400
    assert "tidak cocok" in res.json()["detail"]


def _fake_pypdf(monkeypatch, reader):
    import types

    monkeypatch.setitem(sys.modules, "pypdf", types.SimpleNamespace(PdfReader=lambda _buf: reader))


def test_pdf_page_limit_rejected(monkeypatch):
    from fastapi import HTTPException

    from backend.api import documents as docs

    pages = [object()] * (docs.PDF_MAX_PAGES + 1)
    reader = type("R", (), {"is_encrypted": False, "pages": pages})()
    _fake_pypdf(monkeypatch, reader)

    with pytest.raises(HTTPException) as exc:
        docs._extract_text(b"%PDF-1.4\n", ".pdf")
    assert exc.value.status_code == 413
    assert "halaman" in exc.value.detail.lower()


def test_pdf_encrypted_rejected(monkeypatch):
    from fastapi import HTTPException

    from backend.api import documents as docs

    reader = type("R", (), {"is_encrypted": True, "pages": [], "decrypt": lambda self, pw: 0})()
    _fake_pypdf(monkeypatch, reader)

    with pytest.raises(HTTPException) as exc:
        docs._extract_text(b"%PDF-1.4\n", ".pdf")
    assert exc.value.status_code == 400
    assert "terenkripsi" in exc.value.detail.lower()


def test_pdf_scanned_uses_ocr_fallback(monkeypatch):
    from backend.api import documents as docs

    page = type("P", (), {"extract_text": lambda self: ""})()
    reader = type("R", (), {"is_encrypted": False, "pages": [page]})()
    _fake_pypdf(monkeypatch, reader)
    monkeypatch.setattr(docs, "_ocr_pdf", lambda raw: "ISI HASIL OCR")

    content, pages, chunks, ocr_used = docs._extract_text(b"%PDF-1.4\n", ".pdf")
    assert content == "ISI HASIL OCR"
    assert pages == 1
    assert ocr_used is True
    assert chunks


def test_pdf_scanned_without_ocr_gives_clear_error(monkeypatch):
    from fastapi import HTTPException

    from backend.api import documents as docs

    page = type("P", (), {"extract_text": lambda self: ""})()
    reader = type("R", (), {"is_encrypted": False, "pages": [page]})()
    _fake_pypdf(monkeypatch, reader)
    monkeypatch.setattr(docs, "_ocr_pdf", lambda raw: "")

    with pytest.raises(HTTPException) as exc:
        docs._extract_text(b"%PDF-1.4\n", ".pdf")
    assert exc.value.status_code == 400
    assert "scan" in exc.value.detail.lower()


# ── P3: saran balasan lanjutan (sudut pandang pengguna) ──


def test_parse_suggestions_keeps_user_voice_and_drops_questions():
    from backend.agent.agent import _parse_suggestions

    text = (
        "Berikut saran:\n"
        "1. Saya ingin aplikasi web saja\n"
        "2. Saya butuh integrasi ke aplikasi kasir\n"
        "3. Apakah bisa mobile?\n"
        "4. Saya ingin notifikasi WhatsApp otomatis"
    )
    out = _parse_suggestions(text)
    assert out == [
        "Saya ingin aplikasi web saja",
        "Saya butuh integrasi ke aplikasi kasir",
        "Saya ingin notifikasi WhatsApp otomatis",
    ]


def test_parse_suggestions_rejects_question_only_output():
    from backend.agent.agent import _parse_suggestions

    assert _parse_suggestions("Apakah bisa mobile?\nBerapa lama pengerjaan?") == []


def test_discovery_suggestions_are_client_voice_and_never_questions():
    from backend.agent.agent import _discovery_suggestions

    out = _discovery_suggestions(
        "Apakah aplikasi harus web atau mobile? Integrasi kasir bisa lewat API."
    )
    assert 0 < len(out) <= 3
    assert all(not s.endswith("?") for s in out), out
    assert all(s.lower().startswith(("saya", "sistem", "anggaran", "bisa", "tolong", "tim", "data")) for s in out), out


def test_discovery_suggestions_skip_topics_already_answered():
    from backend.agent.agent import _discovery_suggestions

    out = _discovery_suggestions(
        "Untuk integrasi kasir yang hanya bisa ekspor CSV, aplikasi web dan mobile tetap bisa dibuat.",
        user_said="Saya ingin web dan mobile, kasir saya hanya bisa ekspor CSV, integrasi?",
    )
    lowered = " ".join(out).lower()
    assert "web" not in lowered and "mobile" not in lowered
    assert "csv" not in lowered
    assert "integrasi" not in lowered


def test_suggestion_prompt_asks_for_user_voice_not_questions():
    from backend.agent.agent import _SUGGESTIONS_SYSTEM_PROMPT

    assert "sudut pandang pengguna" in _SUGGESTIONS_SYSTEM_PROMPT
    assert "Jangan menulis pertanyaan" in _SUGGESTIONS_SYSTEM_PROMPT
    assert "Saya" in _SUGGESTIONS_SYSTEM_PROMPT


def test_parse_suggestions_handles_empty():
    from backend.agent.agent import _parse_suggestions

    assert _parse_suggestions("") == []
    assert _parse_suggestions("   \n  ") == []

"""Uji aturan discovery yang bisa dijalankan tanpa memanggil model.

Tujuh skenario wajib: jawaban "tidak ada", jawaban tidak pasti, kebutuhan baru,
satu pertanyaan per giliran, ringkasan tidak berulang, asumsi estimasi, dan
brief tanpa data karangan.
"""

from backend.api.discovery import (
    _brief_to_markdown,
    _normalize_brief,
    _normalize_discovery_state,
    _sanitize_estimate,
)
from backend.knowledge.discovery_slots import (
    OPTIONAL_SLOTS,
    REQUIRED_SLOTS,
    SLOT_FILLED,
    SLOT_QUESTIONS,
    SLOT_UNKNOWN,
    QuestionTailGuard,
    assessment_gate,
    complaints_for,
    count_questions,
    derive_slots,
    detect_scope_change,
    enforce_single_question,
    ensure_estimate_assumption,
    join_sentences,
    next_question,
    normalize_question_marks,
    should_emit_summary,
)

# ── 1. "Tidak ada POS" tidak ditanyakan lagi ─────────────────────────────


def test_absent_answer_fills_current_system_so_pos_is_not_asked_again():
    slots = derive_slots({}, "Klien: Tidak ada POS, masih catat di buku.")

    assert slots["current_system"]["status"] == SLOT_FILLED
    # Slot berikutnya bergeser: sistem yang sudah dijawab tidak ditanya ulang.
    assert next_question(slots) != SLOT_QUESTIONS["current_system"]
    assert "kasir" not in next_question(slots).lower()
    assert "pos" not in next_question(slots).lower()


# ── 2. Jawaban tidak pasti tetap unknown, bukan terisi ───────────────────


def test_uncertain_answer_stays_unknown_with_reason():
    slots = derive_slots({}, "Klien: Untuk anggaran saya belum tahu.")

    assert slots["budget"]["status"] == SLOT_UNKNOWN
    assert slots["budget"]["acknowledged_unknown"] is True
    assert slots["budget"]["reason"]

    # Jawaban singkat "belum tahu" memakai topik pertanyaan terakhir konsultan.
    slots = derive_slots(
        {},
        "Konsultan: Sudah ada gambaran anggaran?\nKlien: Belum tahu.",
    )
    assert slots["budget"]["status"] == SLOT_UNKNOWN
    assert slots["budget"]["acknowledged_unknown"] is True


# ── 3. Kebutuhan baru membatalkan gate & memicu analisis ulang ───────────


def test_new_platform_after_budget_reopens_analysis():
    filled = {
        key: {
            "value": "nilai",
            "status": SLOT_FILLED,
            "reason": "",
            "acknowledged_unknown": False,
        }
        for key in REQUIRED_SLOTS
    }
    filled["budget"] = {
        "value": "Rp5-10 juta",
        "status": SLOT_FILLED,
        "reason": "",
        "acknowledged_unknown": False,
    }
    filled["platform"] = {
        "value": "web",
        "status": SLOT_FILLED,
        "reason": "",
        "acknowledged_unknown": False,
    }
    previous = _normalize_discovery_state({}, {"slots": filled})
    assert previous["discovery_stage"] == "assessment_ready"

    # Di tengah jalan klien menambah aplikasi mobile: gate ditutup lagi.
    changed = _normalize_discovery_state({}, previous, "Klien: Saya juga ingin aplikasi mobile.")

    assert changed["scope_change"]["required"] is True
    assert "platform" in changed["scope_change"]["reasons"][0]
    assert changed["gate"]["ready"] is False
    assert changed["discovery_stage"] == "solution_exploration"

    # Tanpa perubahan, tidak ada analisis ulang.
    same = detect_scope_change(changed, changed)
    assert same["required"] is False


# ── 4. Paling banyak satu pertanyaan per giliran ─────────────────────────


def test_single_question_is_enforced_deterministically():
    text = "Baik, saya paham. Apa nama usaha Anda? Sudah berapa lama? Apa tujuannya?"

    out = enforce_single_question(text)
    assert count_questions(out) == 1
    assert "Apa nama usaha Anda?" in out

    guard = QuestionTailGuard()
    streamed = "".join(guard.feed(char) for char in text) + guard.flush()
    assert streamed == text

    # Tanda tanya berulang dirapikan, termasuk pola "ini? ??".
    assert normalize_question_marks("ini? ??") == "ini?"
    assert "??" not in normalize_question_marks("Siapa PIC proyek ini? ??")
    assert count_questions(out) == 1

    # Batas antar-potongan stream: tanda penutup + huruf kapital diberi spasi.
    assert join_sentences("diperlukan.)Untuk") == "diperlukan.) Untuk"
    joined = join_sentences("Konteksnya jelas (seperti biasa.)Manfaatnya nyata.")
    assert ".)Manfaatnya" not in joined
    assert ".) Manfaatnya" in joined


# ── 5. Ringkasan hanya saat data berubah ─────────────────────────────────


def test_summary_only_when_data_changes():
    first = _normalize_discovery_state(
        {
            "business_profile": {
                "industry": {"value": "Laundry", "status": "confirmed"},
            }
        }
    )
    same = _normalize_discovery_state(
        {
            "business_profile": {
                "industry": {"value": "Laundry", "status": "confirmed"},
            }
        }
    )
    more = _normalize_discovery_state(
        {
            "business_profile": {
                "industry": {"value": "Laundry", "status": "confirmed"},
                "business_name": {"value": "Bersih Wangi", "status": "confirmed"},
            }
        }
    )

    assert should_emit_summary(first, same) is False
    assert should_emit_summary(first, more) is True


# ── 6. Angka perkiraan selalu disertai asumsi ────────────────────────────


def test_estimate_gets_conditional_assumption_once():
    text = "Perkiraan kasarnya Rp 15-25 juta untuk tahap awal."

    out = ensure_estimate_assumption(text)
    assert "asumsi" in out.lower()
    assert "berubah" in out.lower()
    assert ensure_estimate_assumption(out) == out

    guard = QuestionTailGuard()
    streamed = "".join(guard.feed(char) for char in text) + guard.flush()
    assert "asumsi" in streamed.lower()


# ── 7. Brief tidak memuat data yang tak pernah disebut ───────────────────


def test_brief_marks_unknown_and_does_not_invent_data():
    brief = _normalize_brief({"project_title": "Proyek tanpa data"})

    assert brief["problem"] == ""
    assert brief["goals"] == []
    assert brief["estimate"] == {"range": "", "timeline": "", "note": ""}
    assert brief["success_metrics"] == []
    assert brief["unknowns"] == []

    markdown = _brief_to_markdown(brief, "Toko A", "whatsapp", "0812")
    assert "## Belum diketahui" in markdown
    assert "belum diisi" in markdown
    assert "Rp" not in markdown  # tidak ada angka yang dikarang

    # Slot yang dikirim dari panel muncul apa adanya di bagian "Belum diketahui".
    with_unknowns = _normalize_brief({"unknowns": ["Anggaran", "Target tanggal"]})
    markdown = _brief_to_markdown(with_unknowns, "Toko A", "whatsapp", "0812")
    assert "- Anggaran" in markdown
    assert "- Target tanggal" in markdown

    # Slot "perlu dikonfirmasi" punya bagian sendiri (bukan dicampur).
    pending = _normalize_brief({"needs_confirmation": ["Ruang lingkup fase kedua"]})
    markdown = _brief_to_markdown(pending, "Toko A", "whatsapp", "0812")
    assert "## Perlu dikonfirmasi" in markdown
    assert "- Ruang lingkup fase kedua" in markdown


# ── 8. Aturan v2: kebutuhan dulu, contoh keluhan, slot & gate ────────────


def test_v2_slots_put_needs_before_technical_and_pic_last():
    assert REQUIRED_SLOTS == (
        "industry",
        "main_challenge",
        "main_objective",
        "current_system",
        "platform",
    )
    # PIC, budget, dan detail tambahan bersifat opsional (tidak memblokir brief).
    for key in ("business_name", "budget", "pic", "volume_per_day", "wait_time", "target_date", "scale"):
        assert key in OPTIONAL_SLOTS
        assert key not in REQUIRED_SLOTS


def test_industry_complaints_match_v2_examples():
    coffee = complaints_for("saya punya coffee shop")
    assert 3 <= len(coffee) <= 5
    assert any("antre" in item.lower() or "antri" in item.lower() for item in coffee)

    assert complaints_for("laundry kiloan")
    assert complaints_for("restoran keluarga")
    assert complaints_for("klinik gigi")
    assert complaints_for("toko ritel")
    # Industri tak dikenal: jangan mengarang contoh.
    assert complaints_for("perusahaan tambang") == []


def test_wait_time_needs_a_number_or_duration_not_a_complaint():
    complaint = derive_slots({}, "Klien: Pelanggan mengeluh antrean panjang.")
    assert complaint["wait_time"]["status"] == SLOT_UNKNOWN

    measured = derive_slots({}, "Klien: Mereka menunggu sekitar 20 menit.")
    assert measured["wait_time"]["status"] == SLOT_FILLED
    assert "20 menit" in measured["wait_time"]["value"]


def test_gate_ignores_optional_slots_and_requires_pic():
    slots = {
        key: {"value": "x", "status": SLOT_FILLED, "reason": "", "acknowledged_unknown": False}
        for key in REQUIRED_SLOTS
    }
    gate = assessment_gate(slots)
    assert gate["ready"] is True
    assert gate["missing"] == []

    # Platform belum ada: gerbang tertutup sampai info inti lengkap.
    del slots["platform"]
    gate = assessment_gate(slots)
    assert gate["ready"] is False
    assert "Platform yang diinginkan" in gate["missing"]


def test_brief_drops_invented_estimate_but_keeps_client_numbers():
    invented = _normalize_brief({"estimate": {"range": "15k-25k USD", "timeline": "3-5 bulan"}})
    out = _sanitize_estimate(invented, "Klien: tujuan kami dalam 6 bulan")
    assert out["estimate"]["range"] == ""
    assert out["estimate"]["timeline"] == ""
    assert "disepakati" in out["estimate"]["note"]

    # Angka yang benar-benar disebut klien tetap dipakai.
    from_client = _normalize_brief({"estimate": {"range": "Rp10-20jt"}})
    out = _sanitize_estimate(from_client, "Klien: anggaran kami Rp10-20 juta")
    assert out["estimate"]["range"] == "Rp10-20jt"


def test_consultant_prompt_contains_v2_guardrails_and_few_shots():
    from backend.knowledge.consultant import build_consultant_prompt

    prompt = build_consultant_prompt({"name": "ITZ"})
    for phrase in (
        "Discovery First",
        "Alur Adaptif",
        "DILARANG tanya PIC & budget",
        "Scope Guard",
        "Keamanan data",
        "[[ikon:",
        "inventory",
        "Layanan resmi ITZ",
    ):
        assert phrase.lower() in prompt.lower(), phrase
    assert "{brand}" not in prompt
    assert len(prompt.split()) < 1100


def test_max_questions_for_intent_is_adaptive():
    from backend.knowledge.discovery_slots import max_questions_for_intent

    assert max_questions_for_intent("saya punya coffee shop") == 1
    assert max_questions_for_intent("arsitektur RAG dan integrasi API seperti apa?") == 3
    assert max_questions_for_intent(" ".join(["kata"] * 30)) == 3


def test_question_tail_guard_preserves_multi_questions_when_allowed():
    from backend.knowledge.discovery_slots import QuestionTailGuard

    g = QuestionTailGuard(max_questions=3)
    out = g.feed("Ada dua opsi. Pertama? Kedua? ") + g.flush()
    assert "Pertama?" in out
    assert "Kedua?" in out


def test_discovery_prompt_includes_user_profile(monkeypatch):
    from backend.knowledge import context_builder as cb

    monkeypatch.setattr(
        cb,
        "_get_cached_configs",
        lambda: {
            "identity": {"name": "ITZ"},
            "personal": {},
            "personality": {},
            "comm": {"primary_language": "Bahasa Indonesia", "tone": "Lugas"},
            "sys_instr": {},
        },
    )
    monkeypatch.setattr(cb.DatabaseService, "get_app_settings", staticmethod(lambda: {}))
    monkeypatch.setattr(cb, "_retrieve_with_timeout", lambda *_a, **_k: {"chunks": [], "method": "none"})

    prompt = cb.build_system_prompt(
        "saya punya toko",
        [],
        user_profile={"display_name": "Budi", "goal": "Otomasi kasir", "first_chat": True},
        prompt_mode="discovery",
    )
    assert "Budi" in prompt
    assert "Otomasi kasir" in prompt


def test_runtime_config_clamps_temperature(monkeypatch):
    from backend.agent.agent import AgentOrchestrator
    from backend.database.db import DatabaseService

    monkeypatch.setattr(
        DatabaseService,
        "get_config_table",
        staticmethod(lambda _t: {"active_model": "m1", "provider": "groq", "temperature": 9.5}),
    )
    orch = AgentOrchestrator()
    rt = orch._resolve_runtime_config(None)
    assert rt["temperature"] == 2.0


def test_question_tail_guard_preserves_order_tables_code_and_spacing():
    from backend.knowledge.discovery_slots import QuestionTailGuard

    samples = [
        # Multiple questions
        "Pertama, pakai POS apa? Kedua, berapa cabang?",
        # Question followed by explanation
        "Sudah pakai API? Jawaban ini penting untuk menentukan integrasi.",
        # Markdown table with ? inside cell
        "| Aspek | Pertanyaan |\n|---|---|\n| Tim | Apakah ada admin DB? |\n\nLanjut ke fase berikutnya.",
        # Multi-paragraph
        "Paragraf satu.\n\nApakah siap lanjut?\n\nParagraf tiga tetap di posisi tiga.",
        # Code block
        "Cek:\n```python\nx = a if b else c  # kenapa?\n```\nSelesai.",
        # Indonesian punctuation & spacing
        "Jadi, bagaimana menurut Anda? Kami siap membantu.",
    ]
    for sample in samples:
        g = QuestionTailGuard(max_questions=1)
        # Split across arbitrary chunk boundaries
        chunks = [sample[i : i + 5] for i in range(0, len(sample), 5)]
        out = "".join(g.feed(c) for c in chunks) + g.flush()
        assert out == sample

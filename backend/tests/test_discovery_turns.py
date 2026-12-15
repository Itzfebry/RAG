"""Uji kepekaan giliran konsultan: sinyal klien, slot giliran ini, urutan bertanya.

Semua uji murni (tanpa model).
"""

from backend.knowledge.consultant import (
    ASK_ORDER,
    build_consultant_prompt,
    client_state_block,
    transcript_for_slots,
)
from backend.knowledge.discovery_slots import (
    REQUIRED_SLOTS,
    SLOT_FILLED,
    assessment_gate,
    derive_slots,
    detect_client_signals,
    needs_estimate_assumption,
    next_discovery_phase,
)

# ── Sinyal klien ─────────────────────────────────────────────────────────


def test_question_is_detected_so_the_answer_comes_first():
    assert "asks_question" in detect_client_signals("kalian bisa bikin aplikasi iOS juga?")
    assert "asks_question" in detect_client_signals("gimana cara integrasinya")
    # Pernyataan biasa bukan pertanyaan.
    assert "asks_question" not in detect_client_signals("pelanggan bisa pesan dari meja")


def test_price_signal_only_for_real_price_talk():
    assert "asks_price" in detect_client_signals("kira-kira berapa biayanya")
    assert "asks_price" not in detect_client_signals("saya tidak tahu berapa pelanggan per hari")


def test_user_who_is_still_talking_is_not_interrupted():
    assert "continuing" in detect_client_signals("ada 3 masalah, sebentar saya tulis dulu")
    assert "continuing" in detect_client_signals("masalah pertama soal stok...")
    # Kata sehari-hari tidak dianggap 'belum selesai'.
    assert "continuing" not in detect_client_signals("antrean terus panjang tiap weekend")


def test_impatient_and_brief_request_override_continuing():
    sig = detect_client_signals("udah langsung aja buatkan brief nya, males jawab banyak")
    assert "wants_brief" in sig
    assert "impatient" in sig
    assert "continuing" not in sig


def test_unsure_and_upset_and_human_signals():
    assert "unsure" in detect_client_signals("budget belum tau")
    assert "unsure" in detect_client_signals("saya bingung mulai dari mana")
    assert "upset" in detect_client_signals("saya kecewa sama vendor sebelumnya")
    assert "wants_human" in detect_client_signals("tolong hubungi admin saja")


# ── Slot dihitung ulang untuk giliran ini ───────────────────────────────


def test_budget_shorthand_and_pic_are_read_from_client_speech():
    slots = derive_slots({}, "Klien: budget sekitar 15jt\nKlien: Nama saya Budi")
    assert slots["budget"]["status"] == SLOT_FILLED
    assert slots["pic"]["value"] == "Budi"

    slots = derive_slots({}, "Klien: Saya Rina, pemilik klinik")
    assert slots["pic"]["value"].startswith("Rina")


def test_channel_name_is_never_read_as_a_person():
    slots = derive_slots({}, "Klien: kontak WhatsApp saja")
    assert slots["pic"]["status"] != SLOT_FILLED


def test_current_message_updates_missing_list_before_panel_catches_up():
    """Panel tertinggal satu giliran: pesan terbaru tetap harus dihitung."""
    state = {"business_profile": {"industry": {"value": "Coffee shop", "status": "confirmed"}}}
    stale = client_state_block(state)
    assert "Platform yang diinginkan" in stale
    # PIC dan kisaran anggaran tidak pernah ditanyakan di percakapan.
    assert "Kisaran anggaran" not in stale
    assert "Nama PIC" not in stale

    transcript = transcript_for_slots(
        [{"role": "user", "content": "saya punya coffee shop"}, {"role": "assistant", "content": "Lewat apa?"}],
        "lewat web saja",
    )
    fresh = client_state_block(state, transcript, "lewat web saja")
    missing_line = next(line for line in fresh.splitlines() if line.startswith("Slot wajib yang belum tercatat"))
    assert "Platform yang diinginkan" not in missing_line


def test_ask_order_is_needs_first_identity_last_and_covers_required_slots():
    assert set(ASK_ORDER) == set(REQUIRED_SLOTS)
    assert ASK_ORDER[0] == "industry"
    assert ASK_ORDER[-1] == "pic"
    assert ASK_ORDER.index("main_challenge") < ASK_ORDER.index("platform") < ASK_ORDER.index("budget")
    assert ASK_ORDER.index("business_name") > ASK_ORDER.index("budget")


def test_focus_names_challenge_before_company_name():
    state = {"business_profile": {"industry": {"value": "Coffee shop", "status": "confirmed"}}}
    block = client_state_block(state, "Klien: saya punya coffee shop", "saya punya coffee shop")
    assert "Fase aktif saat ini" in block
    target_line = next(line for line in block.splitlines() if line.startswith("Target info berikutnya"))
    assert "keluhan" in target_line.lower()


def test_adaptive_discovery_phases_prioritize_operational_and_technical_before_budget():
    state = {"business_profile": {"industry": {"value": "Coffee shop", "status": "confirmed"}}}
    transcript = (
        "Klien: saya ingin membuat pemesanan otomatis di coffee shop\nKlien: maunya ada sistem self order lewat web"
    )
    slots = derive_slots(state, transcript)
    assert next_discovery_phase(state, slots) == "operational_discovery"

    state["current_workflows"] = [{"value": "Pesanan masuk ke kasir", "status": "confirmed"}]
    assert next_discovery_phase(state, slots) == "technical_discovery"

    state["existing_systems"] = [{"value": "Sudah pakai POS", "status": "confirmed"}]
    assert next_discovery_phase(state, slots) in ("requirement_validation", "solution_design")


def test_ready_state_tells_model_to_stop_digging_and_offer_brief():
    slots_state = {
        "business_profile": {
            "business_name": {"value": "Kopi Senja", "status": "confirmed"},
            "industry": {"value": "Coffee shop", "status": "confirmed"},
        },
        "business_challenges": [{"value": "Antrean panjang", "status": "confirmed"}],
        "business_objectives": [{"value": "Pesan dari meja", "status": "confirmed"}],
    }
    transcript = "Klien: saya Budi, aplikasi mobile ya\nKonsultan: anggarannya?\nKlien: budget kami 15 juta"
    block = client_state_block(slots_state, transcript, "budget kami 15 juta")
    assert "Jangan menggali" in block
    assert "Fokus penggalian berikutnya" not in block


def test_long_first_message_fills_all_required_slots_immediately():
    msg = (
        "Klien: Saya Rina, pemilik klinik gigi Senyum Sehat di Bandung, 2 dokter. "
        "Pasien sering telat/no-show dan jadwal bentrok karena pendaftaran lewat WA dan dicatat di buku. "
        "Maunya ada sistem booking online di web, budget 20 juta, ingin jalan bulan depan."
    )
    slots = derive_slots({}, msg)
    gate = assessment_gate(slots)
    assert slots["business_name"]["value"] == "Senyum Sehat"
    assert slots["industry"]["value"] == "Klinik gigi"
    assert slots["pic"]["value"] == "Rina"
    assert slots["platform"]["value"] == "web"
    assert slots["budget"]["status"] == SLOT_FILLED
    assert slots["main_challenge"]["status"] == SLOT_FILLED
    assert slots["main_objective"]["status"] == SLOT_FILLED
    assert gate["ready"] is True
    assert gate["missing"] == []


def test_estimate_assumption_ignores_doc_counts_client_budget_echo_and_goal_horizon():
    assert needs_estimate_assumption("Untuk 2.000 dokumen atau puluhan ribu dokumen, pgvector memadai.") is False
    assert needs_estimate_assumption("Dalam 3-6 bulan ke depan, apa hasil yang ingin dicapai?") is False
    assert needs_estimate_assumption("Anda menyebutkan anggaran sekitar 15 juta rupiah.") is False
    assert needs_estimate_assumption("Saya mencatat sistem booking web dengan anggaran 20 juta rupiah.") is False
    assert needs_estimate_assumption("Perkiraan kasarnya Rp 15-25 juta untuk tahap awal.") is True
    assert needs_estimate_assumption("Estimasi pengerjaan sekitar 4-6 minggu untuk lingkup dasar.") is True


def test_off_topic_question_overrides_asks_question_signal():
    sig = detect_client_signals("kamu tau siapa presiden indonesia?")
    assert sig == ["off_topic"]


def test_colloquial_belum_tau_marks_budget_acknowledged_so_it_is_not_reasked():
    slots = derive_slots({}, "Klien: kayaknya aplikasi pesan lewat hp deh, budget belum tau")
    gate = assessment_gate(slots)
    assert slots["platform"]["value"] == "mobile"
    assert slots["budget"]["acknowledged_unknown"] is True
    assert "Kisaran anggaran" not in gate["missing"]
    assert "Kisaran anggaran" in gate["needs_confirmation"]


def test_last_consultant_question_is_tracked_to_prevent_verbatim_repeat():
    transcript = (
        "Klien: saya punya coffee shop\n"
        "Konsultan: Masalah apa yang paling sering mengganggu operasional Anda?\n"
        "Klien: sekitar 150 orang sehari"
    )
    block = client_state_block({}, transcript, "sekitar 150 orang sehari")
    assert "Pertanyaan terakhirmu di giliran sebelumnya" in block
    assert "Masalah apa yang paling sering mengganggu operasional Anda?" in block


def test_signal_guidance_is_injected_with_priority():
    block = client_state_block({}, "Klien: langsung aja buatkan brief", "langsung aja buatkan brief")
    assert "Sinyal pada pesan klien terbaru" in block
    assert "Brief" in block


def test_empty_everything_adds_nothing():
    assert client_state_block({}) == ""
    assert client_state_block(None, "", "") == ""


# ── Prompt: protokol giliran ada dan tidak saling bertentangan ──────────


def test_prompt_contains_turn_protocol_and_has_no_conflicting_length_rules():
    prompt = build_consultant_prompt({"name": "ITZ"})
    for phrase in (
        "Protokol Giliran",
        "Tidak memotong klien",
        "Peka terhadap sinyal klien",
        "Menggiring ke kebutuhan utama",
        "jawab langsung lebih dulu",
    ):
        assert phrase in prompt, phrase
    # Aturan lama yang bentrok (4-8 kalimat wajib vs 1-2 kalimat) sudah dihapus.
    assert "Beri respons berguna 4-8 kalimat" not in prompt
    assert "{brand}" not in prompt

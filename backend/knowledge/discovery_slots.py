"""Slot discovery + penjaga giliran konsultan (murni, tanpa model).

Semua aturan yang bisa diuji tanpa memanggil LLM ada di sini: daftar slot wajib,
status slot, gerbang "siap asesmen", deteksi jawaban tidak pasti, deteksi
kebutuhan baru, aturan satu pertanyaan per giliran, dan bahasa estimasi jujur.

Pemisahan sengaja:
- logika & status  -> modul ini (deterministik, cepat diuji)
- kalimat prompt   -> `knowledge/consultant.py` (hanya merangkai teks)

Modul ini tidak melakukan I/O dan tidak mengimpor apa pun dari backend lain.
"""

from __future__ import annotations

import re

# ── Daftar slot ──────────────────────────────────────────────────────────

# Urutan wajib mengikuti alur v2: kebutuhan dulu, data teknis belakangan, dan
# nama PIC paling akhir (form brief juga menanyakannya).
REQUIRED_SLOTS: tuple[str, ...] = (
    "business_name",
    "industry",
    "main_challenge",
    "main_objective",
    "platform",
    "budget",
    "pic",
)
OPTIONAL_SLOTS: tuple[str, ...] = (
    "volume_per_day",
    "wait_time",
    "current_system",
    "target_date",
    "scale",
)
SLOT_ORDER: tuple[str, ...] = REQUIRED_SLOTS + OPTIONAL_SLOTS

SLOT_LABELS: dict[str, str] = {
    "business_name": "Nama usaha",
    "pic": "Nama PIC",
    "industry": "Jenis usaha",
    "scale": "Skala",
    "volume_per_day": "Volume per hari",
    "wait_time": "Waktu tunggu",
    "main_challenge": "Keluhan utama",
    "main_objective": "Tujuan utama",
    "current_system": "Sistem saat ini",
    "budget": "Kisaran anggaran",
    "target_date": "Target tanggal",
    "platform": "Platform yang diinginkan",
}

# Satu pertanyaan per slot, dalam bahasa operasional (bukan istilah teknis).
SLOT_QUESTIONS: dict[str, str] = {
    "business_name": "Nama usaha Anda apa?",
    "pic": "Siapa nama yang bisa kami hubungi untuk tindak lanjut?",
    "industry": "Usaha Anda bergerak di bidang apa?",
    "scale": "Saat ini ada berapa cabang atau berapa orang di tim?",
    "volume_per_day": "Kira-kira berapa pelanggan atau pesanan yang dilayani per hari?",
    "wait_time": "Biasanya pelanggan menunggu berapa lama?",
    "main_challenge": "Keluhan mana yang paling mengganggu operasional sekarang?",
    "main_objective": "Hasil apa yang paling Anda inginkan dalam 3 sampai 6 bulan?",
    "current_system": "Sekarang pencatatan dan pekerjaan itu dilakukan dengan apa?",
    "budget": "Sudah ada gambaran kisaran anggaran untuk tahap awal?",
    "target_date": "Kapan Anda ingin ini mulai terpakai?",
    "platform": "Nanti dipakai lewat apa: web, aplikasi ponsel, atau keduanya?",
}

# ── Contoh keluhan per industri (v2 bagian 4) ────────────────────────────
# Dipakai prompt untuk membantu klien mengenali masalahnya, bukan untuk
# dibacakan semua sekaligus. Kunci dicocokkan sebagai substring.
_COFFEE = (
    "Antrian saat jam sibuk sehingga pelanggan menunggu lama.",
    "Pesanan salah atau tertukar antara kasir, barista, dan dapur.",
    "Pelanggan sering bertanya menu, promo, atau jam buka lewat chat dan telepon.",
    "Sulit tahu menu mana yang paling laris atau stok yang habis.",
    "Reservasi meja atau pesanan online belum terkelola rapi.",
)
_LAUNDRY = (
    "Pelanggan menanyakan status cucian berulang kali.",
    "Pesan di luar jam kerja tidak terjawab.",
    "Pencatatan order dan pembayaran masih manual.",
    "Sulit melacak cucian yang belum diambil.",
)
_RESTAURANT = (
    "Antrian dapur saat jam makan.",
    "Pesanan tidak sinkron antara meja dan dapur.",
    "Reservasi bentrok.",
    "Laporan penjualan harian dihitung manual.",
)
_CLINIC = (
    "Jadwal janji temu sering bentrok.",
    "Pasien menanyakan jadwal lewat telepon.",
    "Data pasien tersebar di beberapa catatan.",
)
_RETAIL = (
    "Stok tidak sinkron antarcabang.",
    "Pelanggan bertanya ketersediaan barang.",
    "Pembelian online dan toko fisik tidak tercatat jadi satu.",
)

INDUSTRY_COMPLAINTS: dict[str, tuple[str, ...]] = {
    "coffee": _COFFEE,
    "kafe": _COFFEE,
    "cafe": _COFFEE,
    "laundry": _LAUNDRY,
    "restoran": _RESTAURANT,
    "restaurant": _RESTAURANT,
    "klinik": _CLINIC,
    "kesehatan": _CLINIC,
    "retail": _RETAIL,
    "ritel": _RETAIL,
    "toko": _RETAIL,
}


def complaints_for(industry: str) -> list[str]:
    """Contoh keluhan untuk industri yang disebut klien (kosong bila tak dikenal)."""
    text = str(industry or "").lower()
    for key, items in INDUSTRY_COMPLAINTS.items():
        if key in text:
            return list(items)
    return []

SLOT_FILLED = "filled"
SLOT_UNKNOWN = "unknown"
SLOT_NEEDS_CONFIRMATION = "needs_confirmation"

# ── Glosarium operasional ────────────────────────────────────────────────
# Istilah yang sering muncul di jawaban konsultan tetapi asing bagi pemilik
# usaha. Prompt memakai daftar ini untuk menjelaskan singkat saat pertama muncul.
GLOSSARY: dict[str, str] = {
    "POS": "mesin atau aplikasi kasir tempat transaksi dicatat",
    "KDS": "layar dapur yang menampilkan pesanan masuk",
    "API": "jalur resmi agar dua aplikasi bisa saling bertukar data",
    "push notification": "pesan yang muncul di layar ponsel walau aplikasi tidak dibuka",
    "webhook": "kabar otomatis yang dikirim satu aplikasi ke aplikasi lain saat ada kejadian",
    "dashboard": "satu halaman ringkas berisi angka dan status utama",
    "CRM": "catatan terpusat tentang pelanggan dan riwayatnya",
    "ERP": "sistem yang menyatukan stok, penjualan, dan keuangan",
    "RAG": "chatbot yang menjawab dari dokumen milik sendiri",
    "database": "tempat data disimpan rapi dan bisa dicari cepat",
    "hosting": "tempat aplikasi berjalan agar bisa diakses lewat internet",
    "integrasi": "menyambungkan sistem lama dan baru agar datanya mengalir",
}

# ── Pola teks ────────────────────────────────────────────────────────────

_UNCERTAIN_RE = re.compile(
    r"\b(?:tidak|gak|nggak|belum)\s+(?:tahu|tentu|yakin|terhitung|dihitung)\b"
    r"|\bbelum\s+(?:pernah\s+)?(?:menghitung|dihitung|sempat\s+menghitung)\b"
    r"|\b(?:tidak|belum)\s+ada\s+(?:hitungan|angkanya|angkanya)\b",
    re.IGNORECASE,
)

_ABSENT_RE = re.compile(
    r"\b(?:tidak|gak|nggak|belum)\s+ada\b[^.!?\n]{0,60}\b(?:pos|kasir|sistem|aplikasi|komputer|pencatatan|cctv)\b",
    re.IGNORECASE,
)

_MONEY_RE = re.compile(r"\brp\b|\bjuta\b|\bribu\b|\bmiliar\b|\bmilyar\b", re.IGNORECASE)
_DURATION_RE = re.compile(r"\b(minggu|bulan|tahun|hari kerja)\b", re.IGNORECASE)
_DIGIT_RE = re.compile(r"\d")

_MONTHS = (
    "januari",
    "februari",
    "maret",
    "april",
    "mei",
    "juni",
    "juli",
    "agustus",
    "september",
    "oktober",
    "november",
    "desember",
)

# Kata kunci per slot untuk menempelkan jawaban "belum tahu" ke slot yang benar.
SLOT_KEYWORDS: dict[str, tuple[str, ...]] = {
    "budget": ("anggaran", "budget", "dana", "biaya", "harga", "modal"),
    "target_date": ("target", "tenggat", "deadline", "kapan", *list(_MONTHS)),
    "volume_per_day": (
        "per hari",
        "sehari",
        "per minggu",
        "per bulan",
        "pesanan",
        "pelanggan",
        "transaksi",
        "reservasi",
        "antrean",
    ),
    "scale": ("cabang", "outlet", "karyawan", "tim", "orang"),
    "current_system": (
        "pos",
        "kasir",
        "spreadsheet",
        "excel",
        "buku",
        "sistem",
        "aplikasi",
        "pencatatan",
    ),
    "platform": ("aplikasi", "mobile", "ponsel", "android", "ios", "web", "website"),
    "wait_time": ("waktu tunggu", "menunggu", "antre", "antri", "dilayani", "respons"),
}

_PLATFORM_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("web", re.compile(r"\b(web|website|situs|browser)\b", re.IGNORECASE)),
    ("mobile", re.compile(r"\b(mobile|ponsel|hp|android|ios)\b", re.IGNORECASE)),
)

_PIC_RE = re.compile(
    r"\b(?:nama saya|saya|pic(?:nya)?|penanggung jawab|kontak)\s*[:\-]?\s*"
    r"([A-Z][\w'.-]*(?:\s+[A-Z][\w'.-]*){0,2})"
)

# Kalimat tanya: '?' di akhir kalimat, di luar blok kode.


# ── Util ─────────────────────────────────────────────────────────────────


def _clean(value: object, limit: int = 200) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    return text[:limit]


def _user_text(transcript: str) -> str:
    """Ambil hanya ucapan klien dari transkrip berformat 'Klien: ...'."""
    lines = []
    for line in str(transcript or "").splitlines():
        if line.strip().lower().startswith("klien:"):
            lines.append(line.split(":", 1)[1].strip())
    return "\n".join(lines)


def _last_assistant_text(transcript: str) -> str:
    """Pertanyaan terakhir konsultan: konteks untuk jawaban 'belum tahu' singkat."""
    last = ""
    for line in str(transcript or "").splitlines():
        if line.strip().lower().startswith("konsultan:"):
            last = line.split(":", 1)[1].strip()
    return last


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s.strip()]


def _sentence_with(text: str, patterns: tuple[str, ...] | tuple[re.Pattern[str], ...], *, digit: bool = False) -> str:
    for sentence in _sentences(text):
        if digit and not _DIGIT_RE.search(sentence):
            continue
        for pattern in patterns:
            if isinstance(pattern, re.Pattern):
                if pattern.search(sentence):
                    return sentence
            elif pattern in sentence.lower():
                return sentence
    return ""


def _slot(value: str, status: str = SLOT_FILLED, reason: str = "", *, ack: bool = False) -> dict:
    return {
        "value": _clean(value, 160),
        "status": status,
        "reason": _clean(reason, 160),
        "acknowledged_unknown": ack,
    }


def _from_item(item: object) -> dict:
    """Satu item state (challenge/objective/system) -> isi slot."""
    if not isinstance(item, dict):
        return {}
    value = _clean(item.get("value"), 160)
    if not value:
        return {}
    if str(item.get("status") or "") == "needs_validation":
        return _slot(value, SLOT_NEEDS_CONFIRMATION, _clean(item.get("evidence")) or "perlu dikonfirmasi")
    return _slot(value)


def _platforms(text: str) -> list[str]:
    found = [name for name, pattern in _PLATFORM_PATTERNS if pattern.search(text)]
    return found


# ── Slot dari state + transkrip ──────────────────────────────────────────


def derive_slots(
    state: dict | None,
    transcript: str = "",
    previous_slots: dict | None = None,
) -> dict[str, dict]:
    """Bangun status 11 slot: isi dari state, lengkapi dari ucapan klien.

    Aturan penting:
    - hanya ucapan klien yang dipakai sebagai bukti (bukan pertanyaan konsultan);
    - slot yang sudah ada tidak dikosongkan bila ekstraksi baru tidak menyebutnya;
    - jawaban "tidak tahu / belum dihitung" dicatat sebagai perlu konfirmasi,
      bukan terisi.
    """
    state = state if isinstance(state, dict) else {}
    previous_slots = previous_slots if isinstance(previous_slots, dict) else {}
    profile = state.get("business_profile") if isinstance(state.get("business_profile"), dict) else {}
    text = _user_text(transcript)

    slots: dict[str, dict] = {}

    def keep_previous(key: str) -> dict:
        prev = previous_slots.get(key)
        if isinstance(prev, dict) and (
            str(prev.get("status") or "") != SLOT_UNKNOWN or prev.get("acknowledged_unknown")
        ):
            return {
                "value": _clean(prev.get("value"), 160),
                "status": str(prev.get("status") or SLOT_UNKNOWN),
                "reason": _clean(prev.get("reason"), 160),
                "acknowledged_unknown": bool(prev.get("acknowledged_unknown")),
            }
        return _slot("", SLOT_UNKNOWN)

    # 1) Slot yang dipetakan langsung dari state terstruktur.
    for key, field in (
        ("business_name", "business_name"),
        ("industry", "industry"),
        ("scale", "business_scale"),
    ):
        data = profile.get(field) if isinstance(profile.get(field), dict) else {}
        value = _clean(data.get("value"), 160)
        if value:
            status = (
                SLOT_NEEDS_CONFIRMATION
                if str(data.get("status") or "") == "needs_validation"
                else SLOT_FILLED
            )
            slots[key] = _slot(value, status, "perlu dikonfirmasi" if status != SLOT_FILLED else "")
        else:
            slots[key] = keep_previous(key)

    for key, section in (
        ("main_challenge", "business_challenges"),
        ("main_objective", "business_objectives"),
        ("current_system", "existing_systems"),
    ):
        items = state.get(section) if isinstance(state.get(section), list) else []
        filled = next((slot for slot in (_from_item(i) for i in items) if slot), None)
        if not filled and section == "existing_systems":
            workflows = state.get("current_workflows") if isinstance(state.get("current_workflows"), list) else []
            filled = next((slot for slot in (_from_item(i) for i in workflows) if slot), None)
        slots[key] = filled or keep_previous(key)

    # 2) Slot yang dibaca dari ucapan klien (tanpa menebak).
    absent = _sentence_with(text, (_ABSENT_RE,))
    if absent and slots["current_system"]["status"] != SLOT_FILLED:
        slots["current_system"] = _slot(f"{absent} (menurut klien tidak ada)", SLOT_FILLED)

    pic = ""
    match = _PIC_RE.search(text)
    if match:
        pic = match.group(1)
    slots["pic"] = _slot(pic) if pic else keep_previous("pic")

    platforms = _platforms(text)
    if platforms:
        slots["platform"] = _slot(", ".join(platforms))
    else:
        slots["platform"] = keep_previous("platform")

    volume = _sentence_with(text, SLOT_KEYWORDS["volume_per_day"], digit=True)
    slots["volume_per_day"] = _slot(volume) if volume else keep_previous("volume_per_day")

    # Waktu tunggu hanya dianggap terisi bila ada angka atau satuan durasi;
    # keluhan "antrean panjang" bukan data waktu tunggu.
    wait = _sentence_with(text, SLOT_KEYWORDS["wait_time"])
    if wait and not (_DIGIT_RE.search(wait) or _DURATION_RE.search(wait)):
        wait = ""
    slots["wait_time"] = _slot(wait) if wait else keep_previous("wait_time")

    budget = _sentence_with(text, SLOT_KEYWORDS["budget"])
    if budget and not _MONEY_RE.search(budget):
        budget = ""
    slots["budget"] = _slot(budget) if budget else keep_previous("budget")

    temporal = _sentence_with(text, SLOT_KEYWORDS["target_date"])
    if temporal and not (_DURATION_RE.search(temporal) or any(m in temporal.lower() for m in _MONTHS)):
        temporal = ""
    slots["target_date"] = _slot(temporal) if temporal else keep_previous("target_date")

    # 3) Jawaban tidak pasti: jangan pernah naik jadi "terisi".
    context = _last_assistant_text(transcript).lower()
    for sentence in _sentences(text):
        if not _UNCERTAIN_RE.search(sentence):
            continue
        low = sentence.lower()
        target = next(
            (key for key, words in SLOT_KEYWORDS.items() if any(word in low for word in words)),
            "",
        )
        # "Belum tahu" tanpa menyebut topik: pakai topik pertanyaan terakhir.
        if not target:
            target = next(
                (key for key, words in SLOT_KEYWORDS.items() if any(word in context for word in words)),
                "",
            )
        if not target or slots.get(target, {}).get("status") == SLOT_FILLED:
            continue
        slots[target] = _slot(
            slots.get(target, {}).get("value", ""),
            SLOT_UNKNOWN,
            "klien menyebut belum tahu / belum dihitung",
            ack=True,
        )

    # 4) Kunci sesuai urutan + label (dipakai UI & prompt).
    ordered: dict[str, dict] = {}
    for key in SLOT_ORDER:
        slot = slots.get(key) or _slot("", SLOT_UNKNOWN)
        ordered[key] = {"key": key, "label": SLOT_LABELS[key], **slot}
    return ordered


# ── Gerbang asesmen ──────────────────────────────────────────────────────


def assessment_gate(slots: dict | None) -> dict:
    """Siap asesmen hanya bila tiap slot wajib sudah dijawab atau dicatat.

    Yang menahan gerbang hanya slot yang belum pernah disentuh. Jawaban
    "belum tahu" tetap berstatus `unknown` tetapi `acknowledged_unknown`
    dihitung sudah dicatat, jadi masuk `needs_confirmation` (akan muncul di
    brief sebagai "belum diketahui") dan tidak memblokir asesmen.
    """
    slots = slots if isinstance(slots, dict) else {}
    missing: list[str] = []
    pending: list[str] = []
    for key in REQUIRED_SLOTS:
        slot = slots.get(key) if isinstance(slots.get(key), dict) else {}
        status = str(slot.get("status") or SLOT_UNKNOWN)
        label = SLOT_LABELS[key]
        if status == SLOT_FILLED:
            continue
        if status == SLOT_UNKNOWN and slot.get("acknowledged_unknown"):
            pending.append(label)
            continue
        if status == SLOT_NEEDS_CONFIRMATION and str(slot.get("reason") or "").strip():
            pending.append(label)
            continue
        missing.append(label)

    def _open(key: str) -> bool:
        slot = slots.get(key) if isinstance(slots.get(key), dict) else {}
        status = str(slot.get("status") or SLOT_UNKNOWN)
        if status == SLOT_UNKNOWN:
            return not slot.get("acknowledged_unknown")
        return status == SLOT_NEEDS_CONFIRMATION and not str(slot.get("reason") or "").strip()

    next_slot = next((k for k in REQUIRED_SLOTS if _open(k)), "")
    return {
        "ready": not missing,
        "missing": missing,
        "needs_confirmation": pending,
        "next_slot": next_slot,
    }


def next_question(slots: dict | None) -> str:
    gate = assessment_gate(slots)
    return SLOT_QUESTIONS.get(gate["next_slot"], "") if gate["next_slot"] else ""


# ── Ringkasan hanya saat berubah ─────────────────────────────────────────


def _signature(state: dict | None) -> tuple:
    """Sidik data yang benar-benar berubah (bukan sekadar jumlah giliran)."""
    if not isinstance(state, dict):
        return ()
    parts: list[str] = [str(state.get("discovery_stage") or "")]
    profile = state.get("business_profile") if isinstance(state.get("business_profile"), dict) else {}
    for key, value in profile.items():
        if isinstance(value, dict) and value.get("value"):
            parts.append(f"{key}={value['value']}")
    for section in (
        "business_challenges",
        "business_objectives",
        "current_workflows",
        "existing_systems",
        "technology_opportunities",
    ):
        items = state.get(section) if isinstance(state.get(section), list) else []
        parts.append(section + ":" + "|".join(str(i.get("value")) for i in items if isinstance(i, dict)))
    slots = state.get("slots") if isinstance(state.get("slots"), dict) else {}
    for key in REQUIRED_SLOTS:
        slot = slots.get(key) if isinstance(slots.get(key), dict) else {}
        parts.append(f"{key}={slot.get('value') or ''}")
    return tuple(parts)


def should_emit_summary(previous: dict | None, state: dict | None) -> bool:
    """Ringkasan hanya saat data/fase berubah, bukan tiap giliran."""
    if not isinstance(previous, dict):
        return False
    return _signature(previous) != _signature(state)


# ── Kebutuhan baru memicu analisis ulang ─────────────────────────────────


def detect_scope_change(previous: dict | None, state: dict | None, transcript: str = "") -> dict:
    """Deteksi kebutuhan baru di akhir percakapan (platform/tujuan berubah)."""
    if (
        not isinstance(previous, dict)
        or not isinstance(previous.get("slots"), dict)
        or not isinstance(state, dict)
    ):
        return {"required": False, "reasons": []}

    prev_slots = previous.get("slots") if isinstance(previous.get("slots"), dict) else {}
    new_slots = state.get("slots") if isinstance(state.get("slots"), dict) else {}
    reasons: list[str] = []

    prev_platform = str((prev_slots.get("platform") or {}).get("value") or "").lower()
    new_platform = str((new_slots.get("platform") or {}).get("value") or "").lower()
    budget_known = str((prev_slots.get("budget") or {}).get("status") or "") == SLOT_FILLED
    added = [p for p in re.split(r",\s*", new_platform) if p and p not in prev_platform]
    if budget_known:
        if added:
            reasons.append("kebutuhan platform baru: " + ", ".join(added))
        elif new_platform and new_platform != prev_platform:
            reasons.append(f"platform berubah dari {prev_platform or 'belum ada'} ke {new_platform}")

    prev_objective = str((prev_slots.get("main_objective") or {}).get("value") or "")
    new_objective = str((new_slots.get("main_objective") or {}).get("value") or "")
    if prev_objective and new_objective and prev_objective != new_objective:
        reasons.append("tujuan utama berubah")

    prev_objectives = previous.get("business_objectives") if isinstance(previous.get("business_objectives"), list) else []
    new_objectives = state.get("business_objectives") if isinstance(state.get("business_objectives"), list) else []
    added_objectives = [
        str(i.get("value"))
        for i in new_objectives
        if isinstance(i, dict) and str(i.get("value")) not in {str(p.get("value")) for p in prev_objectives}
    ]
    if added_objectives:
        reasons.append("tujuan baru: " + "; ".join(added_objectives[:3]))

    return {"required": bool(reasons), "reasons": reasons}


# ── Satu pertanyaan per giliran & bahasa estimasi ────────────────────────

_ESTIMATE_ASSUMPTION = (
    "Perkiraan awal ini memakai asumsi lingkup dan data seperti yang dibahas; "
    "angkanya bisa berubah bila salah satunya berbeda."
)
_QUESTION_RUN_RE = re.compile(r"\?(?:\s*\?)+")


def normalize_question_marks(text: str) -> str:
    """Rapikan tanda tanya berulang: 'ini? ??' -> 'ini?'."""
    return _QUESTION_RUN_RE.sub("?", str(text or ""))


_TIGHT_JOIN_RE = re.compile(r"([!?)])(?=[A-Z])")


def join_sentences(text: str) -> str:
    """Beri spasi saat dua potongan tersambung tanpa pemisah: 'ini.)Lalu' -> 'ini.) Lalu'.

    Batas antar-potongan stream tidak melewati `_clean_chunk` per-kata, jadi
    spasi bisa hilang di antara tanda baca penutup dan kalimat berikutnya.
    """
    return _TIGHT_JOIN_RE.sub(r"\1 ", str(text or ""))

_ESTIMATE_CUE_RE = re.compile(
    r"\brp\s?[\d.,]+|\b(?:puluhan|ratusan|belasan)\s+(?:juta|ribu|miliar)\b"
    r"|\d[\d.,]*\s*(?:juta|ribu|miliar|milyar)\b"
    r"|\d[\d.,]*\s*-\s*\d[\d.,]*\s*(?:juta|minggu|bulan|tahun)\b",
    re.IGNORECASE,
)
_ASSUMPTION_RE = re.compile(r"\basumsi\b|\bperkiraan awal\b|\bdapat berubah\b", re.IGNORECASE)


def needs_estimate_assumption(text: str) -> bool:
    return bool(_ESTIMATE_CUE_RE.search(str(text or "")))


def has_assumption(text: str) -> bool:
    return bool(_ASSUMPTION_RE.search(str(text or "")))


def ensure_estimate_assumption(text: str) -> str:
    """Tambahkan kalimat bersyarat bila ada angka biaya/waktu tanpa asumsi."""
    body = str(text or "")
    if not body.strip() or not needs_estimate_assumption(body) or has_assumption(body):
        return body
    sep = "" if body.endswith((" ", "\n")) else " "
    return f"{body}{sep}{_ESTIMATE_ASSUMPTION}"


def _code_mask(text: str) -> list[bool]:
    """Tandai posisi karakter yang berada di blok kode ```...``` atau `inline`."""
    mask = [False] * len(text)
    in_fence = False
    i = 0
    while i < len(text):
        if text.startswith("```", i):
            in_fence = not in_fence
            for j in range(i, min(i + 3, len(text))):
                mask[j] = True
            i += 3
            continue
        if in_fence:
            mask[i] = True
            i += 1
            continue
        if text[i] == "`":
            end = text.find("`", i + 1)
            if end == -1:
                i += 1
                continue
            for j in range(i, end + 1):
                mask[j] = True
            i = end + 1
            continue
        i += 1
    return mask


def count_questions(text: str) -> int:
    """Jumlah kalimat tanya (di luar blok kode dan inline code)."""
    body = str(text or "")
    mask = _code_mask(body)
    count = 0
    for match in re.finditer(r"\?+", body):
        if not mask[match.start()]:
            count += 1
    return count


def _question_spans(text: str) -> list[tuple[int, int]]:
    mask = _code_mask(text)
    spans: list[tuple[int, int]] = []
    for match in re.finditer(r"[^.!?\n]*\?(?=[\s\"')\]]|$)", text):
        if mask[match.start()]:
            continue
        spans.append((match.start(), match.end()))
    return spans


def enforce_single_question(text: str) -> str:
    """Sisakan satu pertanyaan per balasan; sisanya dibuang.

    Dipakai sebagai jaring pengaman deterministik. Kalimat non-tanya tidak
    disentuh, jadi isi jawaban tetap utuh.
    """
    body = str(text or "")
    spans = _question_spans(body)
    if len(spans) <= 1:
        return body
    out: list[str] = []
    last = 0
    for start, end in spans[1:]:
        out.append(body[last:start])
        last = end
    out.append(body[last:])
    cleaned = "".join(out)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return normalize_question_marks(cleaned.strip())


class QuestionTailGuard:
    """Penjaga giliran untuk jalur streaming.

    Kalimat biasa dilepas langsung (latensi tetap), sedangkan kalimat tanya
    ditahan sampai giliran selesai supaya hanya pertanyaan pertama yang terkirim.
    Kalimat berisi angka estimasi mendapat kalimat asumsi sebelum pertanyaan.
    """

    def __init__(self) -> None:
        self._buf = ""
        self._held: list[str] = []
        self._full: list[str] = []

    def feed(self, chunk: str) -> str:
        self._buf += str(chunk or "")
        out: list[str] = []
        while True:
            match = re.search(r"[.!?]+(?=\s)", self._buf)
            if not match:
                break
            end = match.end()
            # Sertakan spasi setelah tanda baca ke kalimat yang dilepas.
            while end < len(self._buf) and self._buf[end] in " \t\n":
                end += 1
            sentence, self._buf = self._buf[:end], self._buf[end:]
            self._full.append(sentence)
            if self._is_question(sentence):
                if not self._held:
                    self._held.append(sentence)
            else:
                out.append(sentence)
        return join_sentences("".join(out))

    def flush(self) -> str:
        tail = self._buf
        self._buf = ""
        if tail:
            self._full.append(tail)
            if self._is_question(tail):
                if not self._held:
                    self._held.append(tail.strip())
                tail = ""
        body = "".join(self._full)
        out = tail
        if needs_estimate_assumption(body) and not has_assumption(body):
            out += ("" if out.endswith((" ", "\n")) else " ") + _ESTIMATE_ASSUMPTION + " "
        if self._held:
            out += self._held[0].lstrip()
        self._held.clear()
        self._full.clear()
        return join_sentences(normalize_question_marks(out))

    @staticmethod
    def _is_question(sentence: str) -> bool:
        stripped = sentence.strip().rstrip("\"')]")
        return stripped.endswith("?")

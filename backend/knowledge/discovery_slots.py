"""State machine & guardrail discovery konsultan ITZ (murni, tanpa I/O atau LLM).

Single Source of Truth untuk seluruh alur discovery:
- Kontrak slot wajib (fokus masalah & operasional — tanpa PIC dan tanpa budget)
- Ekstraksi ringan dari state + ucapan klien terbaru
- Gerbang kesiapan brief (`assessment_gate`) yang selaras antara backend, prompt, dan UI
- State machine 6 fase Adaptive Requirement Discovery (`next_discovery_phase`)
- Deteksi sinyal perilaku klien per giliran (`detect_client_signals`)
- Guardrail streaming (`QuestionTailGuard`, anti-estimasi karangan, rapikan tanda baca)
"""

from __future__ import annotations

import re

# ── Kontrak Slot (Single Source of Truth) ────────────────────────────────
# Fokus penuh pada pemahaman masalah & operasional klien.
# `budget` dan `pic` bersifat opsional: PIC diisi klien di form tombol Brief,
# sedangkan estimasi biaya disusun tim setelah brief (tidak ditanyakan di chat).

REQUIRED_SLOTS: tuple[str, ...] = (
    "industry",
    "main_challenge",
    "main_objective",
    "current_system",
    "platform",
)
OPTIONAL_SLOTS: tuple[str, ...] = (
    "business_name",
    "scale",
    "volume_per_day",
    "wait_time",
    "target_date",
    "budget",
    "pic",
)
SLOT_ORDER: tuple[str, ...] = REQUIRED_SLOTS + OPTIONAL_SLOTS
NATURAL_ASK_ORDER: tuple[str, ...] = REQUIRED_SLOTS

SLOT_LABELS: dict[str, str] = {
    "industry": "Jenis usaha",
    "main_challenge": "Masalah utama",
    "main_objective": "Tujuan utama",
    "current_system": "Alur & sistem saat ini",
    "platform": "Platform yang diinginkan",
    "business_name": "Nama usaha",
    "scale": "Skala usaha",
    "volume_per_day": "Volume per hari",
    "wait_time": "Waktu tunggu",
    "target_date": "Target waktu",
    "budget": "Kisaran anggaran",
    "pic": "Nama PIC",
}

SLOT_QUESTIONS: dict[str, str] = {
    "industry": "Usaha Anda bergerak di bidang apa?",
    "main_challenge": "Hambatan operasional mana yang paling mengganggu saat ini?",
    "main_objective": "Hasil utama apa yang paling ingin Anda capai dari perbaikan ini?",
    "current_system": "Saat ini pencatatan dan alur kerja hariannya berjalan dengan alat apa?",
    "platform": "Nantinya solusi ini paling nyaman dipakai lewat web, aplikasi ponsel, atau WhatsApp?",
    "business_name": "Nama usaha Anda apa?",
    "scale": "Saat ini ada berapa cabang atau berapa orang di tim?",
    "volume_per_day": "Kira-kira berapa pesanan atau pelanggan yang dilayani per hari?",
    "wait_time": "Biasanya pelanggan menunggu berapa lama?",
    "target_date": "Kapan Anda ingin solusi ini mulai dipakai?",
    "budget": "Sudah ada gambaran kisaran anggaran untuk tahap awal?",
    "pic": "Siapa nama yang bisa kami hubungi untuk tindak lanjut?",
}

SLOT_FILLED = "filled"
SLOT_UNKNOWN = "unknown"
SLOT_NEEDS_CONFIRMATION = "needs_confirmation"

# ── Contoh keluhan per industri (disuntikkan dinamis HANYA saat keluhan kosong) ─

_COFFEE = (
    "Antrean kasir saat jam sibuk sehingga pelanggan menunggu lama.",
    "Pesanan tertukar antara kasir, barista, dan dapur.",
    "Pelanggan sering bertanya menu, promo, atau jam buka lewat chat.",
    "Sulit memantau menu terlaris dan stok bahan baku.",
)
_LAUNDRY = (
    "Pelanggan menanyakan status cucian berulang kali lewat chat.",
    "Pencatatan order dan pembayaran masih manual atau terpisah antar cabang.",
    "Sulit melacak cucian yang sudah selesai tetapi belum diambil.",
)
_RESTAURANT = (
    "Antrean dapur menumpuk saat jam makan.",
    "Pesanan tidak sinkron antara meja, kasir, dan dapur.",
    "Laporan penjualan dan stok bahan dihitung manual.",
)
_CLINIC = (
    "Jadwal janji temu dokter sering bentrok.",
    "Pasien sering terlambat atau tidak datang (no-show).",
    "Data pasien tersebar di buku catatan dan chat WhatsApp.",
)
_RETAIL = (
    "Stok sering selisih antara toko fisik, marketplace, dan catatan.",
    "Admin kewalahan menjawab pertanyaan ketersediaan barang.",
    "Rekap pesanan harian masih manual di spreadsheet.",
)

INDUSTRY_COMPLAINTS: dict[str, tuple[str, ...]] = {
    "coffee": _COFFEE,
    "coffeshop": _COFFEE,
    "kafe": _COFFEE,
    "cafe": _COFFEE,
    "kopi": _COFFEE,
    "laundry": _LAUNDRY,
    "restoran": _RESTAURANT,
    "restaurant": _RESTAURANT,
    "klinik": _CLINIC,
    "kesehatan": _CLINIC,
    "retail": _RETAIL,
    "ritel": _RETAIL,
    "toko": _RETAIL,
    "fashion": _RETAIL,
    "shopee": _RETAIL,
}


def complaints_for(industry: str) -> list[str]:
    """Contoh keluhan untuk industri yang disebut klien (kosong bila tak dikenal)."""
    text = str(industry or "").lower()
    for key, items in INDUSTRY_COMPLAINTS.items():
        if key in text:
            return list(items)
    return []


# Glosarium istilah teknis (untuk referensi penjelasan singkat saat diperlukan).
GLOSSARY: dict[str, str] = {
    "POS": "aplikasi kasir tempat transaksi dicatat",
    "KDS": "layar dapur yang menampilkan pesanan masuk",
    "API": "jalur resmi agar dua aplikasi bisa saling bertukar data",
    "webhook": "kabar otomatis yang dikirim satu aplikasi ke aplikasi lain saat ada kejadian",
    "dashboard": "halaman ringkas berisi angka dan status operasional utama",
    "CRM": "catatan terpusat tentang pelanggan dan riwayat transaksinya",
    "ERP": "sistem terpadu untuk stok, penjualan, dan keuangan",
    "RAG": "chatbot yang menjawab berdasarkan dokumen resmi milik perusahaan sendiri",
}

# ── Pola ekstraksi ringan (tahan typo umum Bahasa Indonesia) ─────────────

_UNCERTAIN_RE = re.compile(
    r"\b(?:tidak|gak|nggak|ga|enggak|belum|kurang)\s+(?:tahu|tau|tentu|yakin|pasti|kepikiran|terhitung|dihitung)\b"
    r"|\bbelum\s+(?:pernah\s+)?(?:menghitung|dihitung|sempat\s+menghitung)\b"
    r"|\b(?:tidak|gak|nggak|ga|belum)\s+ada\s+(?:hitungan|angkanya|gambaran)\b",
    re.IGNORECASE,
)
_ABSENT_RE = re.compile(
    r"\b(?:tidak|gak|nggak|ga|belum)\s+ada\b[^.!?\n]{0,60}\b(?:pos|kasir|sistem|aplikasi|komputer|pencatatan)\b",
    re.IGNORECASE,
)
_MONEY_RE = re.compile(
    r"\brp\.?\s?\d|\b(?:juta|ribu|miliar|milyar|jt)\b|\d\s?(?:jt|rb|k)\b",
    re.IGNORECASE,
)
_DURATION_RE = re.compile(r"\b(menit|jam|minggu|bulan|tahun|hari\s+kerja)\b", re.IGNORECASE)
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

SLOT_KEYWORDS: dict[str, tuple[str, ...]] = {
    "budget": ("anggaran", "budget", "dana", "biaya", "harga", "modal"),
    "target_date": ("target", "tenggat", "deadline", "kapan", *_MONTHS),
    "volume_per_day": ("per hari", "sehari", "per minggu", "per bulan", "pesanan", "pelanggan", "transaksi"),
    "scale": ("cabang", "outlet", "karyawan", "tim", "orang", "dokter"),
    "current_system": ("pos", "kasir", "spreadsheet", "excel", "buku", "sistem", "aplikasi", "pencatatan", "manual"),
    "platform": ("aplikasi", "mobile", "ponsel", "hp", "android", "ios", "web", "website", "whatsapp", "chatbot"),
    "wait_time": ("waktu tunggu", "menunggu", "antre", "antri", "respons"),
}

_PLATFORM_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("web", re.compile(r"\b(web|website|situs|browser)\b", re.IGNORECASE)),
    ("mobile", re.compile(r"\b(mobile|ponsel|hp|android|ios)\b", re.IGNORECASE)),
    ("chatbot", re.compile(r"\b(chatbot|bot\s+wa|whatsapp\s+bot|otomasi\s+cs)\b", re.IGNORECASE)),
    ("dashboard", re.compile(r"\b(dashboard|portal\s+internal|panel\s+admin)\b", re.IGNORECASE)),
)

_SPEECH_INDUSTRIES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bklinik\s+gigi\b", re.IGNORECASE), "Klinik gigi"),
    (
        re.compile(r"\b(?:klinik|rumah\s+sakit|puskesmas|apotek|praktek\s+dokter)\b", re.IGNORECASE),
        "Kesehatan / klinik",
    ),
    (re.compile(r"\b(?:coffe+e?\s*shop|kedai\s+kopi|kafe|cafe)\b", re.IGNORECASE), "Coffee shop"),
    (re.compile(r"\blaundry\b", re.IGNORECASE), "Laundry"),
    (re.compile(r"\b(?:restoran|resto|rumah\s+makan|kuliner|warung\s+makan|f&b)\b", re.IGNORECASE), "Restoran / F&B"),
    (re.compile(r"\b(?:toko\s+baju|distro|butik|fashion)\b", re.IGNORECASE), "Fashion / ritel pakaian"),
    (
        re.compile(r"\b(?:toko\s+online|online\s+shop|olshop|shopee|tokopedia|tiktok\s+shop|e-?commerce)\b", re.I),
        "Toko online / e-commerce",
    ),
    (re.compile(r"\b(?:toko|ritel|retail|minimarket|grosir)\b", re.IGNORECASE), "Ritel / toko"),
    (re.compile(r"\b(?:salon|barbershop|skin\s*care|spa)\b", re.IGNORECASE), "Salon & perawatan"),
    (re.compile(r"\bbengkel\b", re.IGNORECASE), "Bengkel"),
    (re.compile(r"\b(?:sekolah|kampus|kursus|bimbel|pendidikan)\b", re.IGNORECASE), "Pendidikan"),
    (re.compile(r"\b(?:logistik|ekspedisi|kargo|kurir)\b", re.IGNORECASE), "Logistik"),
    (re.compile(r"\b(?:properti|kost|hotel|villa|penginapan)\b", re.IGNORECASE), "Properti / perhotelan"),
    (re.compile(r"\b(?:pabrik|manufaktur|konveksi)\b", re.IGNORECASE), "Manufaktur"),
    (
        re.compile(r"\b(?:sop\s+perusahaan|internal\s+perusahaan|divisi|korporat)\b", re.IGNORECASE),
        "Internal perusahaan",
    ),
)

_BIZ_NAME_EXPLICIT_RE = re.compile(
    r"\b(?i:nama(?:\s+usaha|\s+bisnis|\s+toko|\s+kafe|\s+klinik|\s+brand)?(?:nya)?|bernama)\s*[:\-]?\s*"
    r"([A-Z][\w&'.-]*(?:\s+[A-Z0-9][\w&'.-]*){0,3})"
)
_BIZ_NAME_PREFIX_RE = re.compile(
    r"\b(?i:klinik(?:\s+gigi|\s+kecantikan|\s+pratama)?|coffe+e?\s+shop|kedai(?:\s+kopi)?|kafe|cafe|"
    r"restoran|resto|laundry|toko(?:\s+baju|\s+online)?|bengkel|salon|pt\.?|cv\.?)\s+"
    r"([A-Z][\w&'.-]*(?:\s+[A-Z][\w&'.-]*){0,2})"
)
_NOT_A_BIZ_NAME = frozenset(
    {
        "saya",
        "aku",
        "kami",
        "kita",
        "anda",
        "online",
        "offline",
        "indonesia",
        "jakarta",
        "bandung",
        "surabaya",
        "medan",
        "semarang",
        "yogyakarta",
        "jogja",
        "bali",
        "makassar",
        "shopee",
        "tokopedia",
        "whatsapp",
        "instagram",
        "tiktok",
    }
)
_BIZ_TRAIL_STOP = frozenset({"di", "yang", "dan", "dengan", "untuk", "saya", "kami", "cabang"})

_PIC_RE = re.compile(
    r"\b(?i:nama saya|nama aku|saya|aku|pic(?:nya)?|penanggung jawab|kontak)\s*[:\-]?\s*"
    r"([A-Z][\w'.-]*(?:\s+[A-Z][\w'.-]*){0,2})"
)
_NOT_A_NAME = frozenset(
    {
        "whatsapp",
        "wa",
        "email",
        "telegram",
        "instagram",
        "web",
        "website",
        "android",
        "ios",
        "excel",
        "pos",
        "ai",
        "gofood",
        "grabfood",
        "shopee",
        "tokopedia",
    }
)

_SCALE_RE = re.compile(
    r"\b\d+\s*(?:cabang|outlet|gerai|toko|dokter|karyawan|staf|orang|tim|admin|barista|kasir|gudang|divisi)\b",
    re.IGNORECASE,
)
_CHALLENGE_RE = re.compile(
    r"\b(?:antre\w*|antri\w*|selisih|bentrok|telat|no-?show|kewalahan|tertukar|komplain|keluhan|"
    r"masalah\w*|kendala\w*|hambatan\w*|ribet|lambat|sering\s+salah|nanya\b[^.!?\n]{0,35}\bterus|"
    r"menanyakan\b[^.!?\n]{0,40}\bberulang|masih\s+manual|rekap\s+manual)\b",
    re.IGNORECASE,
)
_OBJECTIVE_RE = re.compile(
    r"\b(?:supaya|agar|biar|tujuan(?:nya)?|target(?:nya)?|maunya|self[\s-]?ord\w*|"
    r"ingin\s+(?:ada|bikin|buat|bangun|punya|sistem|aplikasi|website|otomasi|chatbot|mengurangi|mempercepat|merapikan|pelanggan|customer)|"
    r"mau\s+(?:bikin|buat|ada|bangun|pasang|sistem|aplikasi|website|otomasi|chatbot|rag)|"
    r"butuh\s+(?:sistem|aplikasi|website|otomasi|chatbot|dashboard))\b",
    re.IGNORECASE,
)
_SYSTEM_RE = re.compile(
    r"\b(?:catat\s+di\s+buku|dicatat\s+di\s+buku|pakai\s+buku|manual\s+di\s+buku|di\s+buku|"
    r"kasir\s+biasa|pakai\s+pos|ada\s+pos|sudah\s+pos|spreadsheet|excel|google\s+sheet\w*|"
    r"moka|majoo|qasir|olsera|accurate|jurnal)\b",
    re.IGNORECASE,
)

# ── Util teks ────────────────────────────────────────────────────────────


def _clean(value: object, limit: int = 200) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


def _user_text(transcript: str) -> str:
    lines = []
    for line in str(transcript or "").splitlines():
        if line.strip().lower().startswith("klien:"):
            lines.append(line.split(":", 1)[1].strip())
    return "\n".join(lines)


def _last_assistant_text(transcript: str) -> str:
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
    if not isinstance(item, dict):
        return {}
    value = _clean(item.get("value"), 160)
    if not value:
        return {}
    if str(item.get("status") or "") == "needs_validation":
        return _slot(value, SLOT_NEEDS_CONFIRMATION, _clean(item.get("evidence")) or "perlu dikonfirmasi")
    return _slot(value)


def _platforms(text: str) -> list[str]:
    return [name for name, pattern in _PLATFORM_PATTERNS if pattern.search(text)]


# ── Ekstraksi Slot dari State + Ucapan Klien ─────────────────────────────


def derive_slots(
    state: dict | None,
    transcript: str = "",
    previous_slots: dict | None = None,
) -> dict[str, dict]:
    """Bangun status slot: prioritaskan state terstruktur, lengkapi dari ucapan klien."""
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

    # 1) Dari state terstruktur (panel / ekstraksi LLM).
    for key, field in (("business_name", "business_name"), ("industry", "industry"), ("scale", "business_scale")):
        data = profile.get(field) if isinstance(profile.get(field), dict) else {}
        value = _clean(data.get("value"), 160)
        if value:
            status = SLOT_NEEDS_CONFIRMATION if str(data.get("status") or "") == "needs_validation" else SLOT_FILLED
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

    # 2) Lengkapi dari ucapan klien terbaru (menghindari state lag 1 giliran).
    if slots["industry"]["status"] != SLOT_FILLED and text:
        for pattern, label in _SPEECH_INDUSTRIES:
            if pattern.search(text):
                slots["industry"] = _slot(label)
                break

    if slots["business_name"]["status"] != SLOT_FILLED and text:
        biz_name = ""
        for regex in (_BIZ_NAME_EXPLICIT_RE, _BIZ_NAME_PREFIX_RE):
            for m in regex.finditer(text):
                words = m.group(1).split()
                while words and words[-1].lower() in _BIZ_TRAIL_STOP:
                    words.pop()
                candidate = " ".join(words).strip()
                if candidate and candidate.split()[0].lower() not in _NOT_A_BIZ_NAME:
                    biz_name = candidate
                    break
            if biz_name:
                break
        if biz_name:
            slots["business_name"] = _slot(biz_name)

    if slots["scale"]["status"] != SLOT_FILLED and text:
        scale_sent = _sentence_with(text, (_SCALE_RE,), digit=True)
        if scale_sent:
            slots["scale"] = _slot(scale_sent)

    if slots["main_challenge"]["status"] != SLOT_FILLED and text:
        chal_sent = _sentence_with(text, (_CHALLENGE_RE,))
        if chal_sent:
            slots["main_challenge"] = _slot(chal_sent)

    if slots["main_objective"]["status"] != SLOT_FILLED and text:
        obj_sent = _sentence_with(text, (_OBJECTIVE_RE,))
        if obj_sent:
            slots["main_objective"] = _slot(obj_sent)

    absent = _sentence_with(text, (_ABSENT_RE,))
    if absent and slots["current_system"]["status"] != SLOT_FILLED:
        slots["current_system"] = _slot(f"{absent} (menurut klien tidak ada)", SLOT_FILLED)
    elif slots["current_system"]["status"] != SLOT_FILLED and text:
        sys_sent = _sentence_with(text, (_SYSTEM_RE,))
        if sys_sent:
            slots["current_system"] = _slot(sys_sent, SLOT_FILLED)

    platforms = _platforms(text)
    slots["platform"] = _slot(", ".join(platforms)) if platforms else keep_previous("platform")

    # Slot opsional (dicatat pasif jika klien menyebut sendiri).
    pic = ""
    for match in _PIC_RE.finditer(text):
        candidate = match.group(1)
        if candidate.split()[0].lower() not in _NOT_A_NAME:
            pic = candidate
            break
    slots["pic"] = _slot(pic) if pic else keep_previous("pic")

    volume = _sentence_with(text, SLOT_KEYWORDS["volume_per_day"], digit=True)
    slots["volume_per_day"] = _slot(volume) if volume else keep_previous("volume_per_day")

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

    # 3) Jawaban tidak pasti -> tetap unknown dengan acknowledged_unknown=True.
    context = _last_assistant_text(transcript).lower()
    for sentence in _sentences(text):
        if not _UNCERTAIN_RE.search(sentence):
            continue
        low = sentence.lower()
        target = next((k for k, words in SLOT_KEYWORDS.items() if any(w in low for w in words)), "")
        if not target:
            target = next((k for k, words in SLOT_KEYWORDS.items() if any(w in context for w in words)), "")
        if not target or slots.get(target, {}).get("status") == SLOT_FILLED:
            continue
        slots[target] = _slot(
            slots.get(target, {}).get("value", ""),
            SLOT_UNKNOWN,
            "klien menyebut belum tahu / belum dihitung",
            ack=True,
        )

    ordered: dict[str, dict] = {}
    for key in SLOT_ORDER:
        slot = slots.get(key) or _slot("", SLOT_UNKNOWN)
        ordered[key] = {"key": key, "label": SLOT_LABELS[key], **slot}
    return ordered


# ── Gerbang Kesiapan Brief & Fase Adaptif (6 Fase) ───────────────────────


def assessment_gate(slots: dict | None) -> dict:
    """Siap brief bila seluruh slot inti (masalah, tujuan, alur/sistem, platform) terisi/tercatat."""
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

    next_slot = next((k for k in NATURAL_ASK_ORDER if _open(k)), "")
    return {
        "ready": not missing,
        "missing": missing,
        "needs_confirmation": pending,
        "next_slot": next_slot,
    }


def next_question(slots: dict | None) -> str:
    gate = assessment_gate(slots)
    return SLOT_QUESTIONS.get(gate["next_slot"], "") if gate["next_slot"] else ""


DISCOVERY_PHASE_GUIDANCE: dict[str, str] = {
    "problem_discovery": (
        "Fase 1 (Problem Discovery): Gali masalah nyata dan tujuan bisnis klien. "
        "Jangan menyodorkan asumsi solusi sebelum masalah klien benar-benar jelas."
    ),
    "requirement_discovery": (
        "Fase 2 (Requirement Discovery): Pahami hasil utama dan pengalaman pengguna yang klien inginkan "
        "agar masalah inti terselesaikan."
    ),
    "operational_discovery": (
        "Fase 3 (Operational Discovery): Gali alur kerja harian saat ini (bagaimana pesanan/data masuk, "
        "diterima kasir/dapur/tim, dan di mana titik hambatannya)."
    ),
    "technical_discovery": (
        "Fase 4 (Technical Discovery): Pahami alat/sistem yang sudah dipakai (buku, Excel, POS, WA) "
        "dan platform yang paling nyaman bagi tim/pelanggan."
    ),
    "requirement_validation": (
        "Fase 5 (Requirement Validation): Konfirmasi singkat pemahaman masalah, alur, dan arah solusi "
        "bersama klien sebelum menyusun brief."
    ),
    "solution_design": (
        "Fase 6 (Solution Design): Informasi inti sudah cukup. Rangkum pemahaman masalah, beri rekomendasi "
        "solusi bertahap beserta asumsinya, lalu arahkan menekan tombol Brief."
    ),
}


def next_discovery_phase(
    state: dict | None,
    slots: dict | None,
    latest_message: str = "",
) -> str:
    """Tentukan fase Adaptive Requirement Discovery berikutnya secara deterministik."""
    st = state if isinstance(state, dict) else {}
    sl = slots if isinstance(slots, dict) else {}

    def _ok(key: str) -> bool:
        s = sl.get(key) if isinstance(sl.get(key), dict) else {}
        return str(s.get("status") or "") == SLOT_FILLED or bool(s.get("acknowledged_unknown"))

    has_industry = _ok("industry")
    has_challenge = _ok("main_challenge")
    has_objective = _ok("main_objective")
    has_platform = _ok("platform")
    has_workflows = bool(st.get("current_workflows"))
    has_system = _ok("current_system") or bool(st.get("existing_systems"))

    if not has_industry or (not has_challenge and not has_objective):
        return "problem_discovery"
    if not has_objective:
        return "requirement_discovery"
    if not has_workflows and not has_system:
        return "operational_discovery"
    if not has_system or not has_platform:
        return "technical_discovery"
    if assessment_gate(sl).get("ready"):
        return "solution_design"
    return "requirement_validation"


# ── Deteksi Perubahan Data & Scope Change ────────────────────────────────


def _signature(state: dict | None) -> tuple:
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
    if not isinstance(previous, dict):
        return False
    return _signature(previous) != _signature(state)


def detect_scope_change(previous: dict | None, state: dict | None, transcript: str = "") -> dict:
    """Deteksi penambahan platform atau perubahan tujuan di tengah percakapan."""
    if not isinstance(previous, dict) or not isinstance(previous.get("slots"), dict) or not isinstance(state, dict):
        return {"required": False, "reasons": []}

    prev_slots = previous.get("slots") if isinstance(previous.get("slots"), dict) else {}
    new_slots = state.get("slots") if isinstance(state.get("slots"), dict) else {}
    reasons: list[str] = []

    prev_platform = str((prev_slots.get("platform") or {}).get("value") or "").lower()
    new_platform = str((new_slots.get("platform") or {}).get("value") or "").lower()
    added = [p for p in re.split(r",\s*", new_platform) if p and p not in prev_platform]
    if prev_platform and added:
        reasons.append("kebutuhan platform baru: " + ", ".join(added))

    prev_objective = str((prev_slots.get("main_objective") or {}).get("value") or "")
    new_objective = str((new_slots.get("main_objective") or {}).get("value") or "")
    if prev_objective and new_objective and prev_objective != new_objective:
        reasons.append("tujuan utama berubah")

    prev_objs = previous.get("business_objectives") if isinstance(previous.get("business_objectives"), list) else []
    new_objs = state.get("business_objectives") if isinstance(state.get("business_objectives"), list) else []
    prev_vals = {str(p.get("value")) for p in prev_objs if isinstance(p, dict)}
    added_objs = [str(i.get("value")) for i in new_objs if isinstance(i, dict) and str(i.get("value")) not in prev_vals]
    if prev_vals and added_objs:
        reasons.append("tujuan baru: " + "; ".join(added_objs[:3]))

    return {"required": bool(reasons), "reasons": reasons}


# ── Deteksi Sinyal Perilaku Klien per Giliran ────────────────────────────

_SIGNAL_PATTERNS: dict[str, re.Pattern[str]] = {
    "wants_brief": re.compile(
        r"\b(?:buat(?:kan)?|susun(?:kan)?|minta|kirim(?:kan)?|siap(?:kan)?)\s+(?:\w+\s+){0,2}"
        r"(?:brief|proposal|penawaran|rangkuman|ringkasan)\b"
        r"|\b(?:brief|rangkuman|ringkasan)\s*(?:nya|saja|aja|sekarang)\b"
        r"|\blangsung\s+(?:aja|saja|ke)\b|\bcukup\s+(?:segitu|itu)\b|\bsimpulkan\b",
        re.IGNORECASE,
    ),
    "continuing": re.compile(
        r"\b(?:sebentar|bentar|tunggu\s+dulu|masih\s+ada|satu\s+lagi|ada\s+lagi|"
        r"oh\s+iya|ngomong-ngomong|selain\s+itu)\b|(?:\.\.\.|…|:)\s*$",
        re.IGNORECASE,
    ),
    "unsure": re.compile(
        r"\b(?:belum|tidak|gak|nggak|ga|kurang)\s+(?:tahu|tau|yakin|paham|mengerti|ngerti|kepikiran|kebayang)\b"
        r"|\bbingung\b|\bentah\b|\bterserah\b|\bmenurut\s+(?:kamu|anda|kalian)\b|\bsaran(?:nya)?\b",
        re.IGNORECASE,
    ),
    "impatient": re.compile(
        r"\b(?:males|malas|capek|cape|lama\s+banget|banyak\s+banget|ribet|langsung\s+(?:aja|saja)|"
        r"to\s+the\s+point|singkat\s+(?:aja|saja)|jangan\s+banyak\s+tanya)\b",
        re.IGNORECASE,
    ),
    "asks_price": re.compile(
        r"\b(?:biaya|harga|tarif|estimasi|durasi|timeline)(?:nya)?\b|\bberapa\s+(?:biaya|harga|tarif|lama|duit)\w*|"
        r"\bkapan\s+selesai\b",
        re.IGNORECASE,
    ),
    "upset": re.compile(
        r"\b(?:kecewa|kesal|marah|complain|komplain|tertipu|penipu|mengecewakan|frustasi|frustrasi)\b",
        re.IGNORECASE,
    ),
    "wants_human": re.compile(
        r"\b(?:bicara|ngobrol|hubungi|telepon|telpon|chat)\s+(?:dengan|sama|ke)?\s*(?:admin|manusia|orang|tim|owner|sales|cs)\b"
        r"|\bsambungkan\b.{0,20}\b(?:admin|tim|owner|manusia)\b",
        re.IGNORECASE,
    ),
    "off_topic": re.compile(
        r"\b(?:presiden|wakil\s+presiden|menteri|gubernur|pilpres|politik|partai|"
        r"selebriti|artis|gosip|skor\s+bola|sepak\s+bola|resep\s+masak\w*|lirik\s+lagu|"
        r"zodiak|ramalan|cuaca\s+hari\s+ini|ibukota|ibu\s+kota|tugas\s+sekolah|pr\s+matematika)\b",
        re.IGNORECASE,
    ),
}

_ASKS_QUESTION_RE = re.compile(
    r"\?|\b(?:apakah|bagaimana|gimana|kenapa|mengapa|bedanya|maksudnya)\b"
    r"|^\s*(?:apa|siapa|kapan|dimana|di\s+mana|berapa|bisa(?:kah)?|boleh|kalau|kalo)\b",
    re.IGNORECASE | re.MULTILINE,
)

_SIGNAL_GUIDANCE: dict[str, str] = {
    "off_topic": (
        "Di luar lingkup bisnis/teknologi: JANGAN menjawab faktanya. Tolak sopan 1 kalimat dan arahkan "
        "kembali ke masalah bisnis klien."
    ),
    "asks_question": (
        "Klien bertanya: jawab langsung di kalimat pertama (selama dalam lingkup bisnis/teknologi), "
        "baru lanjutkan dengan satu pertanyaan terarah."
    ),
    "asks_price": (
        "Klien menyinggung biaya/waktu: jelaskan faktor penentunya tanpa angka karangan, sampaikan estimasi "
        "resmi disusun tim setelah brief, lalu kembalikan ke masalah utama (JANGAN menanyakan budget)."
    ),
    "continuing": (
        "Klien belum selesai bercerita: catat singkat 1-2 kalimat dan persilakan melanjutkan. "
        "JANGAN ajukan pertanyaan baru."
    ),
    "unsure": (
        "Klien belum yakin: terima tanpa menekan, tawarkan 2-3 pilihan konkret yang mudah dijawab dari "
        "operasional harian."
    ),
    "impatient": (
        "Klien ingin cepat: balas singkat 2-3 kalimat, hentikan penggalian, dan tawarkan langsung menyusun Brief."
    ),
    "wants_brief": (
        "Klien meminta brief: berhenti menggali, rangkum maksimal 5 butir yang sudah dipahami tanpa "
        "menyelipkan pertanyaan di daftar, lalu arahkan menekan tombol Brief di atas halaman."
    ),
    "upset": "Klien kesal/komplain: empati spesifik 1 kalimat dulu, jangan menjual, tawarkan eskalasi admin bila perlu.",
    "wants_human": "Klien minta bicara dengan manusia: arahkan langsung mengisi kontak di tombol Brief tanpa menahan.",
}


def detect_client_signals(message: str) -> list[str]:
    text = str(message or "").strip()
    if not text:
        return []
    found: list[str] = []
    if _ASKS_QUESTION_RE.search(text):
        found.append("asks_question")
    for key, pattern in _SIGNAL_PATTERNS.items():
        if pattern.search(text):
            found.append(key)
    if "off_topic" in found:
        return ["off_topic"]
    if "wants_brief" in found or "impatient" in found:
        found = [s for s in found if s != "continuing"]
    return found


def signal_guidance(message: str) -> list[str]:
    return [_SIGNAL_GUIDANCE[s] for s in detect_client_signals(message) if s in _SIGNAL_GUIDANCE]


# ── Guardrail Output & Streaming ─────────────────────────────────────────

_ESTIMATE_ASSUMPTION = (
    "Perkiraan awal ini memakai asumsi lingkup dan data seperti yang dibahas; "
    "angkanya bisa berubah bila salah satunya berbeda."
)
_QUESTION_RUN_RE = re.compile(r"\?(?:\s*\?)+")
_TIGHT_JOIN_RE = re.compile(r"([!?)])(?=[A-Z])")
_ESTIMATE_MONEY_RE = re.compile(
    r"\brp\.?\s?[\d.,]+|\b(?:puluhan|ratusan|belasan)\s+(?:juta|miliar|milyar)\b"
    r"|\b\d[\d.,]*(?:\s*-\s*\d[\d.,]*)?\s*(?:juta|miliar|milyar|jt)\b",
    re.IGNORECASE,
)
_ESTIMATE_TIMELINE_RE = re.compile(
    r"\b(?:estimasi|perkiraan|kisaran|pengerjaan|pengembangan|durasi|selesai(?:\s+dalam)?|memakan\s+waktu)"
    r"[^.!?\n]{0,45}\b\d[\d.,]*\s*-\s*\d[\d.,]*\s*(?:minggu|bulan)\b",
    re.IGNORECASE,
)
_CLIENT_ECHO_BUDGET_RE = re.compile(
    r"\b(?:anda\s+menyebut(?:kan)?|saya\s+(?:mencatat|catat)|anggaran\s+(?:anda|klien|sekitar|kami)|"
    r"dengan\s+anggaran|budget\s+(?:anda|sekitar))\b",
    re.IGNORECASE,
)
_ASSUMPTION_RE = re.compile(
    r"\basumsi\b|\bperkiraan awal\b|\bdapat berubah\b|\bestimasi resmi\b|\bsetelah\s+(?:ruang\s+)?lingkup\b",
    re.IGNORECASE,
)
_TECHNICAL_INTENT_RE = re.compile(
    r"\b(?:arsitektur|architecture|integrasi|integration|api|database|stack|bandingkan|compare|"
    r"trade-?off|kelayakan|feasibility|prd|srs|roadmap|implementasi|microservices|rag|webhook|skema)\b",
    re.IGNORECASE,
)


def normalize_question_marks(text: str) -> str:
    return _QUESTION_RUN_RE.sub("?", str(text or ""))


def join_sentences(text: str) -> str:
    return _TIGHT_JOIN_RE.sub(r"\1 ", str(text or ""))


def needs_estimate_assumption(text: str) -> bool:
    body = str(text or "")
    if not body.strip():
        return False
    for sentence in _sentences(body):
        if sentence.endswith("?"):
            continue
        if _ESTIMATE_TIMELINE_RE.search(sentence):
            return True
        if _ESTIMATE_MONEY_RE.search(sentence) and not _CLIENT_ECHO_BUDGET_RE.search(sentence):
            return True
    return False


def has_assumption(text: str) -> bool:
    return bool(_ASSUMPTION_RE.search(str(text or "")))


def ensure_estimate_assumption(text: str) -> str:
    body = str(text or "")
    if not body.strip() or not needs_estimate_assumption(body) or has_assumption(body):
        return body
    sep = "" if body.endswith((" ", "\n")) else " "
    return f"{body}{sep}{_ESTIMATE_ASSUMPTION}"


def _code_mask(text: str) -> list[bool]:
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
    body = str(text or "")
    mask = _code_mask(body)
    return sum(1 for m in re.finditer(r"\?+", body) if not mask[m.start()])


def _question_spans(text: str) -> list[tuple[int, int]]:
    mask = _code_mask(text)
    return [(m.start(), m.end()) for m in re.finditer(r"[^.!?\n]*\?(?=[\s\"')\]]|$)", text) if not mask[m.start()]]


def enforce_single_question(text: str) -> str:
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
    cleaned = re.sub(r"[ \t]{2,}", " ", "".join(out))
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return normalize_question_marks(cleaned.strip())


def max_questions_for_intent(query: str) -> int:
    text = str(query or "").strip()
    if not text:
        return 1
    if _TECHNICAL_INTENT_RE.search(text) or len(text.split()) > 25:
        return 3
    return 1


class QuestionTailGuard:
    """Penjaga stream (order-preserving): tambahkan catatan asumsi hanya bila ada angka estimasi."""

    def __init__(self, max_questions: int = 1) -> None:
        self._max_questions = max(1, int(max_questions))
        self._full: list[str] = []

    def feed(self, chunk: str) -> str:
        text = str(chunk or "")
        if text:
            self._full.append(text)
        return text

    def flush(self) -> str:
        body = "".join(self._full)
        self._full.clear()
        if needs_estimate_assumption(body) and not has_assumption(body):
            sep = "" if (not body or body.endswith((" ", "\n"))) else " "
            return f"{sep}{_ESTIMATE_ASSUMPTION}"
        return ""

    @staticmethod
    def _is_question(sentence: str) -> bool:
        return sentence.strip().rstrip("\"')]").endswith("?")

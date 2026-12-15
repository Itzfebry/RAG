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
# Urutan bertanya alami untuk konsultan: pahami usaha & masalah dulu, identitas belakangan.
NATURAL_ASK_ORDER: tuple[str, ...] = (
    "industry",
    "main_challenge",
    "main_objective",
    "platform",
    "budget",
    "business_name",
    "pic",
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
    r"\b(?:tidak|gak|nggak|ga|enggak|belum|kurang)\s+(?:tahu|tau|tentu|yakin|pasti|kepikiran|terhitung|dihitung)\b"
    r"|\bbelum\s+(?:pernah\s+)?(?:menghitung|dihitung|sempat\s+menghitung)\b"
    r"|\b(?:tidak|gak|nggak|ga|belum)\s+ada\s+(?:hitungan|angkanya|gambaran)\b",
    re.IGNORECASE,
)

_ABSENT_RE = re.compile(
    r"\b(?:tidak|gak|nggak|belum)\s+ada\b[^.!?\n]{0,60}\b(?:pos|kasir|sistem|aplikasi|komputer|pencatatan|cctv)\b",
    re.IGNORECASE,
)

_MONEY_RE = re.compile(
    r"\brp\b|\bjuta\b|\bribu\b|\bmiliar\b|\bmilyar\b|\bjt\b|\d\s?(?:jt|rb|k)\b|\brp\s?\d",
    re.IGNORECASE,
)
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
    ("chatbot", re.compile(r"\b(chatbot|bot\s+wa|whatsapp\s+bot|otomasi\s+cs)\b", re.IGNORECASE)),
    ("dashboard", re.compile(r"\b(dashboard|portal\s+internal|panel\s+admin)\b", re.IGNORECASE)),
)

# Deteksi ringan langsung dari ucapan klien (giliran pertama sebelum panel LLM selesai).
_SPEECH_INDUSTRIES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bklinik\s+gigi\b", re.IGNORECASE), "Klinik gigi"),
    (
        re.compile(r"\b(?:klinik|rumah\s+sakit|puskesmas|apotek|praktek\s+dokter)\b", re.IGNORECASE),
        "Kesehatan / klinik",
    ),
    (re.compile(r"\b(?:coffee\s*shop|kedai\s+kopi|kafe|cafe)\b", re.IGNORECASE), "Coffee shop"),
    (re.compile(r"\blaundry\b", re.IGNORECASE), "Laundry"),
    (re.compile(r"\b(?:restoran|resto|rumah\s+makan|kuliner|warung\s+makan|f&b)\b", re.IGNORECASE), "Restoran / F&B"),
    (re.compile(r"\b(?:toko\s+baju|distro|butik|brand\s+fashion|fashion)\b", re.IGNORECASE), "Fashion / ritel pakaian"),
    (
        re.compile(
            r"\b(?:toko\s+online|online\s+shop|olshop|shopee|tokopedia|tiktok\s+shop|e-?commerce)\b", re.IGNORECASE
        ),
        "Toko online / e-commerce",
    ),
    (re.compile(r"\b(?:toko|ritel|retail|minimarket|grosir)\b", re.IGNORECASE), "Ritel / toko"),
    (re.compile(r"\b(?:salon|barbershop|skin\s*care|spa)\b", re.IGNORECASE), "Salon & perawatan"),
    (re.compile(r"\bbengkel\b", re.IGNORECASE), "Bengkel"),
    (re.compile(r"\b(?:sekolah|kampus|kursus|bimbel|pesantren|yayasan\s+pendidikan)\b", re.IGNORECASE), "Pendidikan"),
    (re.compile(r"\b(?:logistik|ekspedisi|kargo|kurir|armada)\b", re.IGNORECASE), "Logistik"),
    (
        re.compile(r"\b(?:properti|developer\s+perumahan|kost|kos-kosan|hotel|villa|penginapan)\b", re.IGNORECASE),
        "Properti / perhotelan",
    ),
    (re.compile(r"\b(?:pabrik|manufaktur|konveksi|produksi)\b", re.IGNORECASE), "Manufaktur"),
    (
        re.compile(r"\b(?:sop\s+perusahaan|internal\s+perusahaan|divisi|korporat)\b", re.IGNORECASE),
        "Operasional internal perusahaan",
    ),
)

_BIZ_NAME_EXPLICIT_RE = re.compile(
    r"\b(?i:nama(?:\s+usaha|\s+bisnis|\s+toko|\s+kafe|\s+klinik|\s+brand)?(?:nya)?|bernama)\s*[:\-]?\s*"
    r"([A-Z][\w&'.-]*(?:\s+[A-Z0-9][\w&'.-]*){0,3})"
)
_BIZ_NAME_PREFIX_RE = re.compile(
    r"\b(?i:klinik(?:\s+gigi|\s+kecantikan|\s+pratama)?|coffee\s+shop|kedai(?:\s+kopi)?|kafe|cafe|"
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

_SCALE_SPEECH_RE = re.compile(
    r"\b\d+\s*(?:cabang|outlet|gerai|toko|dokter|karyawan|staf|orang|tim|admin|barista|kasir|gudang|divisi)\b",
    re.IGNORECASE,
)
_CHALLENGE_SPEECH_RE = re.compile(
    r"\b(?:antre\w*|antri\w*|selisih|bentrok|telat|no-?show|kewalahan|tertukar|komplain|keluhan|"
    r"masalah\w*|kendala\w*|hambatan\w*|ribet|lambat|sering\s+salah|nanya\b[^.!?\n]{0,35}\bterus|"
    r"menanyakan\b[^.!?\n]{0,40}\bberulang|masih\s+manual|rekap\s+manual)\b",
    re.IGNORECASE,
)
_OBJECTIVE_SPEECH_RE = re.compile(
    r"\b(?:supaya|agar|biar|tujuan(?:nya)?|target(?:nya)?|maunya|"
    r"ingin\s+(?:ada|bikin|buat|bangun|punya|sistem|aplikasi|website|otomasi|chatbot|mengurangi|mempercepat|merapikan)|"
    r"mau\s+(?:bikin|buat|ada|bangun|pasang|sistem|aplikasi|website|otomasi|chatbot|rag)|"
    r"butuh\s+(?:sistem|aplikasi|website|otomasi|chatbot|dashboard))\b",
    re.IGNORECASE,
)
_SYSTEM_SPEECH_RE = re.compile(
    r"\b(?:catat\s+di\s+buku|dicatat\s+di\s+buku|pakai\s+buku|manual\s+di\s+buku|kasir\s+biasa|"
    r"spreadsheet|excel|google\s+sheet\w*|moka|majoo|qasir|olsera|accurate|jurnal)\b",
    re.IGNORECASE,
)

# Kata pemicu tidak peka huruf besar ("Saya Budi" / "nama saya Budi"), tetapi nama
# tetap wajib berhuruf kapital agar "saya mau" tidak terbaca sebagai nama.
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

    # 2) Slot yang dibaca dari ucapan klien (tanpa menebak).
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
        scale_sent = _sentence_with(text, (_SCALE_SPEECH_RE,), digit=True)
        if scale_sent:
            slots["scale"] = _slot(scale_sent)

    if slots["main_challenge"]["status"] != SLOT_FILLED and text:
        chal_sent = _sentence_with(text, (_CHALLENGE_SPEECH_RE,))
        if chal_sent:
            slots["main_challenge"] = _slot(chal_sent)

    if slots["main_objective"]["status"] != SLOT_FILLED and text:
        obj_sent = _sentence_with(text, (_OBJECTIVE_SPEECH_RE,))
        if obj_sent:
            slots["main_objective"] = _slot(obj_sent)

    absent = _sentence_with(text, (_ABSENT_RE,))
    if absent and slots["current_system"]["status"] != SLOT_FILLED:
        slots["current_system"] = _slot(f"{absent} (menurut klien tidak ada)", SLOT_FILLED)
    elif slots["current_system"]["status"] != SLOT_FILLED and text:
        sys_sent = _sentence_with(text, (_SYSTEM_SPEECH_RE,))
        if sys_sent:
            slots["current_system"] = _slot(sys_sent, SLOT_FILLED)

    pic = ""
    for match in _PIC_RE.finditer(text):
        candidate = match.group(1)
        if candidate.split()[0].lower() not in _NOT_A_NAME:
            pic = candidate
            break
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
    if not isinstance(previous, dict) or not isinstance(previous.get("slots"), dict) or not isinstance(state, dict):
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

    prev_objectives = (
        previous.get("business_objectives") if isinstance(previous.get("business_objectives"), list) else []
    )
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


def needs_estimate_assumption(text: str) -> bool:
    """True hanya bila konsultan sendiri mengajukan angka estimasi biaya/durasi proyek.

    Mengulang angka anggaran yang baru disebut klien, menyebut jumlah dokumen
    ("puluhan ribu dokumen"), atau menanyakan target bisnis ("dalam 3-6 bulan")
    BUKAN estimasi proyek dan tidak boleh ditempeli disclaimer otomatis.
    """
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


_TECHNICAL_INTENT_RE = re.compile(
    r"\b(?:arsitektur|architecture|integrasi|integration|api|database|stack|bandingkan|compare|"
    r"trade-?off|kelayakan|feasibility|prd|srs|roadmap|implementasi|microservices|rag|webhook|skema)\b",
    re.IGNORECASE,
)


def max_questions_for_intent(query: str) -> int:
    """Tentukan batas pertanyaan balasan berdasarkan maksud/kompleksitas query."""
    text = str(query or "").strip()
    if not text:
        return 1
    if _TECHNICAL_INTENT_RE.search(text) or len(text.split()) > 25:
        return 3
    return 1


# ── Sinyal giliran klien ─────────────────────────────────────────────────
# Dibaca dari pesan klien TERBARU saja (tanpa model). Hasilnya jadi panduan
# eksplisit di prompt supaya konsultan peka: menjawab dulu bila ditanya, tidak
# menyela klien yang masih bercerita, memendekkan jawaban bila klien tak sabar.

_SIGNAL_PATTERNS: dict[str, re.Pattern[str]] = {
    # Klien meminta rangkuman / brief / langsung ke inti.
    "wants_brief": re.compile(
        r"\b(?:buat(?:kan)?|susun(?:kan)?|minta|kirim(?:kan)?|siap(?:kan)?)\s+(?:\w+\s+){0,2}"
        r"(?:brief|proposal|penawaran|rangkuman|ringkasan)\b"
        r"|\b(?:brief|rangkuman|ringkasan)\s*(?:nya|saja|aja|sekarang)\b"
        r"|\blangsung\s+(?:aja|saja|ke)\b|\bcukup\s+(?:segitu|itu)\b|\bsimpulkan\b",
        re.IGNORECASE,
    ),
    # Klien belum selesai bicara: jangan disela dengan pertanyaan baru.
    "continuing": re.compile(
        r"\b(?:sebentar|bentar|tunggu\s+dulu|masih\s+ada|satu\s+lagi|ada\s+lagi|"
        r"oh\s+iya|ngomong-ngomong|selain\s+itu)\b|(?:\.\.\.|…|:)\s*$",
        re.IGNORECASE,
    ),
    # Klien tidak yakin / tidak punya jawaban.
    "unsure": re.compile(
        r"\b(?:belum|tidak|gak|nggak|ga|kurang)\s+(?:tahu|tau|yakin|paham|mengerti|ngerti|kepikiran|kebayang)\b"
        r"|\bbingung\b|\bentah\b|\bterserah\b|\bmenurut\s+(?:kamu|anda|kalian)\b|\bsaran(?:nya)?\b",
        re.IGNORECASE,
    ),
    # Klien tidak sabar atau lelah menjawab.
    "impatient": re.compile(
        r"\b(?:males|malas|capek|cape|lama\s+banget|banyak\s+banget|ribet|langsung\s+(?:aja|saja)|"
        r"to\s+the\s+point|singkat\s+(?:aja|saja)|jangan\s+banyak\s+tanya)\b",
        re.IGNORECASE,
    ),
    # Klien menanyakan biaya / waktu.
    "asks_price": re.compile(
        r"\b(?:biaya|harga|tarif|estimasi|durasi|timeline)(?:nya)?\b|\bberapa\s+(?:biaya|harga|tarif|lama|duit)\w*|"
        r"\bkapan\s+selesai\b",
        re.IGNORECASE,
    ),
    # Klien emosional / komplain: empati dulu, jangan menjual.
    "upset": re.compile(
        r"\b(?:kecewa|kesal|marah|complain|komplain|tertipu|penipu|mengecewakan|rugi\s+banget|frustasi|frustrasi)\b",
        re.IGNORECASE,
    ),
    # Klien meminta manusia.
    "wants_human": re.compile(
        r"\b(?:bicara|ngobrol|hubungi|telepon|telpon|chat)\s+(?:dengan|sama|ke)?\s*(?:admin|manusia|orang|tim|owner|sales|cs)\b"
        r"|\bsambungkan\b.{0,20}\b(?:admin|tim|owner|manusia)\b",
        re.IGNORECASE,
    ),
    # Pertanyaan/obrolan yang jelas di luar lingkup bisnis & teknologi.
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
        "Pesan klien berada DI LUAR lingkup bisnis, operasional, dan teknologi: JANGAN menjawab isi "
        "pertanyaan tersebut (jangan menyebut fakta politik/umum/hiburan). Tolak singkat dengan sopan "
        "dalam 1 kalimat bahwa Anda fokus membantu konsultasi bisnis dan solusi digital di ITZ, lalu "
        "arahkan kembali ke konteks usaha klien yang sedang dibahas."
    ),
    "asks_question": (
        "Klien mengajukan pertanyaan: selama masih terkait bisnis, operasional, teknologi, atau layanan ITZ, "
        "JAWAB LANGSUNG di kalimat pertama sebelum mengajukan satu pertanyaan lanjutan. Jangan membalas "
        "pertanyaan relevan dengan pertanyaan balik, tetapi jika topiknya di luar bisnis/teknologi tetap "
        "tolak sopan sesuai aturan batas layanan (scope guard)."
    ),
    "asks_price": (
        "Klien menyinggung biaya/waktu: jelaskan faktor penentunya dengan jujur dan tanpa angka karangan, "
        "sebut bahwa estimasi resmi disusun setelah lingkup jelas, lalu tanyakan satu hal yang paling "
        "memengaruhi biaya (lingkup, platform, atau kisaran anggaran)."
    ),
    "continuing": (
        "Klien tampak belum selesai bercerita: tanggapi singkat (1-2 kalimat) dan persilakan melanjutkan. "
        "JANGAN mengajukan pertanyaan baru dan jangan menyimpulkan dulu."
    ),
    "unsure": (
        "Klien tidak yakin/belum punya jawaban: terima tanpa menekan, catat sebagai belum diketahui, "
        "lalu beri 2-3 pilihan konkret atau pertanyaan pengganti yang lebih mudah dijawab dari pengalaman "
        "sehari-harinya. Boleh beri saran/rekomendasi sementara bila diminta pendapat."
    ),
    "impatient": (
        "Klien tampak ingin cepat: jawab singkat (2-3 kalimat), hentikan penggalian panjang, dan tawarkan "
        "langsung merangkum data yang sudah ada menjadi brief proyek."
    ),
    "wants_brief": (
        "Klien meminta brief/rangkuman: JANGAN menggali lagi. Rangkum maksimal 5 butir yang sudah dipahami, "
        "sebut singkat apa yang belum diketahui (nanti ditandai di brief), lalu arahkan memakai tombol "
        "'Brief' di atas halaman untuk menyusun brief proyek yang diteruskan ke tim."
    ),
    "upset": (
        "Klien tampak kecewa/kesal: awali satu kalimat empati yang spesifik, jangan menjual atau membela diri, "
        "tanyakan inti masalahnya; bila terkait proyek/pembayaran berjalan, tawarkan eskalasi ke admin."
    ),
    "wants_human": (
        "Klien ingin bicara dengan manusia: akui, jelaskan bahwa tim akan menindaklanjuti lewat brief "
        "(tombol 'Brief' berisi kontak), tanpa menahan atau memaksa klien menjawab pertanyaan lagi."
    ),
}


def detect_client_signals(message: str) -> list[str]:
    """Sinyal perilaku klien dari satu pesan (urutan stabil, tanpa duplikat)."""
    text = str(message or "").strip()
    if not text:
        return []
    found: list[str] = []
    if _ASKS_QUESTION_RE.search(text):
        found.append("asks_question")
    for key, pattern in _SIGNAL_PATTERNS.items():
        if pattern.search(text):
            found.append(key)
    # Topik di luar cakupan mengalahkan sinyal "jawab pertanyaan langsung".
    if "off_topic" in found:
        return ["off_topic"]
    # Pesan yang jelas meminta brief/tak sabar menggantikan sinyal "lanjut cerita".
    if "wants_brief" in found or "impatient" in found:
        found = [s for s in found if s != "continuing"]
    return found


def signal_guidance(message: str) -> list[str]:
    """Kalimat panduan prompt untuk sinyal pada pesan klien terbaru."""
    return [_SIGNAL_GUIDANCE[s] for s in detect_client_signals(message) if s in _SIGNAL_GUIDANCE]


# ── Adaptive Requirement Discovery (7 fase) ────────────────────────────────

DISCOVERY_PHASE_GUIDANCE: dict[str, str] = {
    "problem_discovery": (
        "Fase 1 (Problem Discovery): Pahami masalah nyata dan tujuan bisnis klien terlebih dahulu. "
        "Jangan menyodorkan daftar asumsi masalah atau solusi sebelum situasi klien jelas; ajukan "
        "satu pertanyaan klarifikasi untuk memahami apa yang paling ingin dibereskan."
    ),
    "requirement_discovery": (
        "Fase 2 (Requirement Discovery): Pahami bagaimana sistem yang diinginkan bekerja dari sudut "
        "pandang pengguna/pelanggan (mis. alur pemesanan, cara akses, atau fitur inti yang dibayangkan)."
    ),
    "operational_discovery": (
        "Fase 3 (Operational Discovery): Alur operasional harian belum tergali. Sebelum membahas "
        "anggaran atau nama usaha, tanyakan bagaimana proses berjalan saat ini dan bagaimana hasil "
        "sistem nantinya diterima tim (mis. masuk ke kasir, layar dapur, atau notifikasi WhatsApp)."
    ),
    "technical_discovery": (
        "Fase 4 (Technical Discovery): Sistem/alat yang dipakai saat ini belum diketahui. Tanyakan "
        "apakah sudah memakai aplikasi kasir/POS, spreadsheet, atau sistem lain, serta apakah "
        "sistem tersebut mendukung integrasi/API atau ekspor data."
    ),
    "constraint_discovery": (
        "Fase 5 (Constraint Discovery): Masalah, alur operasional, dan sistem saat ini sudah mulai "
        "terlihat. Kini gali batasan proyek (kisaran anggaran tahap awal atau target waktu) agar "
        "lingkup solusi realistis."
    ),
    "requirement_validation": (
        "Fase 6 (Requirement Validation): Konfirmasi ringkas pemahaman kebutuhan, asumsi, dan "
        "kelayakan batasan klien sebelum masuk ke perancangan brief/solusi (sekalian lengkapi nama "
        "usaha atau kontak PIC bila belum ada)."
    ),
    "solution_design": (
        "Fase 7 (Solution Design): Informasi inti sudah cukup. Berikan rangkuman terstruktur, "
        "rekomendasi solusi bertahap beserta asumsinya, dan arahkan ke tombol Brief."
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

    def _filled(key: str) -> bool:
        s = sl.get(key) if isinstance(sl.get(key), dict) else {}
        return str(s.get("status") or "") == SLOT_FILLED or bool(s.get("acknowledged_unknown"))

    has_industry = _filled("industry")
    has_challenge = _filled("main_challenge")
    has_objective = _filled("main_objective")
    has_platform = _filled("platform")
    has_budget = _filled("budget")
    has_workflows = bool(st.get("current_workflows"))
    has_system = _filled("current_system") or bool(st.get("existing_systems"))

    if not has_industry or (not has_challenge and not has_objective):
        return "problem_discovery"
    if not has_platform and not has_objective:
        return "requirement_discovery"
    if not has_workflows and not has_system:
        return "operational_discovery"
    if not has_system:
        return "technical_discovery"
    if not has_budget:
        return "constraint_discovery"

    gate = assessment_gate(sl)
    if gate.get("ready"):
        return "solution_design"
    return "requirement_validation"


class QuestionTailGuard:
    """Penjaga giliran untuk jalur streaming (order-preserving).

    Tidak pernah menahan atau mengurutkan ulang kalimat agar tabel Markdown,
    blok kode, spasi, dan penjelasan setelah pertanyaan tetap utuh. Hanya
    menambahkan catatan asumsi di akhir bila ada angka estimasi tanpa asumsi.
    """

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
        stripped = sentence.strip().rstrip("\"')]")
        return stripped.endswith("?")

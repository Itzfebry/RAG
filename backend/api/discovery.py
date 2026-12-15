"""API alur discovery publik: konfigurasi, perbandingan RAG, dan brief proyek.

Halaman /chat memakai endpoint `POST /api/chat` dengan `mode="discovery"` untuk
percakapan utama. Modul ini melayani fitur pendukungnya:

- GET  /api/discovery/config          -> ambang RAG, batas turn, sisa turn
- POST /api/discovery/compare         -> jawaban ambang rendah vs tinggi
- POST /api/discovery/brief           -> rangkum sesi jadi brief + simpan lead
- GET/PATCH /api/admin/discovery/...  -> tab Prospek di admin panel

Semua endpoint publik dibatasi `enforce_discovery_limits` (per IP + per sesi).
"""

import json
import os
import re
from html import escape as _esc
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

try:
    from backend.agent.agent import AgentOrchestrator
    from backend.api.admin import get_current_admin
    from backend.core.logging_config import get_logger
    from backend.database.db import DatabaseService
    from backend.knowledge.discovery_slots import (
        assessment_gate,
        derive_slots,
        detect_scope_change,
    )
    from backend.security.discovery_guard import (
        MEMBER_MAX_TURNS,
        discovery_limits,
        get_discovery_user,
        normalize_session_id,
    )
    from backend.security.rate_limiter import enforce_rate_limit, get_client_ip
except ImportError:
    from agent.agent import AgentOrchestrator  # type: ignore
    from core.logging_config import get_logger  # type: ignore
    from database.db import DatabaseService  # type: ignore
    from knowledge.discovery_slots import (  # type: ignore
        assessment_gate,
        derive_slots,
        detect_scope_change,
    )
    from security.discovery_guard import (  # type: ignore
        MEMBER_MAX_TURNS,
        discovery_limits,
        get_discovery_user,
        normalize_session_id,
    )
    from security.rate_limiter import enforce_rate_limit, get_client_ip  # type: ignore

    from api.admin import get_current_admin  # type: ignore

router = APIRouter(prefix="/api/discovery", tags=["Discovery"])
admin_router = APIRouter(prefix="/api/admin", tags=["Admin Discovery"])
logger = get_logger(__name__)
agent_orchestrator = AgentOrchestrator()

BRIEF_STATUSES = ("new", "contacted", "quoted", "won", "lost")
BRIEF_STATUS_LABELS: dict[str, str] = {
    "new": "Menunggu ditinjau tim",
    "contacted": "Sedang dihubungi tim",
    "quoted": "Penawaran dikirim",
    "won": "Proyek berjalan",
    "lost": "Ditutup",
}
_DISCOVERY_DOC_EXTENSIONS = {".pdf", ".txt", ".md", ".csv"}


# ── Model request ─────────────────────────────────────────────────────────


class HistoryMessage(BaseModel):
    # Sama seperti chat: hanya user/assistant, content dibatasi.
    role: str = Field(pattern=r"^(user|assistant)$")
    content: str = Field(min_length=1, max_length=8000)

    @field_validator("content")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()


class BriefRequest(BaseModel):
    session_id: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=2, max_length=120)
    contact_channel: str = Field(default="whatsapp", pattern=r"^(whatsapp|email|other)$")
    contact_value: str = Field(min_length=3, max_length=200)
    history: list[HistoryMessage] | None = Field(default=None, max_length=40)
    last_message: str | None = Field(default=None, max_length=4000)
    # Slot yang tercatat belum diketahui dari panel (server-derived di client).
    # Dipakai agar brief menyebut apa yang belum ada, bukan menebak.
    unknown_slots: list[str] | None = Field(default=None, max_length=20)
    # Slot yang sudah disentuh tetapi masih perlu dikonfirmasi (mis. "belum tahu").
    needs_confirmation_slots: list[str] | None = Field(default=None, max_length=20)


class BriefPatch(BaseModel):
    status: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=2000)


class ContextRequest(BaseModel):
    """Transkrip untuk ekstraksi konteks bisnis (state disimpan di client)."""

    session_id: str | None = Field(default=None, max_length=64)
    history: list[HistoryMessage] = Field(min_length=1, max_length=40)
    # State sebelumnya dari client; dipakai agar field yang sudah diketahui tidak
    # hilang saat model tidak mengulanginya di transkrip berikutnya.
    previous: dict[str, Any] | None = None


class StateRequest(BaseModel):
    """State panel hasil edit manual; dihitung ulang tanpa memanggil model."""

    session_id: str | None = Field(default=None, max_length=64)
    state: dict[str, Any] = Field(default_factory=dict)

    @field_validator("state")
    @classmethod
    def _limit_state(cls, v):  # type: ignore
        try:
            raw = json.dumps(v, ensure_ascii=False)
        except (TypeError, ValueError) as exc:
            raise ValueError("State tidak valid") from exc
        if len(raw) > 20000:
            raise ValueError("State terlalu besar")
        return v


# ── Util teks & brief ─────────────────────────────────────────────────────


def _clean(value: Any, limit: int = 600) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    return text[:limit]


def _clean_list(value: Any, *, max_items: int = 8, item_limit: int = 220) -> list[str]:
    if isinstance(value, str):
        parts = re.split(r"[\n;]", value)
    elif isinstance(value, list):
        parts = value
    else:
        parts = []
    out: list[str] = []
    for part in parts:
        text = _clean(part, item_limit)
        if text and text not in out:
            out.append(text)
        if len(out) >= max_items:
            break
    return out


def _normalize_brief(raw: dict[str, Any]) -> dict[str, Any]:
    """Paksa bentuk brief sesuai skema; LLM kadang mengembalikan tipe lain."""
    estimate = raw.get("estimate") if isinstance(raw.get("estimate"), dict) else {}
    integrations = []
    for item in raw.get("integrations") or []:
        if isinstance(item, dict):
            name = _clean(item.get("name"), 80)
            if name:
                integrations.append({"name": name, "why": _clean(item.get("why"), 240)})
        elif isinstance(item, str):
            text = _clean(item, 120)
            if text:
                integrations.append({"name": text, "why": ""})
        if len(integrations) >= 8:
            break

    metrics = []
    for item in raw.get("success_metrics") or []:
        if not isinstance(item, dict):
            text = _clean(item, 160)
            if text:
                metrics.append({"metric": text, "baseline": "", "target": "", "how_to_measure": ""})
            continue
        metric = _clean(item.get("metric"), 160)
        if metric:
            metrics.append(
                {
                    "metric": metric,
                    "baseline": _clean(item.get("baseline"), 120),
                    "target": _clean(item.get("target"), 120),
                    "how_to_measure": _clean(item.get("how_to_measure"), 160),
                }
            )
        if len(metrics) >= 6:
            break
    title = _clean(raw.get("project_title"), 120)
    return {
        "project_title": title if title.casefold() not in _UNKNOWN_TITLE else "Proyek baru",
        # Format v2: delapan bagian brief.
        "profile": _clean_list(raw.get("profile"), max_items=8),
        "problem": _clean(raw.get("problem"), 900),
        "challenges": _clean_list(raw.get("challenges"), max_items=8),
        "goals": _clean_list(raw.get("goals")),
        "current_stack": _clean_list(raw.get("current_stack")),
        "data_available": _clean_list(raw.get("data_available")),
        "recommended_solution": _clean(raw.get("recommended_solution"), 1200),
        "integrations": integrations,
        "suggested_scope": _clean_list(raw.get("suggested_scope")),
        "opportunities": _clean_list(raw.get("opportunities"), max_items=8),
        "estimate": {
            "range": _clean(estimate.get("range"), 160),
            "timeline": _clean(estimate.get("timeline"), 120),
            "note": _clean(estimate.get("note"), 300),
        },
        "success_metrics": metrics,
        "assumptions": _clean_list(raw.get("assumptions"), max_items=6),
        "needs_confirmation": _clean_list(raw.get("needs_confirmation"), max_items=8),
        "out_of_scope": _clean_list(raw.get("out_of_scope"), max_items=6),
        "risks": _clean_list(raw.get("risks")),
        "next_steps": _clean_list(raw.get("next_steps")),
        "unknowns": _clean_list(raw.get("unknowns"), max_items=12, item_limit=120),
    }


_UNKNOWN_TITLE = {"unknown", "tidak diketahui", "n/a", "none", "-"}


def _sanitize_estimate(brief: dict[str, Any], transcript: str) -> dict[str, Any]:
    """Buang estimasi yang angkanya tidak pernah disebut klien.

    Model cenderung mengarang harga/durasi. Angka hanya dipertahankan bila
    benar-benar muncul di ucapan klien (mis. anggaran yang disebut sendiri).
    """
    client_text = "\n".join(
        line.split(":", 1)[1] for line in str(transcript or "").splitlines() if line.lower().startswith("klien:")
    )
    estimate = brief.get("estimate") if isinstance(brief.get("estimate"), dict) else {}

    def supported(value: str) -> bool:
        numbers = [n.rstrip(".,") for n in re.findall(r"\d[\d.,]*", str(value or ""))]
        return bool(numbers) and all(number in client_text for number in numbers)

    kept: dict[str, str] = {}
    for key in ("range", "timeline"):
        value = str(estimate.get(key) or "")
        if value and supported(value):
            kept[key] = value
        else:
            kept[key] = ""
    kept["note"] = str(estimate.get("note") or "")
    if not kept["range"] and not kept["timeline"]:
        kept["note"] = "Estimasi dan jadwal disusun tim ITZ setelah ruang lingkup disepakati."
    brief["estimate"] = kept
    return brief


def _extract_json(text: str) -> dict[str, Any] | None:
    """Ambil objek JSON pertama dari output model (tahan code fence/preamble)."""
    body = (text or "").strip()
    if body.startswith("```"):
        body = re.sub(r"^```[a-zA-Z]*\s*", "", body)
        body = re.sub(r"\s*```$", "", body)
    start = body.find("{")
    end = body.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        parsed = json.loads(body[start : end + 1])
    except (ValueError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None


# ── State discovery terstruktur (diekstrak per giliran, disimpan di client) ─

DISCOVERY_STATUSES = ("confirmed", "inferred", "unknown", "needs_validation")

PROFILE_TEXT_FIELDS = ("business_name", "industry", "business_model", "business_scale")
PROFILE_LIST_FIELDS = ("products_services", "target_customers")
LIST_SECTIONS = (
    "business_challenges",
    "business_objectives",
    "current_workflows",
    "existing_systems",
    "technology_opportunities",
)
STAGE_ORDER = (
    "not_started",
    "information_gathering",
    "business_understanding",
    "problem_identified",
    "solution_exploration",
    "assessment_ready",
)


def _status(raw: Any, default: str = "unknown") -> str:
    value = re.sub(r"[\s-]+", "_", str(raw or "").strip().lower())
    return value if value in DISCOVERY_STATUSES else default


def _field(raw: Any, *, list_value: bool = False) -> dict[str, Any]:
    """Satu field profile: {value, status, evidence}. Toleran terhadap tipe LLM."""
    if isinstance(raw, dict):
        value = raw.get("value")
        status = _status(raw.get("status"), "unknown")
        evidence = _clean(raw.get("evidence"), 180)
    else:
        value = raw
        # Model kadang mengembalikan nilai mentah tanpa status. Nilai yang ada
        # tetap bukan fakta terkonfirmasi: tandai inferred.
        status = "inferred" if value else "unknown"
        evidence = ""
    if list_value:
        items = _clean_list(value)
        if items and status == "unknown":
            status = "inferred"
        return {"value": items, "status": status if items else "unknown", "evidence": evidence}
    text = _clean(value, 200)
    if text and status == "unknown":
        status = "inferred"
    return {"value": text, "status": status if text else "unknown", "evidence": evidence}


def _section(raw: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in raw or []:
        if isinstance(entry, dict):
            value = _clean(entry.get("value") or entry.get("name"), 300)
            status = _status(entry.get("status"), "inferred" if value else "unknown")
            evidence = _clean(entry.get("evidence"), 180)
        else:
            value = _clean(entry, 300)
            status = "inferred" if value else "unknown"
            evidence = ""
        if value and value not in seen:
            seen.add(value)
            out.append({"value": value, "status": status, "evidence": evidence})
        if len(out) >= 12:
            break
    return out


def _recommendations(raw: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for entry in raw or []:
        if not isinstance(entry, dict):
            text = _clean(entry, 160)
            if text:
                out.append(
                    {
                        "name": text,
                        "problem": "",
                        "approach": "",
                        "benefits": "",
                        "technologies": [],
                        "complexity": "",
                        "cost_category": "",
                        "priority": "",
                    }
                )
        else:
            name = _clean(entry.get("name") or entry.get("solution_name"), 160)
            if not name:
                continue
            out.append(
                {
                    "name": name,
                    "problem": _clean(entry.get("problem") or entry.get("problem_addressed"), 400),
                    "approach": _clean(entry.get("approach") or entry.get("proposed_approach"), 400),
                    "benefits": _clean(entry.get("benefits") or entry.get("business_benefits"), 400),
                    "technologies": _clean_list(entry.get("technologies") or entry.get("required_technologies")),
                    "complexity": _clean(entry.get("complexity") or entry.get("implementation_complexity"), 60),
                    "cost_category": _clean(entry.get("cost_category") or entry.get("cost"), 40),
                    "priority": _clean(entry.get("priority") or entry.get("recommended_priority"), 40),
                }
            )
        if len(out) >= 5:
            break
    return out


def _merge_section(previous: Any, current: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Gabung item lama + baru per nilai; item baru menimpa status/evidence lama.

    Nilai yang diisi manual klien lewat panel tidak diturunkan statusnya oleh
    ekstraksi model yang hanya menebak (inferred/unknown).
    """
    by_value: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for entry in previous or []:
        if not isinstance(entry, dict):
            continue
        value = _clean(entry.get("value"), 300)
        if not value:
            continue
        by_value[value] = {
            "value": value,
            "status": _status(entry.get("status"), "inferred"),
            "evidence": _clean(entry.get("evidence"), 180),
        }
        order.append(value)
    for entry in current:
        value = entry["value"]
        previous_entry = by_value.get(value)
        if previous_entry is not None and _is_manual_confirmed(previous_entry):
            # Nilai sama dan sudah dikonfirmasi manual: pertahankan penandanya.
            continue
        if value not in by_value:
            order.append(value)
        by_value[value] = entry
    return [by_value[v] for v in order][:16]


def _is_manual_confirmed(field: dict[str, Any]) -> bool:
    """True bila field diisi/dikoreksi klien lewat panel "Berkas kerja"."""
    return field.get("status") == "confirmed" and "diisi manual" in str(field.get("evidence") or "").casefold()


def _prefer_previous(previous: dict[str, Any] | None, current: dict[str, Any]) -> dict[str, Any]:
    """Pertahankan nilai sebelumnya bila ekstraksi baru lebih lemah.

    - Model tidak menemukan apa pun (unknown) -> nilai lama tetap.
    - Nilai lama diisi manual -> nilai yang sama tetap, tebakan model tidak
      menurunkannya.
    """
    if not previous or not previous.get("value"):
        return current
    if current.get("status") == "unknown":
        return previous
    if _is_manual_confirmed(previous):
        if current.get("status") != "confirmed":
            return previous
        if current.get("value") == previous.get("value"):
            return previous
    return current


def _has_profile(state: dict[str, Any]) -> bool:
    profile = state["business_profile"]
    return any(profile[key]["status"] != "unknown" for key in ("industry", "business_model"))


def _compute_stage(state: dict[str, Any]) -> str:
    """Progress dari kelengkapan informasi, bukan jumlah pesan."""
    if not _has_profile(state) and not state["business_challenges"]:
        return "not_started"
    if not _has_profile(state):
        return "information_gathering"
    if not state["business_challenges"]:
        return "business_understanding"
    if not state["business_objectives"]:
        return "problem_identified"
    if not state["technology_opportunities"] and not state["recommendations"]:
        return "solution_exploration"
    return "assessment_ready"


def _normalize_discovery_state(raw: Any, previous: Any = None, transcript: str = "") -> dict[str, Any]:
    """Paksa output model jadi state valid; gabung dengan state sebelumnya.

    `transcript` (opsional) dipakai untuk membaca slot yang hanya muncul di
    ucapan klien (PIC, volume, anggaran, target, platform) tanpa menebak.
    """
    raw = raw if isinstance(raw, dict) else {}
    prev = previous if isinstance(previous, dict) else {}
    raw_profile = raw.get("business_profile") if isinstance(raw.get("business_profile"), dict) else {}
    prev_profile = prev.get("business_profile") if isinstance(prev.get("business_profile"), dict) else {}

    profile: dict[str, Any] = {}
    for key in PROFILE_TEXT_FIELDS:
        field = _field(raw_profile.get(key))
        previous_field = _field(prev_profile.get(key)) if prev_profile.get(key) is not None else None
        field = _prefer_previous(previous_field, field)
        profile[key] = field
    for key in PROFILE_LIST_FIELDS:
        field = _field(raw_profile.get(key), list_value=True)
        previous_field = _field(prev_profile.get(key), list_value=True) if prev_profile.get(key) is not None else None
        field = _prefer_previous(previous_field, field)
        profile[key] = field

    state: dict[str, Any] = {"business_profile": profile}
    for section in LIST_SECTIONS:
        merged = _merge_section(prev.get(section), _section(raw.get(section)))
        state[section] = merged

    state["recommendations"] = _recommendations(raw.get("recommendations"))
    if not state["recommendations"]:
        state["recommendations"] = _recommendations(prev.get("recommendations"))
    # Ringkasan berjalan: pakai yang baru bila ada, jika tidak pertahankan yang lama.
    summary = _clean(raw.get("conversation_summary"), 1200)
    if not summary:
        summary = _clean(prev.get("conversation_summary"), 1200)
    state["conversation_summary"] = summary
    questions = _clean_list(raw.get("open_questions"), max_items=8, item_limit=220)
    if not questions and isinstance(prev.get("open_questions"), list):
        questions = _clean_list(prev.get("open_questions"), max_items=8, item_limit=220)
    state["open_questions"] = questions
    state["discovery_stage"] = _compute_stage(state)

    # Slot wajib: status deterministik dari state + ucapan klien. Gate "siap
    # asesmen" hanya terbuka bila semua slot terisi atau tercatat perlu
    # konfirmasi, bukan sekadar karena jumlah giliran.
    previous_slots = prev.get("slots") if isinstance(prev.get("slots"), dict) else None
    slots = derive_slots(state, transcript, previous_slots)

    # Bila ekstraksi model kosong (mis. rate-limit sementara) namun ucapan klien
    # memuat fakta jelas, salin ke profil/seksi agar panel UI tidak kosong.
    if not raw and transcript and not previous_slots:
        for slot_key, prof_key in (
            ("business_name", "business_name"),
            ("industry", "industry"),
            ("scale", "business_scale"),
        ):
            s = slots.get(slot_key) or {}
            if profile[prof_key]["status"] == "unknown" and s.get("status") == "filled" and s.get("value"):
                profile[prof_key] = {"value": s["value"], "status": "inferred", "evidence": "ucapan klien"}
        for slot_key, sec_key in (
            ("main_challenge", "business_challenges"),
            ("main_objective", "business_objectives"),
            ("current_system", "existing_systems"),
        ):
            s = slots.get(slot_key) or {}
            if not state[sec_key] and s.get("status") == "filled" and s.get("value"):
                state[sec_key] = [{"value": s["value"], "status": "inferred", "evidence": "ucapan klien"}]
        state["discovery_stage"] = _compute_stage(state)

    gate = assessment_gate(slots)
    state["slots"] = slots
    # Kebutuhan baru di tengah jalan membatalkan kesiapan dan memicu analisis
    # ulang, bukan diam-diam menambah fitur ke kesimpulan lama.
    scope = detect_scope_change(prev, state, transcript)
    if scope["required"]:
        gate["ready"] = False
        gate["reasons"] = scope["reasons"]
    state["gate"] = gate
    state["scope_change"] = scope
    prev_stage = str(prev.get("discovery_stage") or "")
    if gate["ready"]:
        state["discovery_stage"] = "assessment_ready"
    elif state["discovery_stage"] == "assessment_ready" or (scope["required"] and prev_stage == "assessment_ready"):
        # Informasi mentah lengkap tetapi slot wajib masih bolong / berubah.
        state["discovery_stage"] = "solution_exploration"
    return state


_DISCOVERY_STATE_SYSTEM_PROMPT = (
    "Kamu adalah mesin ekstraksi konteks discovery bisnis. Baca transkrip antara Klien dan "
    "Konsultan, lalu kembalikan SATU objek JSON valid tanpa markdown/penjelasan. Bahasa Indonesia. "
    "Tugasmu HANYA merangkum apa yang benar-benar dikatakan klien, bukan menebak. "
    "Aturan status: 'confirmed' = klien menyebut eksplisit; 'inferred' = kesimpulan wajar dari ucapan "
    "klien; 'unknown' = belum ada info; 'needs_validation' = perlu dikonfirmasi. "
    "Jangan mengarang nama bisnis, angka, anggaran, atau sistem yang tidak disebut. "
    "business_challenges hanya diisi bila klien benar-benar menyebut masalah atau kendala; "
    "niat membangun produk baru bukan masalah bisnis. "
    "Jangan memaksakan solusi AI: technology_opportunities/recommendations boleh berupa perbaikan proses, "
    "website, aplikasi, CRM, ERP, otomasi, integrasi, analitik, atau AI. "
    "recommendations dan technology_opportunities hanya diisi bila klien sudah menyebut kebutuhan/masalah "
    "yang cukup; jangan mengarang solusi atau stack teknologi dari niat membangun produk. "
    "open_questions hanya berisi pertanyaan yang BELUM dijawab klien; jangan memasukkan ulang yang sudah terjawab. "
    "conversation_summary: ringkasan padat 2-4 kalimat berisi fakta penting yang sudah disebut klien "
    "(nama usaha, angka, kanal, preferensi, keputusan). Bila di transkrip ada 'Ringkasan sebelumnya', "
    "gabungkan: pertahankan fakta lama yang masih berlaku, tambahkan yang baru, buang yang sudah dikoreksi. "
    "Hanya fakta dari ucapan klien, tanpa dugaan. "
    "Skema: "
    '{"business_profile": {"business_name": {"value": str, "status": str, "evidence": str}, '
    '"industry": {...}, "business_model": {...}, '
    '"products_services": {"value": [str], "status": str, "evidence": str}, '
    '"target_customers": {"value": [str], "status": str, "evidence": str}, "business_scale": {...}}, '
    '"business_challenges": [{"value": str, "status": str, "evidence": str}], '
    '"business_objectives": [{"value": str, "status": str, "evidence": str}], '
    '"current_workflows": [{"value": str, "status": str, "evidence": str}], '
    '"existing_systems": [{"value": str, "status": str, "evidence": str}], '
    '"technology_opportunities": [{"value": str, "status": str, "evidence": str}], '
    '"recommendations": [{"name": str, "problem": str, "approach": str, "benefits": str, '
    '"technologies": [str], "complexity": "Low|Medium|High", "cost_category": "Low|Medium|High", '
    '"priority": str}], '
    '"open_questions": [str], "conversation_summary": str}'
)


async def _extract_discovery_state(history: list[dict[str, str]], previous_summary: str = "") -> dict[str, Any] | None:
    transcript = _transcript_text(history, None)
    if not transcript:
        return None
    carry = _clean(previous_summary, 1200)
    body = f"Transkrip:\n\n{transcript[:12000]}"
    if carry:
        # Ringkasan lama dibawa agar fakta di luar jendela transkrip tidak hilang.
        body = f"Ringkasan sebelumnya:\n{carry}\n\n{body}"
    messages = [
        {"role": "system", "content": _DISCOVERY_STATE_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"{body}\n\nKembalikan JSON state discovery.",
        },
    ]
    text = await agent_orchestrator.complete(messages, temperature=0.1, max_tokens=1200)
    return _extract_json(text)


def _transcript_text(history: list[dict[str, str]], last_message: str | None) -> str:
    lines = []
    for msg in history[-24:]:
        role = "Klien" if str(msg.get("role")) == "user" else "Konsultan"
        lines.append(f"{role}: {_clean(msg.get('content'), 900)}")
    if last_message:
        lines.append(f"Klien: {_clean(last_message, 900)}")
    return "\n".join(lines)


def _brief_to_markdown(brief: dict[str, Any], name: str, contact_channel: str, contact_value: str) -> str:
    """Markdown brief mengikuti delapan bagian wajib v2."""

    def bullets(items: list[str], empty: str = "(belum diisi)") -> str:
        return "\n".join(f"- {x}" for x in items) if items else f"- {empty}"

    profile = list(brief.get("profile") or [])
    profile.append(f"Kontak: {contact_channel} · {contact_value}")
    challenges = ([brief["problem"]] if brief.get("problem") else []) + list(brief.get("challenges") or [])
    systems = list(brief.get("current_stack") or []) + list(brief.get("data_available") or [])
    opportunities = (
        ([brief["recommended_solution"]] if brief.get("recommended_solution") else [])
        + list(brief.get("opportunities") or [])
        + list(brief.get("suggested_scope") or [])
    )
    integrations = [
        f"**{i['name']}** - {i['why']}" if i.get("why") else f"**{i['name']}**"
        for i in (brief.get("integrations") or [])
    ]
    opportunities += integrations

    estimate = brief.get("estimate") or {}
    estimate_bits = [x for x in (estimate.get("range"), estimate.get("timeline")) if x]
    assumptions = list(brief.get("assumptions") or [])
    if estimate_bits:
        assumptions.append("Estimasi " + " · ".join(estimate_bits) + " (kisaran kasar, perlu konfirmasi).")
    if estimate.get("note"):
        assumptions.append(str(estimate["note"]))

    unknowns = list(brief.get("unknowns") or [])
    needs_confirmation = list(brief.get("needs_confirmation") or [])

    return (
        f"# Brief Proyek - {brief['project_title']}\n\n"
        f"**Disiapkan untuk:** {name}\n\n"
        "## Profil\n"
        f"{bullets(profile)}\n\n"
        "## Keluhan dan tantangan\n"
        f"{bullets(challenges)}\n\n"
        "## Tujuan\n"
        f"{bullets(brief.get('goals') or [])}\n\n"
        "## Sistem saat ini\n"
        f"{bullets(systems)}\n\n"
        "## Peluang solusi (awal, belum final)\n"
        f"{bullets(opportunities)}\n\n"
        "## Asumsi\n"
        f"{bullets(assumptions)}\n\n"
        "## Perlu dikonfirmasi\n"
        f"{bullets(needs_confirmation, 'Tidak ada; tim akan memeriksa saat kontak.')}\n\n"
        "## Belum diketahui\n"
        f"{bullets(unknowns, 'Tidak ada yang dicatat; tim akan memeriksa saat kontak.')}\n\n"
        "> Brief ini hanya memuat data yang disebut klien atau ditandai sebagai asumsi. "
        "Peluang solusi dan estimasi bersifat awal, bukan penawaran resmi.\n"
    )


_BRIEF_SYSTEM_PROMPT = (
    "Kamu adalah analis bisnis dan arsitek proyek senior dari studio teknologi ITZ. "
    "Tugasmu merangkum dan menganalisis secara mendalam transkrip sesi discovery menjadi Brief Proyek "
    "yang profesional, terstruktur, jelas, dan siap dipakai tim eksekusi maupun klien. "
    "Balas HANYA dengan satu objek JSON valid, tanpa markdown, tanpa penjelasan. Gunakan Bahasa Indonesia formal yang lugas. "
    "ATURAN WAJIB (SANGAT KETAT): "
    "1) Fakta murni dari klien: masukkan HANYA fakta, kebutuhan, dan data yang benar-benar disebut klien. "
    "   Data yang tidak disebut masukkan ke 'unknowns', JANGAN dikarang. "
    "2) DILARANG MENAMBAH DI LUAR KEBUTUHAN USER: jangan menambahkan fitur tambahan, modul ekstra, aplikasi "
    "   tambahan, atau kanal baru yang tidak diminta klien ke dalam 'recommended_solution', 'suggested_scope', "
    "   atau 'opportunities'. Fokus 100% menjabarkan solusi yang langsung menyelesaikan kebutuhan inti klien. "
    "3) Analisis mendalam & terjabarkan: "
    "   - 'problem': jabarkan secara rinci (3-5 kalimat) akar masalah atau kebutuhan inti yang disampaikan klien "
    "     beserta dampaknya terhadap operasional harian (bila klien hanya menyebut ingin membangun sesuatu, "
    "     jabarkan kebutuhan tersebut tanpa mengarang kerugian). "
    "   - 'challenges': rinci hambatan spesifik yang dialami klien dari transkrip. "
    "   - 'recommended_solution': jabarkan secara jelas dan terstruktur bagaimana solusi yang diusulkan bekerja "
    "     dari awal sampai akhir untuk menjawab kebutuhan klien (tanpa fitur tambahan di luar permintaan). "
    "   - 'suggested_scope': pecah ruang lingkup inti yang benar-benar dibutuhkan klien menjadi butir konkret. "
    "   - 'current_stack' & 'data_available': catat sistem, alat, atau pencatatan yang sedang dipakai klien saat ini. "
    "   - 'integrations': hanya integrasi yang memang dibutuhkan oleh alur klien, jelaskan alasannya secara singkat. "
    "   - 'risks' & 'assumptions': identifikasi risiko operasional/teknis nyata dan asumsi kerja dari transkrip. "
    "   - 'needs_confirmation': hal spesifik yang perlu dikonfirmasi tim teknis sebelum pengerjaan dimulai. "
    "   - 'next_steps': 3-4 langkah tindak lanjut konkret dari tinjauan brief hingga tahap implementasi awal. "
    "4) Jangan menyebut harga, durasi, atau tanggal pasti kecuali disebut klien sendiri; jangan menyebut klien lain atau studi kasus. "
    "Skema JSON yang wajib dipakai: "
    '{"project_title": str, "profile": [str], "problem": str, "challenges": [str], "goals": [str], '
    '"current_stack": [str], "data_available": [str], "recommended_solution": str, '
    '"integrations": [{"name": str, "why": str}], "suggested_scope": [str], "opportunities": [str], '
    '"estimate": {"range": str, "timeline": str, "note": str}, '
    '"success_metrics": [{"metric": str, "baseline": str, "target": str, "how_to_measure": str}], '
    '"assumptions": [str], "needs_confirmation": [str], "out_of_scope": [str], "risks": [str], '
    '"next_steps": [str], "unknowns": [str]}'
)


async def _generate_brief(history: list[dict[str, str]], last_message: str | None) -> dict[str, Any]:
    transcript = _transcript_text(history, last_message)
    if not transcript:
        raise HTTPException(status_code=400, detail="Belum ada percakapan untuk dirangkum")

    messages = [
        {"role": "system", "content": _BRIEF_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"Transkrip discovery:\n\n{transcript[:12000]}\n\n"
                "Susun Brief Proyek yang mendalam, terstruktur, jelas, dan ketat hanya sesuai kebutuhan klien (JSON saja)."
            ),
        },
    ]
    text = await agent_orchestrator.complete(messages, temperature=0.15, max_tokens=2200)
    parsed = _extract_json(text)
    if not parsed:
        # Fallback heuristik: jangan gagalkan klien yang sudah mengisi kontak.
        logger.warning("[discovery] ringkasan brief bukan JSON valid; memakai fallback heuristik")
        parsed = {
            "project_title": "Proyek baru",
            "problem": _clean(transcript, 900),
            "goals": [],
            "current_stack": [],
            "data_available": [],
            "recommended_solution": "",
            "integrations": [],
            "suggested_scope": [],
            "estimate": {},
            "risks": ["Brief ini dibuat otomatis tanpa ringkasan model - perlu ditinjau tim."],
            "next_steps": ["Tinjau brief bersama tim", "Konfirmasi lingkup dan jadwal"],
        }
    return _sanitize_estimate(_normalize_brief(parsed), transcript)


def _owner_email() -> str:
    """Email owner ITZ: OWNER_EMAIL, lalu MAIL_FROM, lalu SMTP_USER."""
    explicit = os.getenv("OWNER_EMAIL", "").strip()
    if explicit:
        return explicit
    match = re.search(r"[\w.+-]+@[\w.-]+\.\w+", os.getenv("MAIL_FROM", ""))
    if match:
        return match.group(0)
    user = os.getenv("SMTP_USER", "").strip()
    return user if "@" in user else ""


def _email_brief(brief: dict[str, Any], markdown: str, name: str, channel: str, contact: str) -> None:
    """Kirim brief ke owner (best-effort; tidak menggagalkan penyimpanan)."""
    to = _owner_email()
    if not to:
        logger.warning("[discovery] owner email tidak dikonfigurasi; email brief dilewati")
        return
    try:
        try:
            from backend.security.otp import MailError, send_mail
        except ImportError:
            from security.otp import MailError, send_mail  # type: ignore

        title = str(brief.get("project_title") or "Brief proyek baru")
        html = (
            f"<h3>{_esc(title)}</h3>"
            f"<p>Dari: {_esc(name)} ({_esc(channel)}: {_esc(contact)})</p>"
            f"<pre style='white-space:pre-wrap;font-family:inherit'>{_esc(markdown)}</pre>"
        )
        send_mail(to, f"[Brief Baru] {title} - {name}", html)
        logger.info("[discovery] brief dikirim ke owner email")
    except MailError as e:
        logger.warning(f"[discovery] email brief gagal: {e}")
    except Exception as e:
        logger.warning(f"[discovery] email brief error: {e}")


# ── Endpoint publik ───────────────────────────────────────────────────────


@router.get("/config")
def discovery_config(request: Request, session_id: str | None = None):
    """Parameter aktif untuk UI: ambang RAG, batas turn, sisa turn sesi."""
    authenticated_user = get_discovery_user(request)
    authenticated = authenticated_user is not None
    limits = discovery_limits()
    # Pengguna login dapat sesi lebih panjang; tamu memakai batas default admin.
    max_turns = MEMBER_MAX_TURNS if authenticated else limits["max_turns"]
    remaining = None
    sid = normalize_session_id(session_id)
    if sid:
        used = DatabaseService.peek_rate_limit(f"disc:turn:{sid}")
        if used is not None:
            remaining = max(0, max_turns - int(used))
    settings = DatabaseService.get_app_settings()
    user = authenticated_user
    return {
        "max_turns": max_turns,
        "authenticated": authenticated,
        "user": (
            {
                "username": user.get("username"),
                "display_name": user.get("display_name"),
                "email": user.get("email"),
            }
            if user
            else None
        ),
        "remaining_turns": remaining,
        "threshold_low": float(settings.get("rag_threshold_low") or 0.55),
        "threshold_high": float(settings.get("rag_threshold_high") or 0.67),
        "compare_enabled": True,
        # State sesi tersimpan di server: dipakai memulihkan panel saat refresh.
        "state": DatabaseService.get_discovery_state(sid) if sid else None,
    }


@router.post("/brief")
async def save_brief(payload: BriefRequest, request: Request, background: BackgroundTasks):
    """Rangkum sesi jadi brief terstruktur, simpan lead, kembalikan markdown."""
    session_id = normalize_session_id(payload.session_id) or "unknown"
    ip = get_client_ip(request)
    enforce_rate_limit(
        f"disc:brief:{ip}",
        5,
        86400,
        durable=True,
        detail="Batas pembuatan brief harian tercapai. Hubungi kami langsung.",
    )

    history = [m.model_dump() for m in payload.history] if payload.history else []
    brief = await _generate_brief(history, payload.last_message)
    # Slot yang belum terisi dari panel ditambahkan apa adanya; tidak menebak.
    extra_unknowns = [_clean(x, 120) for x in (payload.unknown_slots or []) if _clean(x, 120)]
    if extra_unknowns:
        brief["unknowns"] = list(dict.fromkeys([*(brief.get("unknowns") or []), *extra_unknowns]))
    pending = [_clean(x, 120) for x in (payload.needs_confirmation_slots or []) if _clean(x, 120)]
    if pending:
        brief["needs_confirmation"] = list(dict.fromkeys([*(brief.get("needs_confirmation") or []), *pending]))
    markdown = _brief_to_markdown(brief, payload.name.strip(), payload.contact_channel, payload.contact_value.strip())

    # Kaitkan brief ke akun klien bila sedang login agar tampil di "Brief Saya".
    auth_user = get_discovery_user(request)
    stored_brief = dict(brief)
    if auth_user is not None:
        stored_brief["_owner"] = {
            "user_id": str(auth_user.get("id") or ""),
            "email": str(auth_user.get("email") or "").strip().lower(),
        }

    transcript = ([*history, {"role": "user", "content": payload.last_message}] if payload.last_message else history)[
        -40:
    ]
    try:
        row = DatabaseService.create_discovery_brief(
            {
                "session_key": session_id,
                "name": payload.name.strip(),
                "contact_channel": payload.contact_channel,
                "contact_value": payload.contact_value.strip(),
                "summary": brief.get("problem") or brief.get("recommended_solution"),
                "brief": stored_brief,
                "transcript": transcript,
                "turn_count": len(history),
            }
        )
    except Exception as e:
        logger.warning(f"[discovery] gagal menyimpan brief: {e}")
        row = {"id": None}

    logger.info(
        "[discovery] brief disimpan id=%s channel=%s turns=%s",
        row.get("id"),
        payload.contact_channel,
        len(history),
    )
    background.add_task(
        _email_brief,
        brief,
        markdown,
        payload.name.strip(),
        payload.contact_channel,
        payload.contact_value.strip(),
    )
    return {
        "id": row.get("id"),
        "brief": brief,
        "markdown": markdown,
        "created_at": row.get("created_at"),
    }


@router.post("/context")
async def extract_context(payload: ContextRequest, request: Request):
    """Ekstrak konteks bisnis terstruktur dari transkrip (state disimpan client).

    Satu panggilan model per request; dipanggil client secara berkala, bukan tiap
    frame stream. Bila model gagal/mengembalikan non-JSON, state sebelumnya
    dipertahankan agar panel tidak kosong.
    """
    session_id = normalize_session_id(payload.session_id)
    ip = get_client_ip(request)
    enforce_rate_limit(
        f"disc:ctx:{ip}",
        30,
        3600,
        durable=True,
        detail="Batas pembaruan insight tercapai. Coba lagi beberapa saat lagi.",
    )
    history = [m.model_dump() for m in payload.history]
    prev = payload.previous if isinstance(payload.previous, dict) else {}
    summary = str(prev.get("conversation_summary") or "")
    raw = await _extract_discovery_state(history, summary)
    state = _normalize_discovery_state(raw or {}, payload.previous, _transcript_text(history, None))
    logger.info(
        "[discovery] context stage=%s challenges=%s session=%s",
        state["discovery_stage"],
        len(state["business_challenges"]),
        session_id,
    )
    if session_id:
        # Persist best-effort: state juga dikirim balik ke client untuk disimpan.
        DatabaseService.save_discovery_state(session_id, state)
    return {"state": state, "session_id": session_id}


@router.post("/state")
def sync_state(payload: StateRequest, request: Request):
    """Hitung ulang slot, gerbang, dan tahap dari isian panel (tanpa LLM).

    Dipanggil client setelah klien mengoreksi/menambah "Berkas kerja" secara
    manual, supaya ringkasan dan gerbang "siap asesmen" langsung mengikuti
    isian terbaru tanpa menunggu ekstraksi transkrip berikutnya.
    """
    ip = get_client_ip(request)
    enforce_rate_limit(
        f"disc:state:{ip}",
        600,
        3600,
        detail="Terlalu banyak pembaruan berkas kerja. Coba lagi sebentar lagi.",
    )
    session_id = normalize_session_id(payload.session_id)
    state = _normalize_discovery_state({}, payload.state, "")
    if session_id:
        DatabaseService.save_discovery_state(session_id, state)
    return {"state": state, "session_id": session_id}


@router.get("/my-briefs")
def list_my_briefs(request: Request, limit: int = 30):
    """Riwayat brief & status tindak lanjut milik klien yang sedang login."""
    user = get_discovery_user(request)
    if user is None:
        raise HTTPException(status_code=401, detail="Masuk ke akun untuk melihat riwayat brief Anda.")
    rows = DatabaseService.list_user_discovery_briefs(
        str(user.get("id") or ""),
        str(user.get("email") or ""),
        limit=limit,
    )
    items = []
    for row in rows:
        raw_brief = row.get("brief") if isinstance(row.get("brief"), dict) else {}
        brief = _normalize_brief(raw_brief)
        status = str(row.get("status") or "new")
        name = str(row.get("name") or user.get("display_name") or user.get("username") or "Klien")
        channel = str(row.get("contact_channel") or "email")
        contact = str(row.get("contact_value") or user.get("email") or "")
        items.append(
            {
                "id": row.get("id"),
                "project_title": brief.get("project_title") or "Brief Proyek",
                "status": status,
                "status_label": BRIEF_STATUS_LABELS.get(status, status),
                "summary": row.get("summary") or brief.get("problem") or "",
                "created_at": row.get("created_at"),
                "updated_at": row.get("updated_at"),
                "markdown": _brief_to_markdown(brief, name, channel, contact),
            }
        )
    return {"briefs": items}


@router.post("/documents/extract")
async def extract_discovery_document(request: Request, file: UploadFile = File(...)):
    """Unggah dokumen konteks bisnis (SOP/katalog/PDF/CSV) untuk klien login di /chat."""
    user = get_discovery_user(request)
    if user is None:
        raise HTTPException(status_code=401, detail="Masuk ke akun untuk melampirkan dokumen konteks bisnis.")
    ip = get_client_ip(request)
    enforce_rate_limit(
        f"disc:doc:{user.get('id')}:{ip}",
        12,
        3600,
        durable=True,
        detail="Batas unggah dokumen per jam tercapai. Coba lagi nanti.",
    )
    try:
        from backend.api.documents import (
            MAX_CONTENT_CHARS,
            MAX_FILE_BYTES,
            _extract_text,
            _validate_magic_bytes,
        )
    except ImportError:
        from api.documents import (  # type: ignore
            MAX_CONTENT_CHARS,
            MAX_FILE_BYTES,
            _extract_text,
            _validate_magic_bytes,
        )

    filename = os.path.basename(str(file.filename or "")).strip() or "Dokumen"
    suffix = os.path.splitext(filename)[1].lower()
    if suffix not in _DISCOVERY_DOC_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Format didukung: .pdf, .txt, .md, .csv")
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="File kosong")
    if len(raw) > MAX_FILE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File terlalu besar (maksimal {MAX_FILE_BYTES // (1024 * 1024)} MB)",
        )
    _validate_magic_bytes(raw, ".txt" if suffix == ".csv" else suffix)
    content, page_count, chunks, _ocr = await run_in_threadpool(
        _extract_text, raw, ".txt" if suffix == ".csv" else suffix
    )
    if not content:
        raise HTTPException(status_code=400, detail="Tidak ada teks yang bisa dibaca dari file ini")
    truncated = len(content) > MAX_CONTENT_CHARS
    if truncated:
        content = content[:MAX_CONTENT_CHARS]
    doc = await run_in_threadpool(
        DatabaseService.save_user_document,
        str(user["id"]),
        title=filename,
        content=content,
        file_type=suffix.lstrip("."),
        truncated=truncated,
        page_count=page_count,
        chunks=chunks,
    )
    return {"status": "success", "document": DatabaseService.public_document_metadata(doc)}


# ── Endpoint admin: prospek ───────────────────────────────────────────────


@admin_router.get("/discovery/briefs")
def admin_list_briefs(
    limit: int = 100,
    status: str | None = None,
    admin: str = Depends(get_current_admin),
):
    return {
        "briefs": DatabaseService.list_discovery_briefs(limit=limit, status=status),
        "statuses": list(BRIEF_STATUSES),
    }


@admin_router.get("/discovery/briefs/{brief_id}")
def admin_get_brief(brief_id: str, admin: str = Depends(get_current_admin)):
    row = DatabaseService.get_discovery_brief(brief_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Brief tidak ditemukan")
    return {"brief": row}


@admin_router.patch("/discovery/briefs/{brief_id}")
def admin_update_brief(
    brief_id: str,
    payload: BriefPatch,
    request: Request,
    admin: str = Depends(get_current_admin),
):
    if payload.status and payload.status not in BRIEF_STATUSES:
        raise HTTPException(status_code=400, detail="Status tidak dikenal")
    row = DatabaseService.update_discovery_brief(brief_id, {"status": payload.status, "notes": payload.notes})
    if row is None:
        raise HTTPException(status_code=404, detail="Brief tidak ditemukan atau status tidak valid")
    logger.info("[discovery] prospek %s diperbarui oleh %s -> %s", brief_id, admin, row.get("status"))
    return {"brief": row}

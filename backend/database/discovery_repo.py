"""Penyimpanan brief discovery (lead) - Supabase dengan fallback JSON lokal.

Percakapan discovery tidak ditulis per turn (mahal di serverless). Transcript
dikirim client satu kali saat menyimpan brief, lalu disimpan sebagai jsonb.
"""

import uuid
from datetime import datetime
from typing import Any

# Pipeline follow-up yang ditampilkan di tab Prospek.
BRIEF_STATUSES = ("new", "contacted", "quoted", "won", "lost")


class DiscoveryMixin:
    @staticmethod
    def _discovery_file() -> str:
        return "discovery_briefs.json"

    @staticmethod
    def create_discovery_brief(data: dict[str, Any]) -> dict[str, Any]:
        from backend.database.db import DatabaseService, _read_local_json, _write_local_json, logger, supabase_client

        now = datetime.now().isoformat()
        row = {
            "id": str(uuid.uuid4()),
            "session_key": str(data.get("session_key") or ""),
            "name": (str(data.get("name")).strip() if data.get("name") else None),
            "contact_channel": (str(data.get("contact_channel")).strip() if data.get("contact_channel") else None),
            "contact_value": (str(data.get("contact_value")).strip() if data.get("contact_value") else None),
            "summary": (str(data.get("summary")).strip() if data.get("summary") else None),
            "brief": data.get("brief") or {},
            "transcript": data.get("transcript") or [],
            "status": "new",
            "notes": None,
            "turn_count": int(data.get("turn_count") or 0),
            "created_at": now,
            "updated_at": now,
        }
        if supabase_client:
            try:
                res = supabase_client.table("discovery_briefs").insert(row).execute()
                if res.data:
                    return res.data[0]
            except Exception as e:
                logger.warning(f"Error saving discovery_brief in Supabase: {e}")
        rows = _read_local_json(DatabaseService._discovery_file(), [])
        rows.append(row)
        _write_local_json(DatabaseService._discovery_file(), rows)
        return row

    @staticmethod
    def list_discovery_briefs(limit: int = 100, status: str | None = None) -> list[dict[str, Any]]:
        from backend.database.db import DatabaseService, _read_local_json, logger, supabase_client

        limit = max(1, min(500, int(limit or 100)))
        status = (status or "").strip() or None
        if status and status not in BRIEF_STATUSES:
            status = None
        if supabase_client:
            try:
                query = supabase_client.table("discovery_briefs").select("*")
                if status:
                    query = query.eq("status", status)
                res = query.order("created_at", desc=True).limit(limit).execute()
                if res.data is not None:
                    return res.data
            except Exception as e:
                logger.warning(f"Error listing discovery_briefs in Supabase: {e}")
        rows = _read_local_json(DatabaseService._discovery_file(), [])
        if status:
            rows = [r for r in rows if str(r.get("status")) == status]
        rows.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
        return rows[:limit]

    @staticmethod
    def get_discovery_brief(brief_id: str) -> dict[str, Any] | None:
        from backend.database.db import DatabaseService, _read_local_json, logger, supabase_client

        if supabase_client:
            try:
                res = supabase_client.table("discovery_briefs").select("*").eq("id", brief_id).limit(1).execute()
                if res.data:
                    return res.data[0]
                return None
            except Exception as e:
                logger.warning(f"Error reading discovery_brief in Supabase: {e}")
        for row in _read_local_json(DatabaseService._discovery_file(), []):
            if str(row.get("id")) == str(brief_id):
                return row
        return None

    @staticmethod
    def update_discovery_brief(brief_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
        """Update status/notes prosepek. Return baris terbaru atau None."""
        from backend.database.db import DatabaseService, _read_local_json, _write_local_json, logger, supabase_client

        clean: dict[str, Any] = {"updated_at": datetime.now().isoformat()}
        status = str(patch.get("status") or "").strip()
        if status:
            if status not in BRIEF_STATUSES:
                return None
            clean["status"] = status
        if "notes" in patch:
            notes = patch.get("notes")
            clean["notes"] = str(notes).strip()[:2000] if notes else None

        if supabase_client:
            try:
                res = supabase_client.table("discovery_briefs").update(clean).eq("id", brief_id).execute()
                if res.data:
                    return res.data[0]
            except Exception as e:
                logger.warning(f"Error updating discovery_brief in Supabase: {e}")
        rows = _read_local_json(DatabaseService._discovery_file(), [])
        updated = None
        for row in rows:
            if str(row.get("id")) == str(brief_id):
                row.update(clean)
                updated = row
        if updated is not None:
            _write_local_json(DatabaseService._discovery_file(), rows)
        return updated

    @staticmethod
    def list_user_discovery_briefs(
        user_id: str,
        email: str = "",
        limit: int = 30,
    ) -> list[dict[str, Any]]:
        """Daftar brief milik user login (dicocokkan lewat brief._owner atau email kontak)."""
        from backend.database.db import DatabaseService

        uid = str(user_id or "").strip()
        em = str(email or "").strip().lower()
        if not uid and not em:
            return []
        rows = DatabaseService.list_discovery_briefs(limit=300)
        matched: list[dict[str, Any]] = []
        for row in rows:
            brief = row.get("brief") if isinstance(row.get("brief"), dict) else {}
            owner = brief.get("_owner") if isinstance(brief.get("_owner"), dict) else {}
            owner_uid = str(owner.get("user_id") or "").strip()
            owner_em = str(owner.get("email") or "").strip().lower()
            contact_ch = str(row.get("contact_channel") or "").strip().lower()
            contact_val = str(row.get("contact_value") or "").strip().lower()
            if (uid and owner_uid == uid) or (em and (owner_em == em or (contact_ch == "email" and contact_val == em))):
                matched.append(row)
            if len(matched) >= max(1, min(100, int(limit or 30))):
                break
        return matched

    @staticmethod
    def count_discovery_briefs() -> int:
        from backend.database.db import DatabaseService

        return len(DatabaseService.list_discovery_briefs(limit=500))

    # ── State sesi discovery (bertahan lintas refresh/perangkat) ──────────────

    @staticmethod
    def _discovery_session_file() -> str:
        return "discovery_sessions.json"

    @staticmethod
    def save_discovery_state(session_key: str, state: dict[str, Any]) -> None:
        """Simpan state discovery per sesi (best-effort; jangan gagalkan request)."""
        from backend.database.db import (
            DatabaseService,
            _read_local_json,
            _write_local_json,
            logger,
            supabase_client,
        )

        key = str(session_key or "").strip()
        if not key or not isinstance(state, dict):
            return
        row = {"session_key": key, "state": state, "updated_at": datetime.now().isoformat()}
        if supabase_client:
            try:
                supabase_client.table("discovery_sessions").upsert(row, on_conflict="session_key").execute()
                return
            except Exception as e:
                logger.warning(f"[discovery] gagal simpan state sesi: {e}")
        rows = _read_local_json(DatabaseService._discovery_session_file(), [])
        for r in rows:
            if str(r.get("session_key")) == key:
                r.update(row)
                break
        else:
            rows.append(row)
        _write_local_json(DatabaseService._discovery_session_file(), rows[-500:])

    @staticmethod
    def get_discovery_state(session_key: str) -> dict[str, Any] | None:
        """Ambil state discovery tersimpan untuk sesi; None bila tidak ada."""
        from backend.database.db import DatabaseService, _read_local_json, logger, supabase_client

        key = str(session_key or "").strip()
        if not key:
            return None
        if supabase_client:
            try:
                res = (
                    supabase_client.table("discovery_sessions")
                    .select("state")
                    .eq("session_key", key)
                    .limit(1)
                    .execute()
                )
                if res.data:
                    state = res.data[0].get("state")
                    return state if isinstance(state, dict) else None
                return None
            except Exception as e:
                logger.warning(f"[discovery] gagal baca state sesi: {e}")
        for r in _read_local_json(DatabaseService._discovery_session_file(), []):
            if str(r.get("session_key")) == key:
                state = r.get("state")
                return state if isinstance(state, dict) else None
        return None

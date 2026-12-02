"""Regresi performa panel Users.

Kontrak:
- `status_map` untuk N user hanya memakai 2 query bulk ke `user_daily_quota`
  dan membaca batas default SEKALI (bukan per user).

Jalankan:
  python -m pytest backend/tests/test_quota_perf.py -q
"""

import os
import sys

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-that-is-long-enough-32chars")
os.environ.setdefault("ADMIN_PASSWORD_HASH", "$2b$12$abcdefghijklmnopqrstuuS4pU0CxAAKx4tVhKq8yjLaQG9m7kyK6")


@pytest.fixture
def db(tmp_path, monkeypatch):
    from backend.database import db as m

    monkeypatch.setattr(m, "supabase_client", None)
    monkeypatch.setattr(m, "LOCAL_DATA_DIR", str(tmp_path))
    m.config_cache.clear()
    return m.DatabaseService


class _Resp:
    def __init__(self, data):
        self.data = data


class _Table:
    def __init__(self, client, name):
        self._c = client
        self._name = name
        self._cols = None
        self._eq_day = None

    def select(self, cols="*"):
        self._cols = cols
        return self

    def eq(self, col, val):
        if col == "quota_day":
            self._eq_day = val
        return self

    def order(self, *_a, **_k):
        return self

    def limit(self, *_a, **_k):
        return self

    def execute(self):
        self._c.selects.append((self._name, self._cols, self._eq_day))
        if self._name == "user_daily_quota":
            return _Resp(self._c.usage)
        return _Resp([])


class _Client:
    """Supabase palsu: hitung tiap select, tanpa update/rpc."""

    def __init__(self, usage=None):
        self.usage = usage or []
        self.selects: list[tuple[str, str | None, str | None]] = []

    def table(self, name):
        return _Table(self, name)


def _users(n):
    return [{"id": f"u{i}", "username": f"user{i}", "max_prompts": 0, "prompts_used": 0} for i in range(n)]


def test_status_map_uses_bulk_queries_only(db, monkeypatch):
    client = _Client(usage=[{"user_id": "u0", "prompts_used": 3}])
    from backend.database import db as m

    monkeypatch.setattr(m, "supabase_client", client)

    out = db.status_map(_users(12))

    assert len(out) == 12
    names = [s[0] for s in client.selects]
    # Dua peta pemakaian (harian & kumulatif), plus app_settings sekali.
    assert names.count("user_daily_quota") == 2
    assert names.count("app_settings") == 1
    assert "orders" not in names
    assert "pricing_config" not in names


def test_default_limit_read_once_per_status_map(db, monkeypatch):
    """Batas default tidak boleh dibaca per user (N user = tetap 1 baca)."""
    calls = {"n": 0}
    original = db.get_app_settings

    def counting():
        calls["n"] += 1
        return original()

    monkeypatch.setattr(db, "get_app_settings", staticmethod(counting))

    db.status_map(_users(25))

    assert calls["n"] == 1, calls

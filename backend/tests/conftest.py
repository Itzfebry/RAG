"""Konfigurasi default test suite agar deterministik di lokal dan CI (tanpa .env)."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

# Set sebelum backend.* di-import agar tidak tergantung .env lokal maupun
# memicu warmup model sentence-transformers lokal saat test berjalan.
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-that-is-long-enough-32chars")
os.environ.setdefault("ADMIN_PASSWORD_HASH", "$2b$12$abcdefghijklmnopqrstuuS4pU0CxAAKx4tVhKq8yjLaQG9m7kyK6")
os.environ.setdefault("EMBEDDING_PROVIDER", "gemini")
os.environ.setdefault("EMBEDDING_DIM", "768")

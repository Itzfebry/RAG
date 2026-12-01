"""Backup / kosongkan knowledge base di Supabase.

Default: backup saja (aman, read-only).
  python -m backend.tools.kb_backup

Dengan --wipe: backup dulu, verifikasi tidak kosong, lalu hapus semua baris
knowledge_embeddings -> knowledge_entries -> knowledge_categories.
  python -m backend.tools.kb_backup --wipe
"""

import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from backend.database.core import supabase_client

TABLES = ("knowledge_categories", "knowledge_entries", "knowledge_embeddings")
PAGE = 1000


def _fetch_all(table: str) -> list[dict]:
    rows: list[dict] = []
    start = 0
    while True:
        res = supabase_client.table(table).select("*").range(start, start + PAGE - 1).execute()
        batch = res.data or []
        rows.extend(batch)
        if len(batch) < PAGE:
            break
        start += PAGE
    return rows


def backup(out_dir: str) -> str:
    snap = {t: _fetch_all(t) for t in TABLES}
    counts = ", ".join(f"{t}={len(snap[t])}" for t in TABLES)
    if not snap["knowledge_entries"]:
        raise SystemExit(f"Tidak ada knowledge_entries untuk dibackup ({counts}). Batalkan.")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f"kb-{time.strftime('%Y%m%d-%H%M%S')}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(snap, f, ensure_ascii=False, indent=1)
    size = os.path.getsize(path)
    print(f"BACKUP OK -> {path} ({size} bytes) | {counts}")
    return path


def wipe() -> None:
    for table in ("knowledge_embeddings", "knowledge_entries", "knowledge_categories"):
        supabase_client.table(table).delete().neq("id", "00000000-0000-0000-0000-000000000000").execute()
        print(f"WIPED {table}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--wipe", action="store_true", help="kosongkan semua tabel knowledge setelah backup")
    ap.add_argument("--out", default=os.path.join("data", "backups"))
    args = ap.parse_args()

    if not supabase_client:
        raise SystemExit("Supabase tidak terkonfigurasi (SUPABASE_URL / SERVICE_ROLE_KEY).")

    backup(args.out)
    if args.wipe:
        wipe()

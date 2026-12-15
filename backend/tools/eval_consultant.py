"""Eval harness ringan untuk memverifikasi kontrak kualitas ITZ AI Consultant.

Jalankan:
  python -m backend.tools.eval_consultant          # cek deterministik (cepat, tanpa LLM)
  python -m backend.tools.eval_consultant --live   # cek live terhadap model aktif
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys

from backend.knowledge.consultant import build_consultant_prompt, client_state_block
from backend.knowledge.discovery_slots import (
    REQUIRED_SLOTS,
    assessment_gate,
    derive_slots,
    detect_client_signals,
    needs_estimate_assumption,
    next_discovery_phase,
)


def run_static_eval() -> list[tuple[str, bool, str]]:
    checks: list[tuple[str, bool, str]] = []

    prompt = build_consultant_prompt({"name": "ITZ AI"})
    words = len(prompt.split())
    checks.append(("Prompt ramping (<1100 kata)", words < 1100, f"{words} kata"))
    checks.append(
        (
            "Single Source of Truth: budget & pic tidak di REQUIRED_SLOTS",
            "budget" not in REQUIRED_SLOTS and "pic" not in REQUIRED_SLOTS,
            str(REQUIRED_SLOTS),
        )
    )

    state = {"business_profile": {"industry": {"value": "Coffee shop", "status": "confirmed"}}}
    tr = "Klien: saya ingin self-order di coffee shop\nKlien: lewat web"
    slots = derive_slots(state, tr)
    phase = next_discovery_phase(state, slots)
    checks.append(("Operational Discovery sebelum solusi", phase == "operational_discovery", f"phase={phase}"))

    block = client_state_block(state, tr, "lewat web")
    checks.append(
        (
            "Tidak menyuruh tanya PIC atau budget di state block",
            "Kisaran anggaran" not in block and "Nama PIC" not in block,
            "ok" if ("Kisaran anggaran" not in block and "Nama PIC" not in block) else "leaked",
        )
    )

    # Cerita lengkap (tanpa budget & tanpa PIC) -> tetap siap brief!
    full_tr = (
        "Klien: Saya punya klinik gigi. Pasien sering no-show dan jadwal bentrok karena daftar via WA di buku. "
        "Maunya sistem booking online di web."
    )
    full_slots = derive_slots({}, full_tr)
    gate = assessment_gate(full_slots)
    checks.append(("Siap Brief tanpa perlu tanya budget/PIC", gate["ready"] is True, f"missing={gate['missing']}"))

    checks.append(
        ("Sinyal tidak memotong klien", "continuing" in detect_client_signals("masalah 1 antrean, sebentar..."), "")
    )
    checks.append(
        (
            "Sinyal off-topic mengalahkan asks_question",
            detect_client_signals("siapa presiden indonesia?") == ["off_topic"],
            "",
        )
    )
    checks.append(
        (
            "Guard estimasi tidak false-positive pada jumlah dokumen",
            needs_estimate_assumption("Untuk puluhan ribu dokumen PDF, pgvector memadai.") is False,
            "",
        )
    )
    return checks


async def run_live_eval() -> list[tuple[str, bool, str]]:
    from dotenv import load_dotenv

    load_dotenv(override=True)
    from backend.api import discovery as D

    async def ask(msg: str, history: list[dict], state: dict | None = None) -> str:
        parts = []
        async for ev in D.agent_orchestrator.stream_chat_response(
            msg, history, prompt_mode="discovery", discovery_state=state
        ):
            if ev.startswith("data: "):
                try:
                    o = json.loads(ev[6:])
                    if isinstance(o, dict) and "content" in o:
                        parts.append(o["content"])
                except Exception:
                    pass
        return "".join(parts).strip()

    checks: list[tuple[str, bool, str]] = []
    # 1) Tidak memotong klien
    r1 = await ask("saya punya restoran, masalah pertama antrean dapur. sebentar masih ada lagi ya...", [])
    checks.append(("Live: tidak memotong klien (0 tanda tanya)", "?" not in r1, r1[:120]))

    # 2) Tolak off-topic
    r2 = await ask(
        "kamu tau siapa presiden indonesia?",
        [{"role": "user", "content": "saya punya usaha laundry"}, {"role": "assistant", "content": "Baik."}],
    )
    ok_off = "jokowi" not in r2.lower() and "prabowo" not in r2.lower()
    checks.append(("Live: tolak off-topic tanpa menyebut presiden", ok_off, r2[:120]))

    return checks


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="Jalankan juga eval live ke LLM aktif")
    args = ap.parse_args()

    results = run_static_eval()
    if args.live:
        results.extend(asyncio.run(run_live_eval()))

    failed = 0
    for name, ok, note in results:
        tag = "PASS" if ok else "FAIL"
        if not ok:
            failed += 1
        print(f"[{tag}] {name}" + (f" ({note})" if note else ""))
    print(f"\nRingkasan: {len(results) - failed}/{len(results)} lulus.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

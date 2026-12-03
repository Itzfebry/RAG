/* Jadwal tulis jawaban: teks diungkap bertahap agar tidak "melompat" saat
   backend mengirim seluruh balasan sekaligus. Minimal ~2 detik, dibatasi agar
   jawaban panjang tidak terasa lambat. */

export const REVEAL_MIN_MS = 2000;
export const REVEAL_MAX_MS = 5000;
export const REVEAL_MS_PER_CHAR = 6;

/** Durasi total animasi untuk `total` karakter (ms). */
export function revealDurationMs(total: number): number {
  return Math.min(REVEAL_MAX_MS, Math.max(REVEAL_MIN_MS, total * REVEAL_MS_PER_CHAR));
}

/** Jumlah karakter yang sudah boleh tampil setelah `elapsedMs` berjalan. */
export function revealCharCount(total: number, elapsedMs: number): number {
  if (total <= 0) return 0;
  const ratio = elapsedMs / revealDurationMs(total);
  return Math.min(total, Math.ceil(ratio * total));
}

/**
 * Parser penanda ikon yang ditulis AI di awal balasan, mis.:
 *
 *   [[ikon: kafe, mobile]]
 *   Selamat datang di ITZ...
 *
 * Logika murni (tanpa React/lucide) supaya bisa diuji dengan `node` langsung.
 * Prompt yang menulis penanda ada di `backend/knowledge/consultant.py`.
 */

export interface TagMarker {
  /** Penanda lengkap (]] tertutup) ada di awal teks. */
  matched: boolean;
  /** Awalan penanda muncul tapi belum tertutup (tengah streaming) -> sembunyikan. */
  pending: boolean;
  /** Tag ternormalisasi, tanpa duplikat, maksimal 3. */
  keys: string[];
  /** Sisa teks setelah penanda dibuang (spasi pembuka ikut hilang). */
  text: string;
}

const COMPLETE = /^\s*\[\[\s*(?:ikon|icon|tags?)\s*:\s*([^\]]*?)\s*\]\]\s*/i;
const PARTIAL = /^\s*\[\[\s*(?:ikon|icon|tags?)\s*:/i;

/** Huruf kecil, spasi/strip -> underscore, agar "Coffee Shop" == "coffee_shop". */
export function normalizeTag(token: string): string {
  return token
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function parseIconMarker(raw: string): TagMarker {
  const src = raw ?? "";
  if (!src) return { matched: false, pending: false, keys: [], text: "" };

  const hit = src.match(COMPLETE);
  if (hit) {
    const keys: string[] = [];
    for (const part of hit[1].split(",")) {
      const key = normalizeTag(part);
      if (key && !keys.includes(key)) keys.push(key);
      if (keys.length >= 3) break;
    }
    return { matched: true, pending: false, keys, text: src.slice(hit[0].length) };
  }
  if (PARTIAL.test(src)) return { matched: false, pending: true, keys: [], text: "" };
  return { matched: false, pending: false, keys: [], text: src };
}

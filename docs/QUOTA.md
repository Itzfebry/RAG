# Model Kuota (Quota)

Dokumen ini merangkum bagaimana kuota prompt dihitung, dari mana nilainya
diambil, dan migrasi mana yang wajib dijalankan. Sumber kebenaran kode:
`backend/database/quota_repo.py` (`QuotaMixin`).

## Urutan prioritas (menang dari atas)

1. **`unlimited` flag** — kolom `app_users.unlimited` (tombol *Unlimited* di
   panel admin). Bila `true`, user tidak dibatasi kuota.
2. **Grant manual admin** — kolom `app_users.manual_daily_limit` /
   `manual_plan_label` / `manual_expires_at`. Diberikan lewat modal kuota di
   tab Users. `manual_expires_at` kosong = tanpa batas waktu. Grant manual
   pernah disimpan sebagai kuota harian.
3. **Kuota gratis** — `app_settings.default_daily_prompts`, dipakai user
   tanpa grant manual. **Kumulatif/TOTAL, tanpa reset harian** (kunci
   `user_daily_quota.quota_day = 'free-total'`). Default 10.

Kolom legacy `max_prompts` / `prompts_used` **tidak lagi** dipakai untuk
gating; nilainya hanya disimpan sebagai riwayat.

## Periode reset

- **Grant manual**: reset harian berbasis **hari WIB**
  (Asia/Jakarta), bukan scheduler. Kunci baris `user_daily_quota.quota_day`
  = tanggal `YYYY-MM-DD`.
- **Kuota gratis (non-subscriber)**: kumulatif seumur akun, kunci tetap
  `free-total`, **tidak pernah reset**.

## Akses fitur dokumen

`doc_access` dihitung per user: `unlimited` / grant manual = boleh;
kuota gratis (default) = tidak boleh. Dipakai gate
`POST /user/documents/extract` dan lampiran di `/chat`.

## Endpoint terkait

| Endpoint | Fungsi |
|---|---|
| `GET /user/me`, `GET /user/verify` | Status kuota untuk UI chat |
| `GET /admin/users` | Daftar user + status kuota (bulk) |
| `POST /admin/users/{id}/quota` | Beri/ubah grant manual (`prompts`, `label?`, `days?`) |
| `DELETE /admin/users/{id}/quota` | Hapus grant manual |
| `PATCH /admin/users/{id}` | Termasuk flag `unlimited` |
| `GET /admin/stats`, `GET /admin/token-usage` | Metrik pemakaian hari ini |

## Migrasi wajib (jalankan di Supabase SQL Editor)

Semua idempotent, aman dijalankan berulang:

1. `migrations/supabase_migration_daily_quota.sql` — tabel `user_daily_quota`
   dan periode harian.
2. `migrations/supabase_migration_quota_atomic.sql` — RPC konsumsi kuota
   atomik (mencegah bypass paralel).
3. `migrations/supabase_migration_unlimited.sql` — kolom `app_users.unlimited`.
4. `migrations/supabase_migration_manual_quota.sql` — kolom grant manual
   (`manual_daily_limit`, `manual_plan_label`, `manual_expires_at`).
5. `migrations/supabase_migration_free_quota_total.sql` — RPC
   `consume_total_prompt` / `refund_total_prompt` untuk kuota gratis kumulatif.
6. `migrations/supabase_migration_drop_pricing.sql` — hapus tabel `orders` &
   `pricing_config`, pindah `default_daily_prompts` ke `app_settings`.

Tanpa migrasi 3 & 4, update user yang menyentuh `unlimited` / kuota manual
akan gagal di Supabase dan endpoint mengembalikan error yang menyebut nama
file migrasinya.

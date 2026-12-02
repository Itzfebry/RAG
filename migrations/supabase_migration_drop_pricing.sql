-- ═════════════════════════════════════════════════════════════════════════
-- Migration: hapus fitur harga/paket/order (pricing) sampai ke database.
--
-- Fitur pembelian paket sudah dibuang dari UI, URL, backend, dan skema.
-- Kuota gratis TOTAL kini disimpan di `app_settings.default_daily_prompts`.
--
-- Idempoten: aman dijalankan ulang. Jalankan sekali di Supabase SQL Editor.
-- ══════════════════════════════════════════════════════════════════════════

-- Kuota gratis TOTAL (non-subscriber) pindah ke app_settings.
alter table public.app_settings
  add column if not exists default_daily_prompts int not null default 10;

-- Salin nilai lama dari pricing_config bila masih ada (best-effort).
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'pricing_config') then
    execute $mig$
      update public.app_settings s
         set default_daily_prompts = p.default_daily_prompts
        from public.pricing_config p
       where s.id = 1 and p.id = 1 and p.default_daily_prompts is not null
    $mig$;
  end if;
end $$;

-- Buang tabel pricing & order.
drop table if exists public.orders;
drop table if exists public.pricing_config;

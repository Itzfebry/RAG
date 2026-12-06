-- State sesi discovery per sesi (bertahan lintas refresh / ganti perangkat).
-- Melengkapi alur discovery yang sebelumnya menyimpan state hanya di
-- sessionStorage client. Jalankan sekali di Supabase SQL Editor.
-- Idempoten: aman dijalankan ulang.

create table if not exists public.discovery_sessions (
  session_key text primary key,
  state       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

create index if not exists discovery_sessions_updated_idx
  on public.discovery_sessions (updated_at desc);

alter table public.discovery_sessions enable row level security;

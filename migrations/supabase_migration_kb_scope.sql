-- ============================================================================
-- KB scope: pisahkan KB template bawaan sistem dari KB file bisnis klien.
-- Jalankan di Supabase SQL Editor. Idempoten - aman dijalankan ulang.
--
-- default 'builtin' = seluruh entry lama otomatis dianggap template sistem.
-- Isi entry bisnis klien dengan scope lain (mis. 'business' atau 'client_<id>').
-- Retrieval tanpa scope_filter tetap membaca semua scope (perilaku lama).
--
-- Catatan: signature RPC memakai vector(1024) mengikuti
-- supabase_migration_1024.sql. Sesuaikan dimensi bila kolom embedding beda.
-- ============================================================================

alter table public.knowledge_entries
  add column if not exists scope text not null default 'builtin';

create index if not exists knowledge_entries_scope_idx
  on public.knowledge_entries (scope);

-- Hapus overload lama (3 argumen) supaya PostgREST tidak bingung memilih.
drop function if exists match_knowledge_entries(vector, double precision, integer);
drop function if exists match_knowledge_entries(vector, real, integer);

create or replace function public.match_knowledge_entries (
  query_embedding vector(1024),
  match_threshold float default 0.2,
  match_count     int   default 5,
  scope_filter    text  default null   -- null = semua; "builtin,business" = beberapa
)
returns table (
  id            uuid,
  entry_id      uuid,
  content_chunk text,
  similarity    float
)
language plpgsql
as $$
begin
  return query
  select
    ke.id,
    ke.entry_id,
    ke.content_chunk,
    1 - (ke.embedding <=> query_embedding) as similarity
  from public.knowledge_embeddings ke
  join public.knowledge_entries k on k.id = ke.entry_id
  where k.is_active = true
    and (scope_filter is null or k.scope = any (string_to_array(scope_filter, ',')))
    and 1 - (ke.embedding <=> query_embedding) > match_threshold
  order by ke.embedding <=> query_embedding
  limit match_count;
end;
$$;
"""Retrieval deterministik: chunking, keyword fallback, dan urutan index_entry.

Tidak menyentuh API model - embedding/fetch di-monkeypatch. Jalankan:
python -m pytest backend/tests/test_retrieval.py
"""

import backend.knowledge.knowledge_service as ks


def test_chunk_text_hard_splits_paragraphless_text():
    chunks = ks.chunk_text("a" * 2000)
    assert chunks
    assert all(len(c) <= 550 for c in chunks)


def test_keyword_search_strips_punctuation_and_returns_chunks(monkeypatch):
    long_text = "Info paket langganan tersedia di halaman pricing. " + ("penjelasan tambahan. " * 80)
    entries = [{"id": "e1", "content": long_text, "is_active": True}]
    monkeypatch.setattr(ks.DatabaseService, "get_knowledge_entries", staticmethod(lambda *_a, **_k: entries))

    out = ks._keyword_search("apa itu paket?", 4)

    assert out, "term 'paket' harus cocok walau query bertanda tanya"
    assert all(len(c) <= 550 for c in out), "fallback harus mengembalikan chunk, bukan entry utuh"


def test_keyword_search_ranks_by_hits_not_table_order(monkeypatch):
    entries = [
        {"id": "a", "content": "harga servis laptop murah", "is_active": True},
        {
            "id": "b",
            "content": "harga servis laptop berikut syarat servis laptop dan garansi servis laptop",
            "is_active": True,
        },
    ]
    monkeypatch.setattr(ks.DatabaseService, "get_knowledge_entries", staticmethod(lambda *_a, **_k: entries))

    out = ks._keyword_search("servis laptop", 2)

    assert out[0].startswith("harga servis laptop berikut"), "entry dengan hit terbanyak harus ranking 1"


def test_keyword_search_respects_scope(monkeypatch):
    """KB bisnis klien tidak boleh bocor ke retriever yang minta scope builtin."""
    entries = [
        {"id": "biz", "content": "kebijakan retur barang", "is_active": True, "scope": "business"},
        {"id": "sys", "content": "kebijakan retur layanan", "is_active": True, "scope": "builtin"},
    ]
    monkeypatch.setattr(ks.DatabaseService, "get_knowledge_entries", staticmethod(lambda *_a, **_k: entries))

    assert [eid for _, _, eid in ks._keyword_search_scored("kebijakan retur", 5, scope="business")] == ["biz"]
    assert [eid for _, _, eid in ks._keyword_search_scored("kebijakan retur", 5, scope="builtin")] == ["sys"]


def test_scope_ok_accepts_comma_list_and_none():
    entry = {"scope": "business"}
    assert ks._scope_ok(entry, "builtin,business")
    assert not ks._scope_ok(entry, "builtin")
    assert ks._scope_ok({"id": "x"}, None)


class _Table:
    def __init__(self):
        self.ops = []

    def select(self, *_a):
        self.ops.append("select")
        return self

    def eq(self, *_a):
        return self

    def insert(self, rows):
        self.ops.append("insert")
        self.rows = rows
        return self

    def delete(self):
        self.ops.append("delete")
        return self

    def in_(self, _key, ids):
        self.ops.append("delete_ids")
        self.deleted = ids
        return self

    def execute(self):
        if self.ops and self.ops[-1] == "select":
            return type("R", (), {"data": [{"id": "old-1"}]})()
        return type("R", (), {"data": None})()


def test_retrieval_query_includes_previous_user_turn_for_followup():
    from backend.knowledge.context_builder import _retrieval_query

    hist = [
        {"role": "user", "content": "Berapa lama masa aktif paket 100 prompt?"},
        {"role": "assistant", "content": "Paket aktif 30 hari."},
    ]
    q = _retrieval_query("itu berlaku sampai kapan?", hist)

    assert "masa aktif" in q
    assert "sampai kapan" in q


def test_index_entry_inserts_new_chunks_before_deleting_old(monkeypatch):
    table = _Table()

    class _Client:
        def table(self, _name):
            return table

    monkeypatch.setattr(ks, "supabase_client", _Client())
    monkeypatch.setattr(ks.DatabaseService, "bump_knowledge_version", staticmethod(lambda: 1))
    monkeypatch.setattr(
        ks.KnowledgeService,
        "get_embedding",
        staticmethod(lambda *_a, **_k: [0.1] * ks.EMBEDDING_DIM),
    )

    n = ks.KnowledgeService.index_entry("e1", "konten singkat untuk indexing")

    assert n >= 1
    assert table.ops == ["select", "insert", "delete", "delete_ids"]
    assert table.deleted == ["old-1"]


def test_keyword_search_matches_entry_title(monkeypatch):
    """Judul entry biasanya kalimat pertanyaan klien - harus ikut dicocokkan."""
    entries = [
        {
            "id": "e1",
            "title": "Berapa lama pengerjaan sebuah proyek",
            "content": "Durasi ditentukan oleh lingkup yang disepakati.",
            "is_active": True,
        }
    ]
    monkeypatch.setattr(ks.DatabaseService, "get_knowledge_entries", staticmethod(lambda *_a, **_k: entries))

    out = ks._keyword_search("pengerjaan proyek", 4)

    assert out, "term yang hanya ada di judul harus tetap match"
    assert "pengerjaan sebuah proyek" in out[0]


def test_vector_cutoff_drops_chunks_far_below_top(monkeypatch):
    rows = [
        {"content_chunk": "dekat top", "similarity": 0.80, "entry_id": "e1"},
        {"content_chunk": "masih dekat", "similarity": 0.78, "entry_id": "e2"},
        {"content_chunk": "jauh di bawah", "similarity": 0.60, "entry_id": "e3"},
    ]
    monkeypatch.setattr(ks.KnowledgeService, "_vector_candidates", staticmethod(lambda *_a, **_k: rows))
    monkeypatch.setattr(ks, "_entry_title_map", lambda: {})
    monkeypatch.setattr(ks, "RAG_REL_CUTOFF", 0.06)

    res = ks.KnowledgeService.semantic_search_detailed("q", match_count=3, threshold=0.5)

    assert [c["content"] for c in res["chunks"]] == ["dekat top", "masih dekat"]


def test_hf_token_embeddings_are_mean_pooled_and_normalized():
    """bge-m3 lewat HF balik [token][dim]; cosine butuh satu vektor unit."""
    vec = ks._unit_vector([[3.0, 0.0], [0.0, 4.0]])

    assert vec == [0.6, 0.8]
    assert ks._unit_vector([3.0, 4.0]) == [0.6, 0.8]
    assert ks.validate_embedding_config() is None


def test_hybrid_fuses_vector_and_keyword(monkeypatch):
    rows = [
        {"content_chunk": "vector top", "similarity": 0.80, "entry_id": "e1"},
        {"content_chunk": "kedua", "similarity": 0.79, "entry_id": "e2"},
    ]
    monkeypatch.setattr(ks, "RAG_REL_CUTOFF", 0.0)
    monkeypatch.setattr(ks.KnowledgeService, "_vector_candidates", staticmethod(lambda *_a, **_k: rows))
    monkeypatch.setattr(ks, "_current_match_threshold", lambda: 0.5)
    monkeypatch.setattr(
        ks,
        "_keyword_search_scored",
        lambda *_a, **_k: [(4, "literal only", "e3"), (2, "kedua", "e2")],
    )
    monkeypatch.setattr(ks, "_entry_title_map", lambda: {})

    out = ks.KnowledgeService.semantic_search_detailed("q", match_count=3)

    contents = [c["content"] for c in out["chunks"]]
    assert out["method"] == "hybrid"
    assert len(contents) == len(set(contents)) == 3, "chunk yang muncul di dua daftar tidak diduplikasi"
    assert contents[0] == "kedua", "chunk di kedua daftar harus naik"
    assert "literal only" in contents, "cocok literal yang tak ada di vector tetap ikut"


def test_index_entry_prefixes_title_into_chunk(monkeypatch):
    table = _Table()
    seen = {}

    class _Client:
        def table(self, _name):
            return table

    def _capture(rows):
        seen["chunks"] = [r["content_chunk"] for r in rows]
        return table

    table.insert = _capture
    monkeypatch.setattr(ks, "supabase_client", _Client())
    monkeypatch.setattr(ks.DatabaseService, "bump_knowledge_version", staticmethod(lambda: 1))
    monkeypatch.setattr(ks.KnowledgeService, "get_embedding", staticmethod(lambda *_a, **_k: [0.1] * ks.EMBEDDING_DIM))

    ks.KnowledgeService.index_entry("e1", "isi entry", "Judul Topik")

    assert seen["chunks"] == ["Judul Topik\nisi entry"]

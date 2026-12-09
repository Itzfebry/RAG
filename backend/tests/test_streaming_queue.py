"""Unit test untuk _aiter_queue: pastikan streaming bersifat konkuren (non-buffering)."""

import asyncio
import threading

import pytest

from backend.agent.agent import _aiter_queue


def test_aiter_queue_yields_first_chunk_before_stream_finishes():
    """Chunk pertama harus diterima consumer sebelum producer selesai menghasilkan chunk kedua."""
    release_second = threading.Event()
    closed = threading.Event()

    class _Stream:
        def __iter__(self):
            yield "chunk-1"
            # Jika _aiter_queue menunggu producer selesai lebih dulu,
            # test ini akan deadlock / timeout karena release_second baru
            # di-set oleh consumer setelah menerima "chunk-1".
            assert release_second.wait(timeout=2.0), "consumer tidak pernah menerima chunk-1 secara streaming"
            yield "chunk-2"

        def close(self):
            closed.set()

    async def _run():
        got: list[str] = []
        async for item in _aiter_queue(_Stream()):
            got.append(item)
            if item == "chunk-1":
                release_second.set()
        return got

    assert asyncio.run(_run()) == ["chunk-1", "chunk-2"]
    assert closed.is_set()


def test_aiter_queue_propagates_exception():
    """Exception dari iterable harus diteruskan ke consumer (untuk fallback model)."""

    def _boom():
        yield "ok"
        raise RuntimeError("upstream error")

    async def _run():
        got = []
        with pytest.raises(RuntimeError, match="upstream error"):
            async for item in _aiter_queue(_boom()):
                got.append(item)
        return got

    assert asyncio.run(_run()) == ["ok"]


def test_aiter_queue_closes_iterable_on_early_break():
    """Menghentikan iterasi lebih awal harus menutup iterable sumber."""
    closed = threading.Event()

    class _Stream:
        def __iter__(self):
            yield "a"
            yield "b"
            yield "c"

        def close(self):
            closed.set()

    async def _run():
        async for item in _aiter_queue(_Stream()):
            assert item == "a"
            break

    asyncio.run(_run())
    assert closed.is_set()

"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, FileText, Loader2, X } from "lucide-react";
import Markdown from "@/components/chat/markdown";
import { apiErrorMessage, fetchApi } from "@/lib/fetch-api";

interface MyBriefItem {
  id: string;
  project_title: string;
  status: string;
  status_label: string;
  summary: string;
  created_at?: string;
  updated_at?: string;
  markdown: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  new: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  contacted: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  quoted: "border-violet-400/30 bg-violet-400/10 text-violet-200",
  won: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  lost: "border-white/15 bg-white/5 text-white/55",
};

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "brief-proyek"
  );
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export default function MyBriefsModal({ open, onClose }: Props) {
  const [items, setItems] = useState<MyBriefItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MyBriefItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    void fetchApi<{ briefs: MyBriefItem[] }>("/api/python/discovery/my-briefs")
      .then((res) => {
        setItems(res.briefs ?? []);
      })
      .catch((e) => {
        setError(apiErrorMessage(e, "Gagal memuat riwayat brief."));
      })
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const plainText = (md: string) =>
    md
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/^>\s?/gm, "")
      .trim();

  const download = (item: MyBriefItem) => {
    const blob = new Blob([plainText(item.markdown)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(item.project_title)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const copy = async (item: MyBriefItem) => {
    try {
      await navigator.clipboard.writeText(plainText(item.markdown));
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1800);
    } catch {
      setError("Gagal menyalin teks. Gunakan tombol Unduh Dokumen.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md sm:p-8">
      <div className="relative my-auto w-full max-w-3xl overflow-hidden rounded-[28px] border border-white/[0.1] bg-[#0a0d16]/95 p-5 shadow-[0_36px_90px_-30px_rgba(0,0,0,0.95)] sm:p-7">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/55 to-transparent"
        />
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10.5px] uppercase tracking-[0.2em] text-[#7dd3fc]">
              Portal Klien ITZ AI
            </p>
            <h2 className="mt-1.5 font-heading text-[clamp(1.25rem,2.2vw,1.6rem)] font-medium tracking-[-0.03em] text-white">
              Riwayat & Status Brief Saya
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-white/60 transition-colors hover:border-white/25 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-white/55">
              <Loader2 className="size-4 animate-spin text-[#7dd3fc]" />
              <span>Memuat riwayat brief Anda...</span>
            </div>
          ) : error ? (
            <p className="rounded-xl border border-red-500/20 bg-red-950/25 px-4 py-3 text-[13px] text-red-200">
              {error}
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-10 text-center">
              <FileText className="mx-auto size-7 text-white/30" />
              <p className="mt-3 text-[14px] text-white/80">Belum ada brief yang tersimpan.</p>
              <p className="mt-1 text-[12.5px] text-white/45">
                Setelah berdiskusi dengan ITZ AI, tekan tombol Brief untuk menyimpan & memantau
                status tindak lanjut dari tim kami di sini.
              </p>
            </div>
          ) : selected ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-[12.5px] text-[#7dd3fc] hover:underline"
                >
                  ← Kembali ke daftar brief
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(selected)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.12] px-3 text-[12px] text-white/80 hover:border-white/30 hover:text-white"
                  >
                    {copiedId === selected.id ? (
                      <Check className="size-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {copiedId === selected.id ? "Tersalin" : "Salin"}
                  </button>
                  <button
                    type="button"
                    onClick={() => download(selected)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#7dd3fc] px-3.5 text-[12px] font-semibold text-[#05060a]"
                  >
                    <Download className="size-3.5" />
                    Unduh Dokumen
                  </button>
                </div>
              </div>
              <div className="prose-itz max-h-[54vh] overflow-y-auto rounded-xl border border-white/[0.08] bg-[#07090f] p-5 text-[13.5px] leading-[1.7] text-white/85">
                <Markdown>{selected.markdown}</Markdown>
              </div>
            </div>
          ) : (
            <div className="max-h-[58vh] space-y-2.5 overflow-y-auto pr-1">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 transition-colors hover:border-white/[0.18]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-[14.5px] font-medium text-white">
                        {item.project_title}
                      </h3>
                      <p className="mt-0.5 text-[11.5px] text-white/45">
                        Dibuat {formatDate(item.created_at)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[item.status] ?? STATUS_STYLE.new}`}
                    >
                      {item.status_label}
                    </span>
                  </div>
                  {item.summary && (
                    <p className="mt-2 line-clamp-2 text-[12.5px] leading-[1.55] text-white/65">
                      {item.summary}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 text-[12px] text-white/85 hover:border-white/30 hover:text-white"
                    >
                      <FileText className="size-3.5" />
                      Lihat isi
                    </button>
                    <button
                      type="button"
                      onClick={() => download(item)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.12] px-3 text-[12px] text-white/75 hover:border-white/30 hover:text-white"
                    >
                      <Download className="size-3.5" />
                      Unduh Dokumen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X, Loader2, Download, Copy, Check, FileText, LogIn } from "lucide-react";
import { fetchApi, apiErrorMessage } from "@/lib/fetch-api";
import type { BriefResult } from "@/lib/api-types";

interface Props {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  history: { role: "user" | "assistant"; content: string }[];
  /** Login terbukti saat ini. Unduh/salin brief hanya untuk pengguna login. */
  authenticated: boolean;
  /** Slot yang masih kosong menurut panel; ditulis eksplisit di brief. */
  unknownSlots?: string[];
  /** Slot yang perlu dikonfirmasi (mis. klien menjawab "belum tahu"). */
  needsConfirmationSlots?: string[];
  /** Prefill dari akun user yang sudah login agar tidak mengetik ulang. */
  defaultName?: string;
  defaultEmail?: string;
}

type Channel = "whatsapp" | "email" | "other";

const BRIEF_KEY = "itz_discovery_brief";

const CHANNEL_LABEL: Record<Channel, string> = {
  whatsapp: "WhatsApp",
  email: "Email",
  other: "Lainnya",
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

/**
 * Penutup alur discovery: kontak diminta di sini (bukan di awal), lalu backend
 * merangkum transkrip menjadi brief terstruktur yang bisa diunduh.
 */
export default function BriefPanel({
  open,
  onClose,
  sessionId,
  history,
  authenticated,
  unknownSlots = [],
  needsConfirmationSlots = [],
  defaultName = "",
  defaultEmail = "",
}: Props) {
  const [name, setName] = useState(defaultName);
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BriefResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (defaultName && !name) setName(defaultName);
    if (channel === "email" && defaultEmail && !contact) setContact(defaultEmail);
  }, [open, defaultName, defaultEmail, channel, name, contact]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Login berpindah tab/halaman (router.push) memuat ulang komponen; brief yang
  // sudah dibuat dibaca lagi dari sessionStorage agar tidak hilang.
  useEffect(() => {
    if (!open) return;
    try {
      const raw = sessionStorage.getItem(`${BRIEF_KEY}:${sessionId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as BriefResult;
        setResult((prev) => prev ?? parsed);
      }
    } catch {
      /* storage tidak wajib */
    }
  }, [open, sessionId]);

  if (!open) return null;

  const submit = async () => {
    if (loading) return;
    setError(null);
    if (name.trim().length < 2) return setError("Nama minimal 2 karakter.");
    if (contact.trim().length < 3) return setError("Isi kontak yang bisa kami hubungi.");
    if (history.length === 0) return setError("Belum ada percakapan untuk dirangkum.");

    setLoading(true);
    try {
      const data = await fetchApi<BriefResult>("/api/python/discovery/brief", {
        json: {
          session_id: sessionId,
          name: name.trim(),
          contact_channel: channel,
          contact_value: contact.trim(),
          history: history.slice(-40),
          unknown_slots: unknownSlots,
          needs_confirmation_slots: needsConfirmationSlots,
        },
      });
      setResult(data);
      try {
        sessionStorage.setItem(`${BRIEF_KEY}:${sessionId}`, JSON.stringify(data));
      } catch {
        /* storage penuh: brief tetap tampil di sesi ini */
      }
    } catch (e) {
      setError(apiErrorMessage(e, "Gagal membuat brief. Coba lagi."));
    } finally {
      setLoading(false);
    }
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([result.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(result.brief.project_title)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Browser menolak akses clipboard. Unduh file sebagai gantinya.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md sm:p-8">
      <div className="relative my-auto w-full max-w-3xl overflow-hidden rounded-[28px] border border-white/[0.1] bg-[#0a0d16]/95 p-5 shadow-[0_36px_90px_-30px_rgba(0,0,0,0.95),0_0_60px_-24px_rgba(125,211,252,0.16)] sm:p-7">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/55 to-transparent"
        />
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10.5px] uppercase tracking-[0.2em] text-[#7dd3fc]">
              ITZ AI — Dokumen Brief
            </p>
            <h2 className="mt-2 font-heading text-[clamp(1.35rem,2.4vw,1.75rem)] font-medium tracking-[-0.03em] text-white">
              {result ? "Brief proyek Anda siap" : "Simpan brief proyek"}
            </h2>
            <p className="mt-1.5 max-w-[58ch] text-[13.5px] leading-[1.6] text-[var(--chat-secondary)]">
              {result
                ? "Ringkasan ini dibuat dari percakapan kita. Unduh atau salin untuk dibagikan ke tim Anda."
                : "Kami merangkum percakapan ini menjadi brief terstruktur: masalah, solusi, integrasi, estimasi kasar, dan langkah berikutnya."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-full p-1.5 text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)]"
          >
            <X className="size-4" />
          </button>
        </div>

        {!result ? (
          <div className="mt-5 space-y-3.5">
            <label className="block">
              <span className="text-[12px] text-[var(--chat-muted)]">Nama / perusahaan</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama Anda atau nama usaha"
                className="mt-1.5 w-full rounded-xl border border-[var(--chat-line)] bg-[var(--chat-bg)] px-3.5 py-2.5 text-[14px] text-[var(--chat-text)] placeholder:text-[var(--chat-muted)] focus:border-[var(--chat-accent)]/60 focus:outline-none"
              />
            </label>

            <div>
              <span className="text-[12px] text-[var(--chat-muted)]">Dihubungi lewat</span>
              <div className="mt-1.5 flex gap-2">
                {(Object.keys(CHANNEL_LABEL) as Channel[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChannel(key)}
                    className={`rounded-full border px-3 py-1.5 text-[12.5px] transition-colors ${channel === key
                      ? "border-[var(--chat-accent)]/50 bg-[var(--chat-accent)]/12 text-[var(--chat-accent-ink)]"
                      : "border-[var(--chat-line)] text-[var(--chat-muted)] hover:text-[var(--chat-text)]"
                      }`}
                  >
                    {CHANNEL_LABEL[key]}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-[12px] text-[var(--chat-muted)]">
                {channel === "email"
                  ? "Alamat email"
                  : channel === "whatsapp"
                    ? "Nomor WhatsApp"
                    : "Kontak"}
              </span>
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={channel === "email" ? "nama@perusahaan.com" : "+62 812 3456 7890"}
                className="mt-1.5 w-full rounded-xl border border-[var(--chat-line)] bg-[var(--chat-bg)] px-3.5 py-2.5 text-[14px] text-[var(--chat-text)] placeholder:text-[var(--chat-muted)] focus:border-[var(--chat-accent)]/60 focus:outline-none"
              />
            </label>

            <p className="text-[12px] leading-[1.6] text-[var(--chat-muted)]">
              Kontak hanya dipakai tim ITZ untuk menindaklanjuti brief ini. Tidak ada email massal.
            </p>

            {error && (
              <p className="rounded-lg border border-[var(--chat-danger-line)] bg-[var(--chat-danger-bg)] px-3 py-2 text-[13px] text-[var(--chat-danger)]">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={() => void submit()}
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#7dd3fc] px-5 text-[14px] font-semibold text-[#05060a] shadow-[0_10px_28px_-10px_rgba(125,211,252,0.65)] transition-transform hover:scale-[1.01] disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileText className="size-4" />
              )}
              {loading ? "Menyusun brief…" : "Buat brief proyek"}
            </button>
          </div>
        ) : (
          <div className="mt-5">
            {authenticated ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={download}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--chat-text)] px-4 text-[13px] font-medium text-[var(--chat-bg)] transition-opacity hover:opacity-90"
                >
                  <Download className="size-4" />
                  Unduh .md
                </button>
                <button
                  type="button"
                  onClick={() => void copy()}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--chat-line)] px-4 text-[13px] text-[var(--chat-secondary)] transition-colors hover:text-[var(--chat-text)]"
                >
                  {copied ? (
                    <Check className="size-4 text-[var(--chat-ok)]" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                  {copied ? "Tersalin" : "Salin teks"}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="ml-auto inline-flex h-10 items-center rounded-full px-3 text-[13px] text-[var(--chat-muted)] transition-colors hover:text-[var(--chat-text)]"
                >
                  Kembali ke percakapan
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-300/20 bg-sky-400/[0.06] px-4 py-3.5">
                <p className="text-[13px] leading-[1.55] text-white/85">
                  Brief sudah siap. Masuk ke akun ITZ untuk mengunduh atau menyalin dokumen ini —
                  percakapan Anda tetap tersimpan.
                </p>
                <div className="flex items-center gap-2">
                  <Link
                    href="/login?from=brief"
                    onClick={() => {
                      // Setelah login, halaman chat membuka kembali panel ini
                      // supaya brief yang sudah jadi langsung bisa diunduh.
                      try {
                        sessionStorage.setItem("itz_resume_brief", "1");
                      } catch {
                        /* storage tidak wajib */
                      }
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#7dd3fc] px-4 text-[13px] font-semibold text-[#05060a] transition-transform hover:scale-[1.02]"
                  >
                    <LogIn className="size-3.5" />
                    Masuk untuk unduh
                  </Link>
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex h-9 items-center rounded-full px-3 text-[13px] text-[var(--chat-muted)] transition-colors hover:text-[var(--chat-text)]"
                  >
                    Kembali
                  </button>
                </div>
              </div>
            )}

            {authenticated && (
              <div className="mt-4 max-h-[52vh] overflow-y-auto rounded-xl border border-[var(--chat-line)] bg-[var(--chat-bg)] p-4">
                <pre className="whitespace-pre-wrap font-sans text-[13px] leading-[1.7] text-[var(--chat-secondary)]">
                  {result.markdown}
                </pre>
              </div>
            )}

            {error && (
              <p className="mt-3 rounded-lg border border-[var(--chat-danger-line)] bg-[var(--chat-danger-bg)] px-3 py-2 text-[13px] text-[var(--chat-danger)]">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { FileText, FolderClock, LogIn, MessageSquarePlus, Paperclip, Sparkles, X } from "lucide-react";

interface Props {
  open: boolean;
  onDismiss: () => void;
}

const BENEFITS = [
  {
    icon: FolderClock,
    title: "Riwayat & pantau status Brief Proyek",
    desc: "Semua brief proyek tersimpan di akun Anda sehingga status tindak lanjut tim ITZ bisa dipantau lintas perangkat.",
  },
  {
    icon: Paperclip,
    title: "Lampirkan dokumen bisnis Anda",
    desc: "Unggah SOP, katalog produk, PDF, atau CSV agar analisis ITZ AI langsung merujuk data nyata Anda.",
  },
  {
    icon: MessageSquarePlus,
    title: "Sesi konsultasi 2,5x lebih panjang",
    desc: "Bahas masalah operasional lebih dalam hingga 25 pesan per sesi (tamu: 10 pesan).",
  },
] as const;

export default function OnboardingModal({ open, onDismiss }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="itz-onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md"
    >
      <div className="relative my-auto w-full max-w-[500px] overflow-hidden rounded-[28px] border border-white/[0.12] bg-[#0a0d16]/95 p-6 shadow-[0_36px_90px_-30px_rgba(0,0,0,0.95),0_0_60px_-24px_rgba(125,211,252,0.2)] sm:p-7">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/60 to-transparent"
        />

        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/25 bg-sky-400/10 px-3 py-1 text-[11px] font-medium text-[#bae6fd]">
            <Sparkles className="size-3.5 text-[#7dd3fc]" />
            Panduan Singkat ITZ AI
          </span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Tutup panduan"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-white/55 transition-colors hover:border-white/25 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        <h2
          id="itz-onboarding-title"
          className="mt-4 font-heading text-[22px] font-medium leading-[1.2] tracking-[-0.03em] text-white"
        >
          Konsultasi gratis langsung jalan, login untuk fitur lengkap
        </h2>
        <p className="mt-2 text-[13px] leading-[1.6] text-white/60">
          Anda bisa langsung menceritakan kebutuhan bisnis tanpa akun. Masuk ke akun ITZ kapan saja
          untuk membuka keuntungan berikut:
        </p>

        <ul className="mt-5 space-y-3">
          {BENEFITS.map(({ icon: Icon, title, desc }) => (
            <li
              key={title}
              className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5"
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-[#7dd3fc]">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-white">{title}</p>
                <p className="mt-0.5 text-[12px] leading-[1.5] text-white/55">{desc}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
          <Link
            href="/login"
            onClick={onDismiss}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.03] px-4 text-[13px] font-medium text-white/85 transition-colors hover:border-white/30 hover:bg-white/[0.07] hover:text-white"
          >
            <LogIn className="size-3.5" />
            Masuk sekarang
          </Link>
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#7dd3fc] px-5 text-[13px] font-semibold text-[#05060a] shadow-[0_8px_24px_-8px_rgba(125,211,252,0.7)] transition-transform hover:scale-[1.02]"
          >
            <FileText className="size-3.5" />
            OK, lanjutkan
          </button>
        </div>
      </div>
    </div>
  );
}

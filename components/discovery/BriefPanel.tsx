"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  Sparkles,
  X,
} from "lucide-react";
import { apiErrorMessage, fetchApi } from "@/lib/fetch-api";
import type { BriefResult, DiscoveryBrief } from "@/lib/api-types";

interface Props {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  history: { role: "user" | "assistant"; content: string }[];
  /** Status login (tidak lagi memblokir unduh brief; dipakai untuk info saja). */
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

const PROGRESS_STAGES: { upTo: number; label: string }[] = [
  { upTo: 25, label: "Membaca & memetakan transkrip konsultasi..." },
  { upTo: 55, label: "Menganalisis akar masalah & alur operasional..." },
  { upTo: 82, label: "Menyusun rekomendasi solusi sesuai kebutuhan inti..." },
  { upTo: 100, label: "Memoles dokumen brief proyek profesional..." },
];

function stageLabel(pct: number): string {
  return PROGRESS_STAGES.find((s) => pct <= s.upTo)?.label ?? PROGRESS_STAGES[3].label;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "brief-proyek"
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Format teks bersih (tanpa simbol markdown mentah) untuk salin & unduh .txt. */
function briefToPolishedText(
  brief: DiscoveryBrief,
  clientName: string,
  channel: Channel,
  contact: string,
): string {
  const sections: string[] = [];
  const list = (items?: string[]) =>
    items && items.length > 0 ? items.map((x) => `  • ${x}`).join("\n") : "";

  sections.push(
    `DOKUMEN BRIEF PROYEK — ITZ AI\n${"=".repeat(48)}\nJudul Proyek : ${brief.project_title}\nDisiapkan utk: ${clientName || "Klien"}${contact ? ` (${CHANNEL_LABEL[channel]}: ${contact})` : ""}`,
  );

  if (brief.profile?.length) {
    sections.push(`1. PROFIL USAHA\n${list(brief.profile)}`);
  }

  const problemBlock = [brief.problem, list(brief.challenges)].filter(Boolean).join("\n");
  if (problemBlock) {
    sections.push(`2. ANALISIS MASALAH & TANTANGAN\n${problemBlock}`);
  }

  if (brief.goals?.length) {
    sections.push(`3. TUJUAN & TARGET BISNIS\n${list(brief.goals)}`);
  }

  const systems = [...(brief.current_stack || []), ...(brief.data_available || [])];
  if (systems.length) {
    sections.push(`4. ALUR & SISTEM SAAT INI\n${list(systems)}`);
  }

  const solutionParts: string[] = [];
  if (brief.recommended_solution) solutionParts.push(brief.recommended_solution);
  if (brief.suggested_scope?.length) {
    solutionParts.push(`Ruang Lingkup Inti:\n${list(brief.suggested_scope)}`);
  }
  if (brief.integrations?.length) {
    solutionParts.push(
      "Integrasi yang Dibutuhkan:\n" +
        brief.integrations.map((i) => `  • ${i.name}${i.why ? ` — ${i.why}` : ""}`).join("\n"),
    );
  }
  if (solutionParts.length) {
    sections.push(`5. REKOMENDASI SOLUSI & RUANG LINGKUP\n${solutionParts.join("\n\n")}`);
  }

  if (brief.risks?.length) {
    sections.push(`6. RISIKO & HAL YANG PERLU DIJAGA\n${list(brief.risks)}`);
  }

  const assumptions = [...(brief.assumptions || [])];
  if (brief.estimate?.note) assumptions.push(brief.estimate.note);
  if (assumptions.length) {
    sections.push(`7. ASUMSI KERJA\n${list(assumptions)}`);
  }

  if (brief.needs_confirmation?.length) {
    sections.push(`8. PERLU DIKONFIRMASI TIM\n${list(brief.needs_confirmation)}`);
  }

  if (brief.unknowns?.length) {
    sections.push(`9. BELUM DIKETAHUI\n${list(brief.unknowns)}`);
  }

  if (brief.next_steps?.length) {
    sections.push(
      "10. LANGKAH TINDAK LANJUT\n" + brief.next_steps.map((s, i) => `  ${i + 1}. ${s}`).join("\n"),
    );
  }

  sections.push(
    "Catatan: Dokumen ini disusun semata-mata berdasarkan kebutuhan yang Anda sampaikan pada sesi konsultasi, tanpa penambahan fitur di luar ruang lingkup.",
  );

  return sections.join("\n\n");
}

function SectionBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 sm:p-5">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7dd3fc]">
        {title}
      </h3>
      <div className="mt-2.5 text-[13.5px] leading-[1.7] text-white/85">{children}</div>
    </section>
  );
}

/**
 * Panel pembuatan & pratinjau Brief Proyek profesional:
 * - Loading bar bertahap saat AI menyusun brief
 * - Tampilan dokumen dipoles rapi (bukan raw markdown)
 * - Bisa langsung disalin, dicetak/PDF, atau diunduh tanpa perlu login
 */
export default function BriefPanel({
  open,
  onClose,
  sessionId,
  history,
  unknownSlots = [],
  needsConfirmationSlots = [],
  defaultName = "",
  defaultEmail = "",
}: Props) {
  const [name, setName] = useState(defaultName);
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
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

  // Animasi loading bar bertahap yang melambat halus menuju 93% sampai server selesai.
  useEffect(() => {
    if (!loading) return;
    setProgress(10);
    const id = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 93) return 93;
        const step = prev < 40 ? 7 : prev < 75 ? 4 : 2;
        return Math.min(93, prev + step);
      });
    }, 350);
    return () => window.clearInterval(id);
  }, [loading]);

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
      setProgress(100);
      await new Promise((r) => window.setTimeout(r, 220));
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

  const downloadText = () => {
    if (!result) return;
    const text = briefToPolishedText(result.brief, name.trim(), channel, contact.trim());
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(result.brief.project_title)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const printPdf = () => {
    if (!result) return;
    const b = result.brief;
    const htmlList = (items?: string[]) =>
      items && items.length
        ? `<ul>${items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
        : "";
    const systems = [...(b.current_stack || []), ...(b.data_available || [])];
    const win = window.open("", "_blank", "width=880,height=960");
    if (!win) {
      downloadText();
      return;
    }
    win.document.write(`<!doctype html>
<html lang="id"><head><meta charset="utf-8" />
<title>Brief Proyek - ${escapeHtml(b.project_title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; max-width: 780px; margin: 36px auto; padding: 0 24px; line-height: 1.65; }
  .eyebrow { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #0284c7; font-weight: 600; }
  h1 { font-size: 26px; margin: 6px 0 4px; }
  .meta { color: #4b5563; font-size: 13px; margin-bottom: 24px; padding-bottom: 14px; border-bottom: 1px solid #e5e7eb; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.1em; color: #0369a1; margin: 22px 0 8px; }
  p { margin: 0 0 10px; font-size: 14px; }
  ul, ol { margin: 4px 0 10px 20px; padding: 0; font-size: 14px; }
  li { margin-bottom: 5px; }
  .note { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
  @media print { body { margin: 16px; } }
</style></head><body>
  <div class="eyebrow">ITZ AI — Dokumen Brief Proyek</div>
  <h1>${escapeHtml(b.project_title)}</h1>
  <div class="meta">Disiapkan untuk: <strong>${escapeHtml(name.trim() || "Klien")}</strong>${contact.trim() ? ` · ${escapeHtml(CHANNEL_LABEL[channel])}: ${escapeHtml(contact.trim())}` : ""}</div>
  ${b.profile?.length ? `<h2>1. Profil Usaha</h2>${htmlList(b.profile)}` : ""}
  ${b.problem || b.challenges?.length ? `<h2>2. Analisis Masalah &amp; Tantangan</h2>${b.problem ? `<p>${escapeHtml(b.problem)}</p>` : ""}${htmlList(b.challenges)}` : ""}
  ${b.goals?.length ? `<h2>3. Tujuan &amp; Target Bisnis</h2>${htmlList(b.goals)}` : ""}
  ${systems.length ? `<h2>4. Alur &amp; Sistem Saat Ini</h2>${htmlList(systems)}` : ""}
  ${b.recommended_solution || b.suggested_scope?.length ? `<h2>5. Rekomendasi Solusi &amp; Ruang Lingkup Inti</h2>${b.recommended_solution ? `<p>${escapeHtml(b.recommended_solution)}</p>` : ""}${htmlList(b.suggested_scope)}` : ""}
  ${b.integrations?.length ? `<h2>Integrasi yang Dibutuhkan</h2><ul>${b.integrations.map((i) => `<li><strong>${escapeHtml(i.name)}</strong>${i.why ? ` — ${escapeHtml(i.why)}` : ""}</li>`).join("")}</ul>` : ""}
  ${b.risks?.length ? `<h2>6. Risiko yang Perlu Diantisipasi</h2>${htmlList(b.risks)}` : ""}
  ${b.assumptions?.length ? `<h2>7. Asumsi Kerja</h2>${htmlList(b.assumptions)}` : ""}
  ${b.needs_confirmation?.length ? `<h2>8. Perlu Dikonfirmasi Tim</h2>${htmlList(b.needs_confirmation)}` : ""}
  ${b.unknowns?.length ? `<h2>9. Belum Diketahui</h2>${htmlList(b.unknowns)}` : ""}
  ${b.next_steps?.length ? `<h2>10. Langkah Tindak Lanjut</h2><ol>${b.next_steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>` : ""}
  <div class="note">Brief ini disusun berdasarkan hasil sesi konsultasi ITZ AI tanpa menambahkan fitur di luar kebutuhan klien.</div>
</body></html>`);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  const copy = async () => {
    if (!result) return;
    try {
      const text = briefToPolishedText(result.brief, name.trim(), channel, contact.trim());
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Browser menolak akses clipboard. Gunakan tombol Unduh Dokumen.");
    }
  };

  const b = result?.brief;
  const systems = b ? [...(b.current_stack || []), ...(b.data_available || [])] : [];
  const assumptions = b
    ? [...(b.assumptions || []), ...(b.estimate?.note ? [b.estimate.note] : [])]
    : [];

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
              ITZ AI — Dokumen Brief Proyek
            </p>
            <h2 className="mt-2 font-heading text-[clamp(1.35rem,2.4vw,1.75rem)] font-medium tracking-[-0.03em] text-white">
              {b ? b.project_title : "Susun Brief Proyek Profesional"}
            </h2>
            <p className="mt-1.5 max-w-[60ch] text-[13.5px] leading-[1.6] text-[var(--chat-secondary)]">
              {b
                ? "Dokumen ini telah dianalisis dan dipoles khusus berdasarkan kebutuhan yang Anda sampaikan, siap dibagikan atau diunduh."
                : "AI akan menganalisis percakapan secara mendalam dan menyusun dokumen brief terstruktur yang akurat tanpa menambah fitur di luar kebutuhan Anda."}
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
            {loading ? (
              <div className="rounded-2xl border border-sky-300/20 bg-sky-400/[0.05] p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#bae6fd]">
                    <Sparkles className="size-4 animate-pulse text-[#7dd3fc]" />
                    <span>{stageLabel(progress)}</span>
                  </div>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-[#7dd3fc]">
                    {progress}%
                  </span>
                </div>
                <div className="mt-3.5 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7dd3fc] via-sky-400 to-violet-400 transition-all duration-300 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-3 text-[12px] text-white/55">
                  Sedang menyusun analisis masalah, ruang lingkup inti, risiko, dan langkah tindak
                  lanjut sesuai percakapan Anda. Mohon tunggu sebentar.
                </p>
              </div>
            ) : (
              <>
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
                        className={`rounded-full border px-3 py-1.5 text-[12.5px] transition-colors ${
                          channel === key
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
                    placeholder={
                      channel === "email" ? "nama@perusahaan.com" : "+62 812 3456 7890"
                    }
                    className="mt-1.5 w-full rounded-xl border border-[var(--chat-line)] bg-[var(--chat-bg)] px-3.5 py-2.5 text-[14px] text-[var(--chat-text)] placeholder:text-[var(--chat-muted)] focus:border-[var(--chat-accent)]/60 focus:outline-none"
                  />
                </label>

                <p className="text-[12px] leading-[1.6] text-[var(--chat-muted)]">
                  Kontak hanya dipakai tim ITZ untuk menindaklanjuti brief ini. Anda bisa langsung
                  mengunduh hasilnya tanpa perlu login.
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
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#7dd3fc] px-5 text-[14px] font-semibold text-[#05060a] shadow-[0_10px_28px_-10px_rgba(125,211,252,0.65)] transition-transform hover:scale-[1.01] disabled:opacity-50"
                >
                  <FileText className="size-4" />
                  Buat Brief Proyek
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="mt-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={printPdf}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#7dd3fc] px-4 text-[13px] font-semibold text-[#05060a] shadow-[0_8px_22px_-8px_rgba(125,211,252,0.7)] transition-transform hover:scale-[1.02]"
              >
                <Printer className="size-4" />
                Simpan PDF / Cetak
              </button>
              <button
                type="button"
                onClick={downloadText}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/[0.15] bg-white/[0.04] px-4 text-[13px] font-medium text-white/90 transition-colors hover:border-white/30 hover:text-white"
              >
                <Download className="size-4" />
                Unduh Dokumen
              </button>
              <button
                type="button"
                onClick={() => void copy()}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/[0.12] px-4 text-[13px] text-white/75 transition-colors hover:border-white/25 hover:text-white"
              >
                {copied ? (
                  <Check className="size-4 text-emerald-300" />
                ) : (
                  <Copy className="size-4" />
                )}
                {copied ? "Tersalin" : "Salin Ringkasan"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="ml-auto inline-flex h-10 cursor-pointer items-center rounded-full px-3 text-[13px] text-white/55 transition-colors hover:text-white"
              >
                Kembali ke chat
              </button>
            </div>

            {b && (
              <div className="mt-4 max-h-[56vh] space-y-3 overflow-y-auto pr-1">
                {b.profile && b.profile.length > 0 && (
                  <SectionBlock title="1. Profil Usaha">
                    <ul className="space-y-1.5">
                      {b.profile.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#7dd3fc]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </SectionBlock>
                )}

                {(b.problem || (b.challenges && b.challenges.length > 0)) && (
                  <SectionBlock title="2. Analisis Masalah & Tantangan">
                    {b.problem && <p className="text-white/90">{b.problem}</p>}
                    {b.challenges && b.challenges.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5">
                        {b.challenges.map((c) => (
                          <li key={c} className="flex items-start gap-2">
                            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-sky-300/80" />
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </SectionBlock>
                )}

                {b.goals && b.goals.length > 0 && (
                  <SectionBlock title="3. Tujuan & Target Bisnis">
                    <ul className="space-y-1.5">
                      {b.goals.map((g) => (
                        <li key={g} className="flex items-start gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-300/80" />
                          <span>{g}</span>
                        </li>
                      ))}
                    </ul>
                  </SectionBlock>
                )}

                {systems.length > 0 && (
                  <SectionBlock title="4. Alur & Sistem Saat Ini">
                    <ul className="space-y-1.5">
                      {systems.map((s) => (
                        <li key={s} className="flex items-start gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-white/45" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </SectionBlock>
                )}

                {(b.recommended_solution ||
                  (b.suggested_scope && b.suggested_scope.length > 0) ||
                  (b.integrations && b.integrations.length > 0)) && (
                  <SectionBlock title="5. Rekomendasi Solusi & Ruang Lingkup Inti">
                    {b.recommended_solution && (
                      <p className="text-white/90">{b.recommended_solution}</p>
                    )}
                    {b.suggested_scope && b.suggested_scope.length > 0 && (
                      <div className="mt-3">
                        <p className="text-[12px] font-medium text-white/65">
                          Ruang lingkup sesuai kebutuhan Anda:
                        </p>
                        <ul className="mt-1.5 space-y-1.5">
                          {b.suggested_scope.map((sc) => (
                            <li key={sc} className="flex items-start gap-2">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#7dd3fc]" />
                              <span>{sc}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {b.integrations && b.integrations.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        <p className="text-[12px] font-medium text-white/65">
                          Integrasi terkait:
                        </p>
                        {b.integrations.map((intg) => (
                          <div
                            key={intg.name}
                            className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2 text-[13px]"
                          >
                            <span className="font-medium text-white">{intg.name}</span>
                            {intg.why && (
                              <span className="text-white/65"> — {intg.why}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </SectionBlock>
                )}

                {((b.risks && b.risks.length > 0) || assumptions.length > 0) && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {b.risks && b.risks.length > 0 && (
                      <SectionBlock title="Risiko yang Perlu Dijaga">
                        <ul className="space-y-1.5 text-[13px]">
                          {b.risks.map((r) => (
                            <li key={r} className="flex items-start gap-2">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-300/80" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      </SectionBlock>
                    )}
                    {assumptions.length > 0 && (
                      <SectionBlock title="Asumsi Kerja">
                        <ul className="space-y-1.5 text-[13px]">
                          {assumptions.map((a) => (
                            <li key={a} className="flex items-start gap-2">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-violet-300/80" />
                              <span>{a}</span>
                            </li>
                          ))}
                        </ul>
                      </SectionBlock>
                    )}
                  </div>
                )}

                {((b.needs_confirmation && b.needs_confirmation.length > 0) ||
                  (b.unknowns && b.unknowns.length > 0)) && (
                  <SectionBlock title="Hal yang Perlu Dikonfirmasi Tim">
                    <ul className="space-y-1.5 text-[13px] text-white/75">
                      {[...(b.needs_confirmation || []), ...(b.unknowns || [])].map((u) => (
                        <li key={u} className="flex items-start gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-white/40" />
                          <span>{u}</span>
                        </li>
                      ))}
                    </ul>
                  </SectionBlock>
                )}

                {b.next_steps && b.next_steps.length > 0 && (
                  <SectionBlock title="Langkah Tindak Lanjut">
                    <ol className="space-y-1.5">
                      {b.next_steps.map((step, idx) => (
                        <li key={step} className="flex items-start gap-2.5">
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-sky-400/15 text-[11px] font-semibold text-[#7dd3fc]">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </SectionBlock>
                )}

                <p className="px-1 text-[11.5px] leading-[1.6] text-white/45">
                  Brief ini disusun hanya berdasarkan kebutuhan yang Anda sampaikan pada sesi
                  konsultasi, tanpa penambahan fitur di luar ruang lingkup.
                </p>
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

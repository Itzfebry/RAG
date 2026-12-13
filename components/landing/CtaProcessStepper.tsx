"use client";

import { memo, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CloudCog,
  Compass,
  Database,
  FileCheck2,
  Gauge,
  Layers,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import StepperRaw, { Step as StepRaw } from "@/components/Stepper";
import { OFFER_EMAIL, OFFER_WHATSAPP } from "./data";

type StepProps = {
  title?: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
};

type StepperProps = {
  children: ReactNode;
  step?: number;
  initialStep?: number;
  onStepChange?: (step: number) => void;
  onFinalStepCompleted?: () => void;
  orientation?: "horizontal" | "vertical";
  indicator?: "numbers" | "dots" | "bars";
  backButtonText?: string;
  nextButtonText?: string;
  completeButtonText?: string;
  accentColor?: string;
  radius?: number;
  width?: number | string;
  className?: string;
  contentClassName?: string;
  completedContent?: ReactNode;
  style?: CSSProperties;
};

const Stepper = StepperRaw as unknown as ComponentType<StepperProps>;
const Step = StepRaw as unknown as ComponentType<StepProps>;

const STEPPER_THEME_VARS = {
  "--stepper-frame": "linear-gradient(165deg, rgba(14, 17, 26, 0.9) 0%, rgba(7, 9, 14, 0.95) 100%)",
  "--stepper-frame-edge": "rgba(255, 255, 255, 0.1)",
  "--stepper-frame-highlight": "rgba(255, 255, 255, 0.16)",
  "--stepper-frame-shadow":
    "0 36px 90px -32px rgba(0, 0, 0, 0.95), 0 0 64px -26px rgba(125, 211, 252, 0.16)",
  "--stepper-well": "rgba(255, 255, 255, 0.03)",
  "--stepper-tile":
    "linear-gradient(180deg, rgba(125, 211, 252, 0.13) 0%, rgba(139, 92, 246, 0.08) 100%)",
  "--stepper-tile-edge": "rgba(125, 211, 252, 0.28)",
  "--stepper-tile-highlight": "rgba(255, 255, 255, 0.18)",
  "--stepper-tile-shadow": "0 8px 20px -8px rgba(0, 0, 0, 0.75)",
  "--stepper-ink": "#f8fafc",
  "--stepper-muted": "rgba(226, 232, 240, 0.54)",
  "--stepper-faint": "rgba(255, 255, 255, 0.16)",
} as CSSProperties;

function PhaseHeader({ phase, badge }: { phase: string; badge: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3.5">
      <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#7dd3fc]">
        <span className="size-1.5 rounded-full bg-[#7dd3fc] shadow-[0_0_10px_#7dd3fc]" />
        {phase}
      </span>
      <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] tracking-[0.08em] text-white/60">
        {badge}
      </span>
    </div>
  );
}

function CtaProcessStepper() {
  const [currentStep, setCurrentStep] = useState(1);

  return (
    <div className="relative mx-auto w-full max-w-[920px] text-left">
      {/* Halo dekoratif di belakang frame stepper */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-px -z-10 rounded-[30px] bg-gradient-to-b from-sky-300/20 via-violet-400/10 to-transparent opacity-70 blur-xl"
      />
      {/* Garis kilau spekular di tepi atas */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-12 top-0 z-10 h-px bg-gradient-to-r from-transparent via-sky-300/60 to-transparent"
      />

      <Stepper
        step={currentStep}
        onStepChange={setCurrentStep}
        onFinalStepCompleted={() => setCurrentStep(5)}
        orientation="vertical"
        indicator="numbers"
        accentColor="#7dd3fc"
        radius={28}
        width={920}
        className="itz-offer-stepper mx-auto"
        contentClassName="text-left"
        backButtonText="Sebelumnya"
        nextButtonText="Tahap berikutnya"
        completeButtonText="Lihat penawaran"
        style={STEPPER_THEME_VARS}
        completedContent={
          <div className="py-1">
            <PhaseHeader phase="Siap Berkolaborasi" badge="Estimasi & Cakupan Transparan" />

            <h3 className="mt-4 text-[clamp(1.3rem,2.2vw,1.7rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
              Dapatkan proposal & skema implementasi untuk sistem Anda.
            </h3>
            <p className="mt-2.5 max-w-[58ch] text-[14.5px] leading-[1.65] text-white/60">
              Ceritakan proses yang ingin diotomasi atau sistem yang sudah berjalan. Kami susunkan
              rekomendasi arsitektur, tahapan pengerjaan, dan rincian biayanya tanpa komitmen awal.
            </p>

            <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
              {[
                "Cakupan & biaya jelas di depan",
                "Tanpa bongkar sistem yang sudah jalan",
                "Bisa di-deploy di cloud Anda sendiri",
              ].map((point) => (
                <div
                  key={point}
                  className="flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3"
                >
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#7dd3fc]" />
                  <span className="text-[13px] leading-[1.45] text-white/80">{point}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={OFFER_WHATSAPP}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 items-center gap-2.5 rounded-full bg-[#7dd3fc] px-5 text-[13.5px] font-semibold text-[#061018] shadow-[0_8px_28px_-8px_rgba(125,211,252,0.65)] transition-transform duration-200 hover:scale-[1.02]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logos/whatsapp.svg"
                    alt=""
                    width={16}
                    height={16}
                    className="size-4 brightness-0"
                  />
                  Diskusi Penawaran via WhatsApp
                  <ArrowUpRight className="size-4" strokeWidth={2} />
                </a>
                <a
                  href={OFFER_EMAIL}
                  className="inline-flex h-11 items-center gap-2.5 rounded-full border border-white/[0.16] bg-white/[0.04] px-5 text-[13.5px] font-medium text-white/90 transition-colors hover:border-white/35 hover:bg-white/[0.08]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logos/gmail.svg" alt="" width={16} height={16} className="size-4" />
                  Minta Proposal via Email
                </a>
              </div>

              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-white/45 transition-colors hover:text-white/85"
              >
                <RotateCcw className="size-3.5" />
                Ulangi tahapan
              </button>
            </div>
          </div>
        }
      >
        {/* TAHAP 01 */}
        <Step title="Pemetaan Alur" description="Audit proses & data">
          <PhaseHeader phase="Tahap 01 · Pemetaan & Audit" badge="Output: Blueprint & Cakupan" />

          <h3 className="mt-4 text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Bedah proses kerja & kesiapan data bisnis Anda
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Kami memetakan pekerjaan berulang yang paling menyita waktu tim dan memeriksa sumber
            data yang tersedia—data belum rapi bukan penghalang untuk mulai.
          </p>

          <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
            {[
              {
                icon: Compass,
                title: "Titik Otomasi",
                desc: "Memilih alur yang memberi dampak efisiensi nyata, bukan sekadar tren.",
              },
              {
                icon: Database,
                title: "Audit Sumber Data",
                desc: "PDF, SOP, spreadsheet, chat pelanggan, hingga database operasional.",
              },
              {
                icon: FileCheck2,
                title: "Cakupan & Estimasi",
                desc: "Dokumen arsitektur, jadwal pengerjaan, dan biaya yang dikunci jelas.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5 transition-colors hover:border-white/[0.16]"
                >
                  <span className="inline-flex size-8 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#7dd3fc]">
                    <Icon className="size-4" strokeWidth={1.7} />
                  </span>
                  <h4 className="mt-3 text-[13.5px] font-medium text-white">{item.title}</h4>
                  <p className="mt-1 text-[12.5px] leading-[1.55] text-white/55">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </Step>

        {/* TAHAP 02 */}
        <Step title="Skema Penawaran" description="Integrasi atau end-to-end">
          <PhaseHeader phase="Tahap 02 · Pilihan Penawaran" badge="2 Skema Fleksibel" />

          <h3 className="mt-4 text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Pilih skema layanan sesuai kesiapan sistem Anda
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Tidak perlu mengganti sistem yang sudah berjalan. Penawaran disusun fleksibel antara
            menyambungkan AI ke aplikasi lama atau membangun platform baru secara utuh.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="relative overflow-hidden rounded-2xl border border-sky-300/25 bg-gradient-to-b from-sky-400/[0.08] to-white/[0.02] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex size-8 items-center justify-center rounded-xl border border-sky-300/25 bg-sky-300/10 text-[#7dd3fc]">
                  <Workflow className="size-4" strokeWidth={1.7} />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7dd3fc]">
                  Skema 01 · Cepat Jalan
                </span>
              </div>
              <h4 className="mt-3 text-[15px] font-medium text-white">
                Integrasi AI ke Sistem Aktif
              </h4>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-white/60">
                Menyambungkan chatbot, RAG, atau otomasi kerja lewat API & webhook ke WhatsApp,
                Telegram, Sheets, POS, atau database lama.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {["Chatbot & CS", "RAG Dokumen", "Otomasi API"].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/[0.1] bg-black/25 px-2.5 py-0.5 font-mono text-[10px] text-white/70"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-violet-300/25 bg-gradient-to-b from-violet-400/[0.09] to-white/[0.02] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex size-8 items-center justify-center rounded-xl border border-violet-300/25 bg-violet-300/10 text-violet-300">
                  <Layers className="size-4" strokeWidth={1.7} />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-violet-300">
                  Skema 02 · Platform Utuh
                </span>
              </div>
              <h4 className="mt-3 text-[15px] font-medium text-white">Aplikasi AI End-to-End</h4>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-white/60">
                Pembangunan penuh aplikasi web & backend berbasis AI lengkap dengan dashboard
                analitik, panel admin pengetahuan, dan orchestrator multi-agen.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {["Custom Web App", "Panel Admin", "Multi-Agent"].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/[0.1] bg-black/25 px-2.5 py-0.5 font-mono text-[10px] text-white/70"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Step>

        {/* TAHAP 03 */}
        <Step title="Pembangunan" description="RAG, agen & kendali biaya">
          <PhaseHeader phase="Tahap 03 · Perakitan & Guardrail" badge="Akurat · Aman · Terukur" />

          <h3 className="mt-4 text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Akurasi terikat sumber internal & biaya token terkendali
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Setiap sistem dibangun dengan pengaman produksi agar AI tidak mengarang jawaban di luar
            aturan bisnis dan pengeluaran bulanan model tetap efisien.
          </p>

          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {[
              {
                icon: Sparkles,
                title: "Prompt Anti-Halusinasi & Sitasi",
                desc: "Pencarian semantik pgvector yang menjawab ketat dari SOP & katalog Anda.",
              },
              {
                icon: Bot,
                title: "Arsitektur Multi-Model",
                desc: "Bebas memakai atau mengganti OpenAI, Gemini, Claude, Groq, hingga self-hosted.",
              },
              {
                icon: Gauge,
                title: "Kuota Harian & Smart Cache",
                desc: "Pemilihan model sesuai beban tugas, batas token, serta pemantauan biaya.",
              },
              {
                icon: ShieldCheck,
                title: "Keamanan & Audit Trail",
                desc: "Akses dibatasi per peran (RBAC), enkripsi kunci server, dan log aktivitas.",
              },
            ].map((spec) => {
              const Icon = spec.icon;
              return (
                <div
                  key={spec.title}
                  className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5"
                >
                  <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#7dd3fc]">
                    <Icon className="size-4" strokeWidth={1.7} />
                  </span>
                  <div>
                    <h4 className="text-[13.5px] font-medium text-white">{spec.title}</h4>
                    <p className="mt-0.5 text-[12.5px] leading-[1.5] text-white/55">{spec.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Step>

        {/* TAHAP 04 */}
        <Step title="Serah Terima" description="Deploy & pendampingan">
          <PhaseHeader phase="Tahap 04 · Rilis & Operasional" badge="Satu Tanggung Jawab Penuh" />

          <h3 className="mt-4 text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Rilis ke produksi sampai benar-benar dipakai tim
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Pekerjaan tidak berhenti di kode. Kami mengawal peluncuran, pengujian dengan data kerja
            nyata, hingga tim Anda mandiri mengelola operasionalnya.
          </p>

          <div className="mt-5 space-y-2.5">
            {[
              {
                icon: CloudCog,
                title: "Opsi Deploy Fleksibel (Managed / Self-Cloud)",
                desc: "Bisa diurus penuh oleh ITZ AI atau ditempatkan langsung di akun cloud milik perusahaan Anda.",
              },
              {
                icon: CheckCircle2,
                title: "Uji Operasional & Penyesuaian Alur",
                desc: "Validasi langsung pada skenario lapangan bersama tim sebelum dibuka penuh ke pengguna.",
              },
              {
                icon: Layers,
                title: "Serah Terima Panel Admin & Dokumentasi",
                desc: "Tim Anda memegang kendali penuh untuk memperbarui dokumen pengetahuan, kuota, dan model.",
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-3"
                >
                  <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#7dd3fc]">
                    <Icon className="size-4" strokeWidth={1.7} />
                  </span>
                  <div>
                    <h4 className="text-[13.5px] font-medium text-white">{row.title}</h4>
                    <p className="mt-0.5 text-[12.5px] leading-[1.55] text-white/55">{row.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Step>
      </Stepper>

      {/* Bar akses cepat penawaran langsung tanpa harus menunggu step terakhir */}
      <div className="mt-5 flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-3.5 sm:flex-row">
        <p className="text-center text-[13px] text-white/55 sm:text-left">
          Sudah punya gambaran kebutuhan? Diskusikan estimasi & skema penawaran langsung.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <a
            href={OFFER_WHATSAPP}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-[12.5px] font-semibold text-[#05060a] transition-transform duration-200 hover:scale-[1.03]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logos/whatsapp.svg"
              alt=""
              width={14}
              height={14}
              className="size-3.5 brightness-0"
            />
            WhatsApp Penawaran
          </a>
          <a
            href={OFFER_EMAIL}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.03] px-4 text-[12.5px] font-medium text-white/85 transition-colors hover:border-white/30 hover:text-white"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logos/gmail.svg" alt="" width={14} height={14} className="size-3.5" />
            Email Proposal
          </a>
        </div>
      </div>
    </div>
  );
}

export default memo(CtaProcessStepper);

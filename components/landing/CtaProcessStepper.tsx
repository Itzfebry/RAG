"use client";

import { memo, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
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
  "--stepper-frame":
    "linear-gradient(165deg, rgba(14, 17, 26, 0.88) 0%, rgba(7, 9, 14, 0.94) 100%)",
  "--stepper-frame-edge": "rgba(255, 255, 255, 0.09)",
  "--stepper-frame-highlight": "rgba(255, 255, 255, 0.14)",
  "--stepper-frame-shadow": "0 30px 80px -32px rgba(0, 0, 0, 0.9)",
  "--stepper-well": "rgba(255, 255, 255, 0.025)",
  "--stepper-tile": "rgba(125, 211, 252, 0.12)",
  "--stepper-tile-edge": "rgba(125, 211, 252, 0.25)",
  "--stepper-tile-highlight": "rgba(255, 255, 255, 0.14)",
  "--stepper-tile-shadow": "none",
  "--stepper-ink": "#f8fafc",
  "--stepper-muted": "rgba(226, 232, 240, 0.56)",
  "--stepper-faint": "rgba(255, 255, 255, 0.14)",
} as CSSProperties;

function StepRowList({ items }: { items: { title: string; desc: string }[] }) {
  return (
    <ul className="mt-6 divide-y divide-white/[0.08] border-y border-white/[0.08]">
      {items.map((item) => (
        <li
          key={item.title}
          className="grid gap-1 py-3.5 sm:grid-cols-[190px_1fr] sm:items-baseline sm:gap-6"
        >
          <span className="text-[13.5px] font-medium text-white">{item.title}</span>
          <span className="text-[13.5px] leading-[1.6] text-white/60">{item.desc}</span>
        </li>
      ))}
    </ul>
  );
}

function CtaProcessStepper() {
  const [currentStep, setCurrentStep] = useState(1);

  return (
    <div className="relative mx-auto w-full max-w-[920px] text-left">
      <Stepper
        step={currentStep}
        onStepChange={setCurrentStep}
        onFinalStepCompleted={() => setCurrentStep(5)}
        orientation="vertical"
        indicator="numbers"
        accentColor="#7dd3fc"
        radius={24}
        width={920}
        className="itz-offer-stepper mx-auto"
        contentClassName="text-left"
        backButtonText="Sebelumnya"
        nextButtonText="Berikutnya"
        completeButtonText="Lihat penawaran"
        style={STEPPER_THEME_VARS}
        completedContent={
          <div className="py-1">
            <h3 className="text-[clamp(1.3rem,2.2vw,1.7rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
              Siap berdiskusi soal sistem dan estimasi?
            </h3>
            <p className="mt-2.5 max-w-[56ch] text-[14.5px] leading-[1.65] text-white/60">
              Ceritakan alur kerja yang ingin dirapikan atau aplikasi yang sudah berjalan. Kami
              susunkan rancangan teknis, jadwal pengerjaan, dan rincian biayanya sebelum Anda
              memutuskan lanjut.
            </p>

            <StepRowList
              items={[
                {
                  title: "Cakupan jelas di depan",
                  desc: "Rincian deliverable dan estimasi biaya dikunci sebelum pengerjaan dimulai.",
                },
                {
                  title: "Sistem lama tetap jalan",
                  desc: "AI disambungkan lewat API atau webhook tanpa membongkar alur yang sudah ada.",
                },
                {
                  title: "Opsi cloud sendiri",
                  desc: "Bisa dipasang di server kami atau langsung di akun cloud perusahaan Anda.",
                },
              ]}
            />

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={OFFER_WHATSAPP}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[#7dd3fc] px-5 text-[13.5px] font-semibold text-[#061018] transition-opacity duration-200 hover:opacity-90"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logos/whatsapp.svg"
                    alt=""
                    width={16}
                    height={16}
                    className="size-4 brightness-0"
                  />
                  Diskusi via WhatsApp
                </a>
                <a
                  href={OFFER_EMAIL}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-white/[0.16] bg-white/[0.04] px-5 text-[13.5px] font-medium text-white/90 transition-colors hover:border-white/35 hover:bg-white/[0.08]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logos/gmail.svg" alt="" width={16} height={16} className="size-4" />
                  Kirim Email
                </a>
              </div>

              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="inline-flex cursor-pointer items-center gap-1.5 px-2 py-1.5 text-[12px] text-white/50 transition-colors hover:text-white/85"
              >
                <RotateCcw className="size-3.5" />
                Ulangi
              </button>
            </div>
          </div>
        }
      >
        <Step title="Pemetaan Alur" description="Audit proses & data">
          <h3 className="text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Bedah proses kerja & kesiapan data bisnis Anda
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Kami memetakan pekerjaan berulang yang paling menyita waktu tim dan memeriksa sumber
            data yang tersedia, tanpa menunggu semuanya rapi dulu.
          </p>

          <StepRowList
            items={[
              {
                title: "Titik otomasi",
                desc: "Memilih alur yang langsung mengurangi beban kerja tim sehari-hari.",
              },
              {
                title: "Audit sumber data",
                desc: "Membaca dokumen PDF, SOP, spreadsheet, riwayat chat, hingga database.",
              },
              {
                title: "Cakupan & estimasi",
                desc: "Menyusun arsitektur singkat, jadwal pengerjaan, dan biaya yang jelas.",
              },
            ]}
          />
        </Step>

        <Step title="Skema Penawaran" description="Integrasi atau end-to-end">
          <h3 className="text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Pilih skema layanan sesuai kesiapan sistem Anda
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Anda tidak harus mengganti sistem yang sudah berjalan. Penawaran menyesuaikan apakah AI
            disambungkan ke aplikasi lama atau dibangun sebagai platform baru.
          </p>

          <div className="mt-6 grid gap-6 border-y border-white/[0.08] py-5 sm:grid-cols-2">
            <div>
              <h4 className="text-[15px] font-medium text-white">Integrasi ke sistem aktif</h4>
              <p className="mt-1.5 text-[13.5px] leading-[1.6] text-white/60">
                Menyambungkan chatbot, pencarian dokumen RAG, atau otomasi kerja lewat API dan
                webhook ke WhatsApp, Telegram, spreadsheet, kasir, atau database lama.
              </p>
            </div>
            <div className="sm:border-l sm:border-white/[0.08] sm:pl-6">
              <h4 className="text-[15px] font-medium text-white">Aplikasi AI end-to-end</h4>
              <p className="mt-1.5 text-[13.5px] leading-[1.6] text-white/60">
                Pembangunan aplikasi web dan backend penuh lengkap dengan panel admin pengetahuan,
                dashboard analitik, dan orchestrator multi-agen.
              </p>
            </div>
          </div>
        </Step>

        <Step title="Pembangunan" description="RAG, agen & kendali biaya">
          <h3 className="text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Jawaban terikat data internal & biaya token terkendali
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Sistem dirakit dengan batasan produksi agar AI tidak mengarang jawaban di luar aturan
            bisnis dan pemakaian model bulanan tetap terukur.
          </p>

          <StepRowList
            items={[
              {
                title: "Retrieval & sitasi",
                desc: "Pencarian semantik pgvector yang menjawab ketat dari SOP dan katalog Anda.",
              },
              {
                title: "Multi-model",
                desc: "Bebas memakai atau mengganti OpenAI, Gemini, Claude, Groq, atau model lokal.",
              },
              {
                title: "Kuota & keamanan",
                desc: "Batas token harian, cache hasil, pembagian hak akses, dan log aktivitas.",
              },
            ]}
          />
        </Step>

        <Step title="Serah Terima" description="Deploy & pendampingan">
          <h3 className="text-[clamp(1.25rem,2.1vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.03em] text-white">
            Rilis ke produksi sampai dipakai tim
          </h3>
          <p className="mt-2.5 text-[14.5px] leading-[1.65] text-white/60">
            Pekerjaan tidak berhenti saat kode selesai. Kami mengawal peluncuran dan pengujian
            dengan data kerja sampai tim Anda mandiri mengelolanya.
          </p>

          <StepRowList
            items={[
              {
                title: "Deploy fleksibel",
                desc: "Bisa diurus penuh oleh ITZ AI atau dipasang di akun cloud milik Anda sendiri.",
              },
              {
                title: "Uji lapangan",
                desc: "Validasi langsung pada skenario harian bersama tim sebelum dibuka penuh.",
              },
              {
                title: "Panel admin & panduan",
                desc: "Tim Anda memegang kendali penuh untuk memperbarui dokumen, kuota, dan model.",
              },
            ]}
          />
        </Step>
      </Stepper>

      <div className="mt-5 flex flex-col items-center justify-between gap-3 px-1 sm:flex-row">
        <p className="text-center text-[13px] text-white/55 sm:text-left">
          Sudah punya gambaran kebutuhan? Diskusikan estimasi dan skema penawaran langsung.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <a
            href={OFFER_WHATSAPP}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-[12.5px] font-semibold text-[#05060a] transition-opacity duration-200 hover:opacity-90"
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

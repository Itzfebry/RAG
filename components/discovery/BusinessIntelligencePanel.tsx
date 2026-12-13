"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Circle, Info, Loader2, Plus, X } from "lucide-react";
import type {
  DiscoveryField,
  DiscoveryItem,
  DiscoveryListField,
  DiscoveryStage,
  DiscoveryState,
  DiscoveryStatus,
} from "@/lib/api-types";

interface Props {
  state: DiscoveryState | null;
  loading?: boolean;
  className?: string;
  /** Dipanggil saat user mengoreksi/menambah isi panel (state disimpan di client). */
  onChange?: (next: DiscoveryState) => void;
}

export const STAGES: { key: DiscoveryStage; label: string }[] = [
  { key: "not_started", label: "Belum mulai" },
  { key: "information_gathering", label: "Mengumpulkan info" },
  { key: "business_understanding", label: "Memahami bisnis" },
  { key: "problem_identified", label: "Masalah teridentifikasi" },
  { key: "solution_exploration", label: "Eksplorasi solusi" },
  { key: "assessment_ready", label: "Siap asesmen" },
];

const STATUS: Record<
  DiscoveryStatus,
  { label: string; short: string; dot: string; Icon: typeof Check }
> = {
  confirmed: { label: "Terkonfirmasi", short: "Terisi", dot: "text-[var(--chat-ok)]", Icon: Check },
  inferred: {
    label: "Perkiraan",
    short: "Perkiraan",
    dot: "text-[var(--chat-warn)]",
    Icon: Circle,
  },
  needs_validation: {
    label: "Perlu cek",
    short: "Perlu cek",
    dot: "text-[var(--chat-info)]",
    Icon: Circle,
  },
  unknown: { label: "Belum diisi", short: "", dot: "text-[var(--chat-muted)]", Icon: Circle },
};

/** Kerangka kosong: panel tetap bisa diisi manual sebelum model mengekstrak apa pun. */
const EMPTY_STATE: DiscoveryState = {
  business_profile: {
    business_name: { value: "", status: "unknown" },
    industry: { value: "", status: "unknown" },
    business_model: { value: "", status: "unknown" },
    products_services: { value: [], status: "unknown" },
    target_customers: { value: [], status: "unknown" },
    business_scale: { value: "", status: "unknown" },
  },
  business_challenges: [],
  business_objectives: [],
  current_workflows: [],
  existing_systems: [],
  technology_opportunities: [],
  recommendations: [],
  open_questions: [],
  discovery_stage: "not_started",
};

function clone(state: DiscoveryState): DiscoveryState {
  return JSON.parse(JSON.stringify(state)) as DiscoveryState;
}

/** Penanda nilai yang diisi/dikoreksi manual: merge server tidak menurunkannya. */
const MANUAL_EVIDENCE = "Diisi manual";

/** Satu indikator status saja: ikon, tanpa teks yang mengulang. */
function Badge({ status }: { status: DiscoveryStatus }) {
  const s = STATUS[status] ?? STATUS.unknown;
  const { Icon } = s;
  return (
    <span title={s.label} aria-label={s.label} className={`inline-flex shrink-0 ${s.dot}`}>
      <Icon className="size-3" aria-hidden />
    </span>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-[12px] leading-[1.5] text-[var(--chat-muted)]">{text}</p>;
}

/** Input terkendali-lepas: commit saat blur/Enter, batalkan saat Escape. */
function EditLine({
  value,
  onCommit,
  align = "right",
  ariaLabel,
  placeholder = "—",
  className = "",
}: {
  value: string;
  onCommit: (next: string) => void;
  align?: "left" | "right";
  ariaLabel: string;
  placeholder?: string;
  className?: string;
}) {
  return (
    <input
      key={value}
      defaultValue={value}
      name={ariaLabel}
      aria-label={ariaLabel}
      title={value || undefined}
      placeholder={placeholder}
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (v !== value) onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = value;
          e.currentTarget.blur();
        }
      }}
      className={`w-full min-w-0 flex-1 rounded-md border-b border-transparent bg-transparent px-1 py-0.5 text-[12.5px] leading-[1.45] text-[var(--chat-text)]/90 outline-none transition-colors placeholder:text-[var(--chat-muted)] hover:border-[var(--chat-line)] focus:border-[var(--chat-accent)]/60 focus:bg-[var(--chat-raised)] ${
        align === "right" ? "text-right" : "text-left"
      } ${className}`}
    />
  );
}

/** Tooltip penjelasan singkat; dirender lewat portal agar tidak terpotong panel. */
function Hint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const show = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setAnchor({ left: r.left, top: r.top, bottom: r.bottom });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!btnRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  let style: React.CSSProperties | undefined;
  if (open && anchor && typeof window !== "undefined") {
    const width = Math.min(240, window.innerWidth - 16);
    const above = anchor.bottom + 96 > window.innerHeight;
    style = {
      position: "fixed",
      left: Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)),
      top: above ? anchor.top - 6 : anchor.bottom + 6,
      width,
      transform: above ? "translateY(-100%)" : undefined,
    };
  }

  return (
    <span className="inline-flex shrink-0">
      <button
        ref={btnRef}
        type="button"
        aria-label="Penjelasan bagian"
        aria-expanded={open}
        onClick={show}
        onMouseEnter={show}
        onMouseLeave={() => setOpen(false)}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        className="flex size-4 items-center justify-center rounded-full text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-secondary)]"
      >
        <Info className="size-3.5" />
      </button>
      {open &&
        style &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            role="tooltip"
            style={style}
            className="pointer-events-none z-[70] rounded-lg border border-[var(--chat-line)] bg-[var(--chat-raised)] px-3 py-2 text-left text-[11.5px] leading-[1.5] text-[var(--chat-secondary)] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.7)]"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

/** Satu seksi berkas. Hanya satu seksi terbuka pada satu waktu (accordion);
    membuka seksi lain otomatis menutup yang sebelumnya.
    `count` = jumlah isian terisi, dipakai untuk ringkasan & menandai seksi kosong. */
function Section({
  index,
  title,
  hint,
  aside,
  count,
  open,
  onToggle,
  children,
}: {
  index: string;
  title: string;
  hint?: string;
  aside?: React.ReactNode;
  count?: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const empty = count === 0;
  return (
    <section className="border-t border-[var(--chat-line)]">
      <div className="flex items-center gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span className="font-mono text-[10px] tabular-nums text-[var(--chat-muted)]">
            {index}
          </span>
          <span
            className={`truncate text-[12.5px] ${
              empty ? "text-[var(--chat-muted)]" : "text-[var(--chat-text)]"
            }`}
          >
            {title}
          </span>
          <ChevronDown
            className={`size-3.5 shrink-0 text-[var(--chat-muted)] transition-transform ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden
          />
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {typeof count === "number" && (
            <span className="text-[11px] text-[var(--chat-muted)]">
              {empty ? "Kosong" : `${count} terisi`}
            </span>
          )}
          {hint && <Hint text={hint} />}
          {aside}
        </div>
      </div>
      {open && <div className="px-4 pb-3 pl-[46px]">{children}</div>}
    </section>
  );
}

function ProfileRow({
  label,
  hint,
  field,
  listField,
  onCommit,
}: {
  label: string;
  hint: string;
  field?: DiscoveryField;
  listField?: DiscoveryListField;
  onCommit: (next: { value: string; status: DiscoveryStatus; evidence?: string }) => void;
}) {
  const isList = Boolean(listField);
  const shown = listField ? listField.value.join(", ") : (field?.value ?? "");
  const status: DiscoveryStatus = listField ? listField.status : (field?.status ?? "unknown");
  return (
    <div className="py-1.5">
      <div className="flex items-center gap-1 text-[11px] text-[var(--chat-muted)]">
        {label}
        <Hint text={hint} />
      </div>
      <div className="mt-1 flex items-center gap-2">
        <EditLine
          value={shown}
          align="left"
          ariaLabel={label}
          placeholder={isList ? "Tambah, pisah dengan koma" : "Belum diisi"}
          onCommit={(v) =>
            onCommit({
              value: v,
              status: v ? "confirmed" : "unknown",
              evidence: v ? MANUAL_EVIDENCE : "",
            })
          }
        />
        {shown && <Badge status={status} />}
      </div>
    </div>
  );
}

/** Daftar yang bisa diedit: ubah, hapus, atau tambah item baru. */
function EditableList({
  title,
  items,
  empty,
  addLabel,
  onChange,
}: {
  title: string;
  items: DiscoveryItem[];
  empty: string;
  addLabel: string;
  onChange?: (next: DiscoveryItem[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const commitItem = (index: number, value: string) => {
    if (!onChange) return;
    const next = items.filter((_, i) => i !== index);
    if (value) next.splice(index, 0, { value, status: "confirmed", evidence: MANUAL_EVIDENCE });
    onChange(next);
  };
  const removeItem = (index: number) => {
    if (!onChange) return;
    onChange(items.filter((_, i) => i !== index));
  };
  const addItem = () => {
    const v = draft.trim();
    if (!v || !onChange) return;
    onChange([...items, { value: v, status: "confirmed", evidence: MANUAL_EVIDENCE }]);
    setDraft("");
  };

  return (
    <div className="space-y-1">
      {items.length === 0 && <Empty text={empty} />}
      {items.map((item, i) => (
        <div key={`${item.value}-${i}`} className="flex items-start gap-1.5">
          <EditLine
            value={item.value}
            align="left"
            ariaLabel={`${title} ${i + 1}`}
            placeholder="Isi"
            onCommit={(v) => commitItem(i, v)}
          />
          <Badge status={item.status} />
          {onChange && (
            <button
              type="button"
              onClick={() => removeItem(i)}
              aria-label={`Hapus ${title} ${i + 1}`}
              className="mt-0.5 shrink-0 rounded-md p-1 text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)]"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
      {onChange && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addItem();
            }}
            placeholder={addLabel}
            aria-label={addLabel}
            className="min-w-0 flex-1 rounded-md bg-[var(--chat-raised)]/60 px-2 py-1 text-[12px] text-[var(--chat-text)]/85 outline-none placeholder:text-[var(--chat-muted)] focus:bg-[var(--chat-raised)]"
          />
          <button
            type="button"
            onClick={addItem}
            disabled={!draft.trim()}
            aria-label={addLabel}
            className="shrink-0 rounded-md p-1 text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] disabled:opacity-30"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Peluang solusi: daftar bernomor yang bisa diedit. */
function OpportunityList({
  items,
  onChange,
}: {
  items: DiscoveryItem[];
  onChange?: (n: DiscoveryItem[]) => void;
}) {
  return (
    <div className="space-y-1.5">
      {items.length === 0 && (
        <Empty text="Peluang solusi muncul setelah masalah dan tujuan jelas." />
      )}
      {items.map((item, i) => (
        <div key={`${item.value}-${i}`} className="flex items-start gap-2">
          <span className="mt-[3px] font-mono text-[10px] tabular-nums text-[var(--chat-muted)]">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0 flex-1">
            <EditLine
              value={item.value}
              align="left"
              ariaLabel={`Peluang solusi ${i + 1}`}
              placeholder="Isi"
              onCommit={(v) => {
                if (!onChange) return;
                const next = items.filter((_, idx) => idx !== i);
                if (v)
                  next.splice(i, 0, { value: v, status: "confirmed", evidence: MANUAL_EVIDENCE });
                onChange(next);
              }}
            />
            <div className="mt-0.5 flex items-start justify-between gap-2 px-1">
              {item.evidence ? (
                <p className="min-w-0 break-words text-[11px] leading-[1.45] text-[var(--chat-muted)]">
                  {item.evidence}
                </p>
              ) : (
                <span />
              )}
              <Badge status={item.status} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BusinessIntelligencePanel({
  state,
  loading,
  className = "",
  onChange,
}: Props) {
  const [openSection, setOpenSection] = useState<string | null>("01");
  const toggleSection = (id: string) => setOpenSection((current) => (current === id ? null : id));

  const stageIndex = state ? STAGES.findIndex((s) => s.key === state.discovery_stage) : -1;
  const stageLabel = stageIndex >= 0 ? STAGES[stageIndex].label : STAGES[0].label;
  const progress = stageIndex <= 0 ? 0 : (stageIndex / (STAGES.length - 1)) * 100;
  const profile = (state ?? EMPTY_STATE).business_profile;
  const gate = state?.gate;
  const slotList = state?.slots ? Object.values(state.slots) : [];
  const filledSlots = slotList.filter((s) => s.status === "filled").length;
  const filled = (items: DiscoveryItem[]) => items.filter((i) => i.value.trim()).length;
  const profileCount = [
    profile.business_name.value,
    profile.industry.value,
    profile.business_model.value,
    profile.business_scale.value,
    profile.products_services.value.length ? "x" : "",
    profile.target_customers.value.length ? "x" : "",
  ].filter(Boolean).length;

  const patch = (mutator: (next: DiscoveryState) => void) => {
    if (!onChange) return;
    const next = clone(state ?? EMPTY_STATE);
    mutator(next);
    onChange(next);
  };

  const setProfile = (
    key: keyof DiscoveryState["business_profile"],
    field: DiscoveryField | DiscoveryListField,
  ) => {
    patch((next) => {
      (next.business_profile as Record<string, DiscoveryField | DiscoveryListField>)[key] = field;
    });
  };

  return (
    <div
      className={`relative overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#0a0d16]/85 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.92)] backdrop-blur-xl ${className}`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/45 to-transparent"
      />
      <div className="px-4 pb-3.5 pt-4">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-white/80">
            Berkas Kerja
          </h2>
          {loading && <Loader2 className="size-3.5 animate-spin text-[#7dd3fc]" aria-hidden />}
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[11px] text-[var(--chat-secondary)]">
            <span className="size-1.5 rounded-full bg-[#7dd3fc] shadow-[0_0_8px_#7dd3fc]" />
            {stageLabel}
          </span>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-400 via-sky-400 to-[#7dd3fc] transition-[width] duration-500"
            style={{ width: `${Math.max(5, progress)}%` }}
          />
        </div>
      </div>

      {gate && (
        <div className="mx-4 mb-3 rounded-lg border border-[var(--chat-line)] bg-[var(--chat-raised)]/50 px-3 py-2">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className="inline-flex items-center gap-1.5 text-[var(--chat-secondary)]">
              <span
                className={`size-1.5 rounded-full ${
                  gate.ready ? "bg-[var(--chat-ok)]" : "bg-[var(--chat-warn)]"
                }`}
              />
              {gate.ready ? "Siap asesmen" : "Belum siap asesmen"}
            </span>
            <span className="font-mono text-[10.5px] tabular-nums text-[var(--chat-muted)]">
              {filledSlots}/{slotList.length} slot
            </span>
          </div>
          {!gate.ready && gate.missing.length > 0 && (
            <p className="mt-1 text-[11px] leading-[1.5] text-[var(--chat-muted)]">
              Belum diisi: {gate.missing.join(" · ")}
            </p>
          )}
          {gate.needs_confirmation.length > 0 && (
            <p className="mt-1 text-[11px] leading-[1.5] text-[var(--chat-muted)]">
              Perlu konfirmasi: {gate.needs_confirmation.join(" · ")}
            </p>
          )}
          {!gate.ready && gate.reasons && gate.reasons.length > 0 && (
            <p className="mt-1 text-[11px] leading-[1.5] text-[var(--chat-muted)]">
              Perlu analisis ulang: {gate.reasons.join(" · ")}
            </p>
          )}
        </div>
      )}

      <Section
        index="01"
        open={openSection === "01"}
        onToggle={() => toggleSection("01")}
        title="Profil bisnis"
        count={profileCount}
        hint="Identitas inti bisnis: nama, industri, model pendapatan, skala, produk/jasa, dan pelanggan yang dilayani."
      >
        <div className="divide-y divide-[var(--chat-line)]">
          <ProfileRow
            label="Nama"
            hint="Nama resmi atau nama dagang yang dikenal pelanggan."
            field={profile.business_name}
            onCommit={(f) => setProfile("business_name", f)}
          />
          <ProfileRow
            label="Industri"
            hint="Bidang usaha utama, misalnya F&B, ritel, jasa, manufaktur, atau pendidikan."
            field={profile.industry}
            onCommit={(f) => setProfile("industry", f)}
          />
          <ProfileRow
            label="Model"
            hint="Cara bisnis menghasilkan uang: penjualan produk, langganan, jasa per proyek, komisi, dan sebagainya."
            field={profile.business_model}
            onCommit={(f) => setProfile("business_model", f)}
          />
          <ProfileRow
            label="Skala"
            hint="Ukuran operasi saat ini: jumlah cabang, karyawan, pelanggan, atau omzet kasar."
            field={profile.business_scale}
            onCommit={(f) => setProfile("business_scale", f)}
          />
          <ProfileRow
            label="Produk / jasa"
            hint="Yang dijual ke pelanggan. Pisahkan beberapa item dengan koma."
            listField={profile.products_services}
            onCommit={(f) =>
              setProfile("products_services", {
                value: f.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                status: f.status,
                evidence: f.status === "confirmed" ? MANUAL_EVIDENCE : "",
              })
            }
          />
          <ProfileRow
            label="Pelanggan"
            hint="Siapa pembeli atau pengguna utama. Pisahkan beberapa segmen dengan koma."
            listField={profile.target_customers}
            onCommit={(f) =>
              setProfile("target_customers", {
                value: f.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                status: f.status,
                evidence: f.status === "confirmed" ? MANUAL_EVIDENCE : "",
              })
            }
          />
        </div>
      </Section>

      <Section
        index="02"
        open={openSection === "02"}
        onToggle={() => toggleSection("02")}
        title="Tantangan"
        count={filled((state ?? EMPTY_STATE).business_challenges)}
        hint="Hambatan operasional yang Anda sebutkan, beserta bagian proses yang paling terasa dampaknya."
      >
        <EditableList
          title="Tantangan"
          items={(state ?? EMPTY_STATE).business_challenges}
          empty="Belum ada masalah yang teridentifikasi."
          addLabel="Tambah tantangan"
          onChange={onChange && ((next) => patch((s) => void (s.business_challenges = next)))}
        />
      </Section>

      <Section
        index="03"
        open={openSection === "03"}
        onToggle={() => toggleSection("03")}
        title="Tujuan"
        count={filled((state ?? EMPTY_STATE).business_objectives)}
        hint="Hasil bisnis yang ingin dicapai, misalnya hemat waktu, naik omzet, atau mengurangi kesalahan manual."
      >
        <EditableList
          title="Tujuan"
          items={(state ?? EMPTY_STATE).business_objectives}
          empty="Belum ada target bisnis yang disebut."
          addLabel="Tambah tujuan"
          onChange={onChange && ((next) => patch((s) => void (s.business_objectives = next)))}
        />
      </Section>

      <Section
        index="04"
        open={openSection === "04"}
        onToggle={() => toggleSection("04")}
        title="Alur &amp; sistem"
        count={filled([
          ...(state ?? EMPTY_STATE).current_workflows,
          ...(state ?? EMPTY_STATE).existing_systems,
        ])}
        hint="Cara kerja saat ini dan alat yang dipakai: langkah proses, aplikasi, spreadsheet, atau komunikasi antar tim."
      >
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-[10.5px] uppercase tracking-wide text-[var(--chat-muted)]">
              Alur kerja
            </p>
            <EditableList
              title="Alur kerja"
              items={(state ?? EMPTY_STATE).current_workflows}
              empty="Belum ada info soal proses yang dipakai."
              addLabel="Tambah alur kerja"
              onChange={onChange && ((next) => patch((s) => void (s.current_workflows = next)))}
            />
          </div>
          <div>
            <p className="mb-1 text-[10.5px] uppercase tracking-wide text-[var(--chat-muted)]">
              Sistem &amp; alat
            </p>
            <EditableList
              title="Sistem"
              items={(state ?? EMPTY_STATE).existing_systems}
              empty="Belum ada sistem atau alat yang disebut."
              addLabel="Tambah sistem"
              onChange={onChange && ((next) => patch((s) => void (s.existing_systems = next)))}
            />
          </div>
        </div>
      </Section>

      <Section
        index="05"
        open={openSection === "05"}
        onToggle={() => toggleSection("05")}
        title="Peluang solusi"
        count={filled((state ?? EMPTY_STATE).technology_opportunities)}
        hint="Titik perbaikan yang layak diotomasi atau disederhanakan, dari masalah dan tujuan yang sudah jelas."
      >
        <OpportunityList
          items={(state ?? EMPTY_STATE).technology_opportunities}
          onChange={onChange && ((next) => patch((s) => void (s.technology_opportunities = next)))}
        />
      </Section>

      {state && state.recommendations.length > 0 && (
        <Section
          index="06"
          open={openSection === "06"}
          onToggle={() => toggleSection("06")}
          title="Rekomendasi"
          count={state.recommendations.length}
        >
          <div className="space-y-2">
            {state.recommendations.slice(0, 3).map((rec) => (
              <div key={rec.name} className="rounded-lg bg-[var(--chat-raised)]/60 p-2.5">
                <p className="text-[12.5px] font-medium text-[var(--chat-text)]/90">{rec.name}</p>
                {rec.problem && (
                  <p className="mt-0.5 text-[11.5px] leading-[1.5] text-[var(--chat-muted)]">
                    {rec.problem}
                  </p>
                )}
                {(rec.complexity || rec.cost_category || rec.priority) && (
                  <p className="mt-1 font-mono text-[10.5px] tabular-nums text-[var(--chat-muted)]">
                    {[
                      rec.complexity && `kompleksitas ${rec.complexity}`,
                      rec.cost_category && `biaya ${rec.cost_category}`,
                      rec.priority && `prioritas ${rec.priority}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {state && state.open_questions.length > 0 && (
        <Section
          index={state.recommendations.length > 0 ? "07" : "06"}
          open={openSection === (state.recommendations.length > 0 ? "07" : "06")}
          onToggle={() => toggleSection(state.recommendations.length > 0 ? "07" : "06")}
          title="Perlu dikonfirmasi"
          count={state.open_questions.length}
        >
          <ul className="space-y-1">
            {state.open_questions.slice(0, 5).map((q) => (
              <li key={q} className="text-[12px] leading-[1.5] text-[var(--chat-secondary)]">
                {q}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="border-t border-[var(--chat-line)] px-4 py-2.5 text-[12px] leading-[1.5] text-[var(--chat-muted)]">
        {onChange
          ? "Klik teks mana pun untuk mengoreksi. Perubahan ikut dibaca AI pada pesan berikutnya."
          : "Diperbarui dari kelengkapan informasi, bukan jumlah pesan."}
      </p>
    </div>
  );
}

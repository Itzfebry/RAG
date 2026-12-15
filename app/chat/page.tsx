"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  FileText,
  FolderClock,
  Loader2,
  LogOut,
  Paperclip,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import Markdown from "@/components/chat/markdown";
import { IconStrip } from "@/components/chat/IconTags";
import { AnimatedContent, BlurText } from "@/components/chat/react-bits";
import ClickSpark from "@/components/ClickSpark";
import LatticeLoader from "@/components/LatticeLoader";
import BriefPanel from "@/components/discovery/BriefPanel";
import BusinessIntelligencePanel from "@/components/discovery/BusinessIntelligencePanel";
import MyBriefsModal from "@/components/discovery/MyBriefsModal";
import OnboardingModal from "@/components/discovery/OnboardingModal";
import { aiStatus } from "@/lib/ai-status";
import { activeCommandsFromInput, suggestCommands } from "@/lib/chat-commands";
import { parseIconMarker } from "@/lib/chat-tags";
import { apiErrorMessage, SERVER_UNAVAILABLE_MESSAGE } from "@/lib/fetch-api";
import { revealCharCount } from "@/lib/reveal";
import type { DiscoveryConfig, DiscoveryContextResult, DiscoveryState } from "@/lib/api-types";

const Stars = dynamic(() => import("@/components/Stars"), { ssr: false });
const GhostFibers = dynamic(() => import("@/components/GhostFibers"), { ssr: false });

/* ── Konstanta & util ─────────────────────────────────────────────────── */

const MAX_HISTORY_MESSAGES = 20;
const SESSION_KEY = "itz_discovery_session";
const MESSAGES_KEY = "itz_discovery_messages";
const STATE_KEY = "itz_discovery_state";
const ONBOARDING_KEY = "itz_chat_onboarding_seen";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7dd3fc]/55";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  suggestions?: string[];
  /** Tahap pemrosesan dari backend (nama event internal, lihat lib/ai-status). */
  statusKey?: string;
  /** Jejak tahap yang sudah dilalui, urut kemunculan. */
  statusTrace?: string[];
}

const STARTER_CARDS = [
  {
    tag: "Operasional Cabang",
    accent: "from-violet-400/55 via-sky-300/45 to-transparent",
    prompt: "Saya punya tiga cabang laundry dan admin kewalahan menjawab pelanggan.",
  },
  {
    tag: "Otomasi Data",
    accent: "from-sky-300/55 via-indigo-400/45 to-transparent",
    prompt: "Toko online saya masih rekap pesanan manual di spreadsheet.",
  },
  {
    tag: "Audit Proses",
    accent: "from-emerald-300/50 via-violet-400/45 to-transparent",
    prompt: "Saya ingin tahu bagian operasional mana yang paling layak diotomasi.",
  },
  {
    tag: "Tim Lapangan",
    accent: "from-fuchsia-400/50 via-sky-300/45 to-transparent",
    prompt: "Butuh sistem untuk tim lapangan yang sering bekerja di luar kantor.",
  },
] as const;

/** Logo resmi ITZ — dibingkai kaca obsidian selaras landing page. */
function ITZMark({ size = 24, alt = "ITZ" }: { size?: number; alt?: string }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/[0.14] bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
      style={{ width: size, height: size }}
    >
      <Image
        src="/image/itz-logo.png"
        alt={alt}
        width={size}
        height={size}
        className="size-full object-contain"
      />
    </span>
  );
}

/** Indikator streaming: logo ITZ + LatticeLoader spektral + tahap aktif. */
function ITZStreaming({ trace }: { trace?: string[] }) {
  const key = trace?.length ? trace[trace.length - 1] : "REQUEST_RECEIVED";
  const s = aiStatus(key);
  return (
    <div className="space-y-2 py-1">
      <div className="flex flex-wrap items-center gap-2.5 text-[13.5px] font-medium text-[#7dd3fc]">
        <LatticeLoader
          status="working"
          label="Menyusun analisis"
          doneLabel="Selesai dalam"
          errorLabel="Gagal setelah"
          pattern="orbit"
          grid={3}
          shape="round"
          color="#7dd3fc"
          doneColor="#34d399"
          errorColor="#ef4444"
          cellSize={6}
          gap={2}
          fontSize={13}
          step={90}
          idleOpacity={0.18}
          glow={false}
          glowColor=""
          showTimer
          elapsed={undefined}
          style={undefined}
        />
      </div>
      {s.description && (
        <p className="text-[11.5px] tracking-[0.02em] text-white/45">{s.description}</p>
      )}
    </div>
  );
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `m-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Subset panel "Berkas kerja" untuk dikirim ke AI (tanpa rekomendasi/brief).

    Nilai di panel bisa panjang; payload dipangkas agar tidak menembus batas
    request dan prompt tetap fokus pada fakta bisnis. */
function discoveryStateForAI(state: DiscoveryState | null) {
  if (!state) return null;
  const text = (value: string) => value.slice(0, 180);
  const field = (f: { value: string; status: string; evidence?: string }) => ({
    value: text(f.value),
    status: f.status,
    evidence: text(f.evidence ?? ""),
  });
  const listField = (f: { value: string[]; status: string; evidence?: string }) => ({
    value: f.value.slice(0, 8).map(text),
    status: f.status,
    evidence: text(f.evidence ?? ""),
  });
  const items = (list: DiscoveryState["business_challenges"]) =>
    list.slice(0, 6).map((i) => ({
      value: text(i.value),
      status: i.status,
      evidence: text(i.evidence ?? ""),
    }));
  const profile = state.business_profile;
  const slots = state.slots
    ? Object.fromEntries(
      Object.entries(state.slots).map(([key, slot]) => [
        key,
        {
          key: slot.key,
          value: text(slot.value),
          status: slot.status,
          acknowledged_unknown: slot.acknowledged_unknown,
        },
      ]),
    )
    : undefined;

  return {
    business_profile: {
      business_name: field(profile.business_name),
      industry: field(profile.industry),
      business_model: field(profile.business_model),
      business_scale: field(profile.business_scale),
      products_services: listField(profile.products_services),
      target_customers: listField(profile.target_customers),
    },
    business_challenges: items(state.business_challenges),
    business_objectives: items(state.business_objectives),
    current_workflows: items(state.current_workflows),
    existing_systems: items(state.existing_systems),
    technology_opportunities: items(state.technology_opportunities),
    discovery_stage: state.discovery_stage,
    conversation_summary: state.conversation_summary?.slice(0, 1200) || undefined,
    slots,
  };
}

function readSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    // Backend mensyaratkan 8-64 karakter [A-Za-z0-9_-].
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const fresh =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_KEY, fresh);
    return fresh;
  } catch {
    return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/* ── Halaman ──────────────────────────────────────────────────────────── */

export default function DiscoveryPage() {
  const [sessionId, setSessionId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<DiscoveryConfig | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  const [myBriefsOpen, setMyBriefsOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [attachedDocs, setAttachedDocs] = useState<{ id: string; title: string }[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [discoveryState, setDiscoveryState] = useState<DiscoveryState | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightOpen, setInsightOpen] = useState(false);
  const [mobileCardOpen, setMobileCardOpen] = useState(false);
  const [starterOrder, setStarterOrder] = useState<number[]>(() => STARTER_CARDS.map((_, i) => i));
  const [starterPaused, setStarterPaused] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [commandIndex, setCommandIndex] = useState(0);
  const [commandMenuHidden, setCommandMenuHidden] = useState(false);

  const atBottomRef = useRef(true);
  const autoScrollRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const stateRef = useRef<DiscoveryState | null>(null);
  const turnCountRef = useRef(0);
  const extractedTurnRef = useRef(-1);
  const stateSyncSeqRef = useRef(0);

  /* Init: sesi + riwayat sesi browser. */
  useEffect(() => {
    const sid = readSessionId();
    setSessionId(sid);
    try {
      const raw = sessionStorage.getItem(MESSAGES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setMessages(parsed);
      }
    } catch {
      /* storage tidak wajib */
    }
  }, []);

  /* Warna chrome browser disamakan dengan kanvas obsidian landing (#05060a). */
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#05060a");
  }, []);

  const loadConfig = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/python/discovery/config?session_id=${encodeURIComponent(sid)}`);
      if (!res.ok) return;
      const data = (await res.json()) as DiscoveryConfig;
      setConfig(data);
      // State dari server dipakai bila state lokal belum ada (ganti perangkat / storage bersih).
      if (!stateRef.current && data.state) {
        setDiscoveryState(data.state);
        try {
          sessionStorage.setItem(`${STATE_KEY}:${sid}`, JSON.stringify(data.state));
        } catch {
          /* storage opsional */
        }
      }
    } catch {
      /* konfigurasi opsional: UI tetap jalan dengan nilai default */
    }
  }, []);

  useEffect(() => {
    void loadConfig(sessionId);
  }, [sessionId, loadConfig]);

  /* Persist ringan supaya refresh tidak menghapus percakapan. */
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      sessionStorage.setItem(MESSAGES_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      /* kuota storage penuh: abaikan */
    }
  }, [messages]);

  // Ref agar ekstraksi konteks membaca pesan terbaru tanpa dependency churn.
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    stateRef.current = discoveryState;
  }, [discoveryState]);

  /* State BI disimpan per sesi: pulih saat refresh, hapus saat sesi baru. */
  useEffect(() => {
    if (!sessionId) return;
    try {
      const raw = sessionStorage.getItem(`${STATE_KEY}:${sessionId}`);
      setDiscoveryState(raw ? (JSON.parse(raw) as DiscoveryState) : null);
    } catch {
      setDiscoveryState(null);
    }
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !discoveryState) return;
    try {
      sessionStorage.setItem(`${STATE_KEY}:${sessionId}`, JSON.stringify(discoveryState));
    } catch {
      /* kuota storage penuh: abaikan */
    }
  }, [discoveryState, sessionId]);

  /* Posisi scroll dipantau lewat ref agar tidak memicu render tiap event. */
  useEffect(() => {
    const el = document.scrollingElement;
    if (!el) return;
    const onScroll = () => {
      const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
      atBottomRef.current = bottom;
      setAtBottom(bottom);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /* Auto-scroll HANYA setelah user mengirim pesan, dan hanya bila ia masih di
     dasar. Riwayat yang dipulihkan saat load tidak boleh menggerakkan halaman. */
  useEffect(() => {
    if (!autoScrollRef.current || !atBottomRef.current) return;
    const el = document.scrollingElement;
    if (!el) return;
    // rAF: hindari memanggil smooth-scroll tiap token (jank saat streaming).
    const raf = requestAnimationFrame(() =>
      el.scrollTo({ top: el.scrollHeight, behavior: loading ? "auto" : "smooth" }),
    );
    return () => cancelAnimationFrame(raf);
  }, [messages, loading]);

  const scrollToBottom = () => {
    const el = document.scrollingElement;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    atBottomRef.current = true;
    setAtBottom(true);
  };

  /* Rekomendasi prompt tampilan awal: 4 kartu, isinya bertukar acak tiap 5 detik
     supaya terasa hidup. Dijeda saat hover/focus (WCAG 2.2.2) dan berhenti
     begitu chat dimulai. */
  useEffect(() => {
    if (messages.length > 0 || starterPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      setStarterOrder((prev) => {
        const a = Math.floor(Math.random() * prev.length);
        let b = Math.floor(Math.random() * prev.length);
        if (b === a) b = (b + 1) % prev.length;
        const next = [...prev];
        [next[a], next[b]] = [next[b], next[a]];
        return next;
      });
    }, 5000);
    return () => window.clearInterval(t);
  }, [messages.length, starterPaused]);

  const remaining = config?.remaining_turns;
  const maxTurns = config?.max_turns ?? 10;
  const authed = config?.authenticated ?? false;
  const profileName = config?.user?.display_name?.trim() || config?.user?.username || "";
  const profileInitials = profileName.slice(0, 2).toUpperCase() || "ITZ";
  const usedTurns =
    remaining === null || remaining === undefined ? null : Math.max(0, maxTurns - remaining);
  const outOfTurns = remaining !== null && remaining !== undefined && remaining <= 0;

  /* Pengenalan sekali jalan untuk pengunjung baru yang belum login. */
  useEffect(() => {
    if (!config || config.authenticated) return;
    try {
      if (localStorage.getItem(ONBOARDING_KEY) !== "1") {
        setOnboardingOpen(true);
      }
    } catch {
      /* storage tidak wajib */
    }
  }, [config]);

  const dismissOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      localStorage.setItem(ONBOARDING_KEY, "1");
    } catch {
      /* storage tidak wajib */
    }
  }, []);

  /* Login dari panel brief membawa user kembali ke sini. Buka panelnya lagi
     supaya hasil brief yang sudah dibuat (di sessionStorage) bisa diunduh. */
  useEffect(() => {
    if (!authed || !sessionId) return;
    try {
      if (sessionStorage.getItem("itz_resume_brief") !== "1") return;
      sessionStorage.removeItem("itz_resume_brief");
    } catch {
      return;
    }
    setBriefOpen(true);
  }, [authed, sessionId]);

  const history = useMemo(
    () =>
      messages
        .map((m) => ({
          role: m.role,
          // Penanda [[ikon: ...]] dibuang dari transkrip brief, bukan dari percakapan.
          content: m.role === "assistant" ? parseIconMarker(m.content).text : m.content,
        }))
        .filter((m) => m.content.trim()),
    [messages],
  );

  /* Saran lanjutan terakhir: tetap tampil saat balasan baru sedang disusun,
     jadi rekomendasi tidak hilang selama streaming. */
  const carriedSuggestions = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === "assistant" && m.suggestions?.length) return m.suggestions;
    }
    return [] as string[];
  }, [messages]);

  /* Balasan yang sedang ditulis: untuk caret streaming + menyembunyikan aksi. */
  const streamingId = useMemo(() => {
    if (revealingId) return revealingId;
    if (!loading) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages, loading, revealingId]);

  /* Slash command: saran saat mengetik "/..." + mode yang sedang aktif dari input. */
  const commandSuggestions = useMemo(() => suggestCommands(input), [input]);
  const activeCommands = useMemo(() => activeCommandsFromInput(input), [input]);
  const showCommands = commandSuggestions.length > 0 && !commandMenuHidden;
  const highlightedCommand =
    commandSuggestions[Math.min(commandIndex, commandSuggestions.length - 1)];

  /* Pilih saran: ganti token "/..." di awal dengan command penuh + spasi. */
  const pickCommand = useCallback((name: string) => {
    setInput((prev) => `/${name} ${prev.replace(/^\/[a-zA-Z]*\s*/, "")}`);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  /* Ekstraksi konteks bisnis: satu panggilan model, dipanggil berkala. */
  const extractContext = useCallback(async () => {
    if (!sessionId) return;
    const hist = messagesRef.current
      .filter((m) => m.content.trim())
      .map((m) => ({ role: m.role, content: m.content }))
      .slice(-20);
    if (hist.length < 2) return;
    setInsightLoading(true);
    try {
      const res = await fetch("/api/python/discovery/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, history: hist, previous: stateRef.current }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as DiscoveryContextResult;
      if (data?.state) setDiscoveryState(data.state);
    } catch {
      /* insight best-effort: percakapan tetap jalan */
    } finally {
      setInsightLoading(false);
    }
  }, [sessionId]);

  // Ekstraksi tiap giliran selesai supaya memori konteks selalu segar.
  // Satu panggilan model per pesan; `loading`/`revealingId` mencegah tumpang tindih.
  useEffect(() => {
    if (loading || revealingId || !sessionId) return;
    const turn = turnCountRef.current;
    if (turn === 0 || extractedTurnRef.current === turn) return;
    extractedTurnRef.current = turn;
    void extractContext();
  }, [loading, revealingId, sessionId, extractContext]);

  /* Edit manual panel: state langsung dipakai, lalu dihitung ulang server
     (slot & gerbang) tanpa memanggil model. */
  const syncManualState = useCallback(
    async (next: DiscoveryState) => {
      const seq = ++stateSyncSeqRef.current;
      try {
        const res = await fetch("/api/python/discovery/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sessionId, state: next }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as DiscoveryContextResult;
        // Abaikan balasan lama bila klien sudah mengedit lagi.
        if (data?.state && seq === stateSyncSeqRef.current) setDiscoveryState(data.state);
      } catch {
        /* best-effort: isian tetap tersimpan di client */
      }
    },
    [sessionId],
  );

  const handlePanelChange = useCallback(
    (next: DiscoveryState) => {
      setDiscoveryState(next);
      void syncManualState(next);
    },
    [syncManualState],
  );

  const handleUploadDoc = async (file: File) => {
    if (!authed || uploadingDoc) return;
    if (attachedDocs.length >= 3) {
      setError("Maksimal 3 dokumen terlampir sekaligus.");
      return;
    }
    setUploadingDoc(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/python/discovery/documents/extract", {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as {
        document?: { id?: string; title?: string };
        detail?: string;
      };
      if (!res.ok || !data.document?.id) {
        throw new Error(data.detail || "Gagal mengunggah dokumen.");
      }
      setAttachedDocs((prev) => [
        ...prev,
        { id: String(data.document!.id), title: String(data.document!.title || file.name) },
      ]);
    } catch (e) {
      setError(apiErrorMessage(e, "Gagal mengunggah dokumen."));
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  /* ── Kirim pesan (SSE) ─────────────────────────────────────────────── */

  const send = async (raw?: string, baseOverride?: Message[]) => {
    const text = (raw ?? input).trim();
    if (!text || loading) return;
    if (outOfTurns) {
      setError("Sesi discovery ini sudah mencapai batas pesan. Mulai sesi baru untuk melanjutkan.");
      return;
    }

    turnCountRef.current += 1;
    autoScrollRef.current = true;
    atBottomRef.current = true;
    setAtBottom(true);
    setError(null);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    const userMsg: Message = { id: newId(), role: "user", content: text };
    const assistantMsg: Message = {
      id: newId(),
      role: "assistant",
      content: "",
      statusKey: "REQUEST_RECEIVED",
      statusTrace: ["REQUEST_RECEIVED"],
    };
    const base = [...(baseOverride ?? messages), userMsg];
    setMessages([...base, assistantMsg]);
    setLoading(true);
    setRevealingId(assistantMsg.id);

    const controller = new AbortController();
    abortRef.current = controller;

    const patchAssistant = (patch: Partial<Message>) =>
      setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? { ...m, ...patch } : m)));
    const pushStatus = (key: string) =>
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsg.id
            ? {
              ...m,
              statusKey: key,
              statusTrace: m.statusTrace?.includes(key)
                ? m.statusTrace
                : [...(m.statusTrace ?? []), key],
            }
            : m,
        ),
      );

    /* Ungkap teks bertahap: backend kadang mengirim seluruh jawaban sekaligus,
       jadi tampilan diketik sendiri agar terasa mengalir (min ~2 detik). */
    const reveal = { full: "", shown: 0, done: false, raf: 0, start: 0 };
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = () => {
      reveal.raf = 0;
      const now = performance.now();
      if (!reveal.start) reveal.start = now;
      const total = reveal.full.length;
      const target = reduceMotion ? total : revealCharCount(total, now - reveal.start);
      if (target > reveal.shown) {
        reveal.shown = target;
        patchAssistant({ content: reveal.full.slice(0, target) });
      }
      if (!(reveal.done && reveal.shown >= total)) {
        reveal.raf = requestAnimationFrame(step);
      } else {
        setRevealingId((cur) => (cur === assistantMsg.id ? null : cur));
      }
    };
    const pushContent = (chunk: string) => {
      reveal.full += chunk;
      if (!reveal.start && parseIconMarker(reveal.full).text.trim().length > 0) {
        reveal.start = performance.now();
      }
      if (!reveal.raf) reveal.raf = requestAnimationFrame(step);
    };

    try {
      const res = await fetch("/api/python/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          history: base
            .slice(0, -1)
            .slice(-MAX_HISTORY_MESSAGES)
            .map((m) => ({ role: m.role, content: m.content })),
          mode: "discovery",
          session_id: sessionId,
          discovery_state: discoveryStateForAI(discoveryState),
          document_ids: attachedDocs.length > 0 ? attachedDocs.map((d) => d.id) : undefined,
        }),
      });

      if (!res.ok) {
        let detail = "";
        try {
          const j = await res.json();
          detail = (j.detail || j.message || "") as string;
        } catch {
          /* body bukan JSON (mis. proxy gagal): pakai pesan ramah */
        }
        throw new Error(
          detail ||
          (res.status >= 500 ? SERVER_UNAVAILABLE_MESSAGE : `Permintaan gagal (${res.status}).`),
        );
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("Koneksi streaming tidak tersedia.");
      const decoder = new TextDecoder();
      let buf = "";

      const handleFrame = (line: string) => {
        if (!line.startsWith("data: ")) return false;
        const s = line.slice(6).trim();
        if (s === "[DONE]") return true;
        try {
          const p = JSON.parse(s);
          if (typeof p.status === "string" && p.status) pushStatus(p.status);
          if (Array.isArray(p.suggestions) && p.suggestions.length)
            patchAssistant({ suggestions: p.suggestions as string[] });
          if (typeof p.content === "string" && p.content) pushContent(p.content);
          if (p.error) setError(String(p.error));
        } catch {
          /* frame tidak lengkap: diabaikan, akan diulang di buffer berikut */
        }
        return false;
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (handleFrame(line)) return;
        }
      }
      if (buf && handleFrame(buf)) return;
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError(apiErrorMessage(e, "Gagal mengirim pesan. Coba lagi."));
        patchAssistant({ content: "" });
      }
    } finally {
      reveal.done = true;
      abortRef.current = null;
      setLoading(false);
      // Bila tidak ada teks sama sekali, tidak ada animasi yang berjalan untuk
      // membersihkan status reveal.
      if (!reveal.full) setRevealingId((cur) => (cur === assistantMsg.id ? null : cur));
      // Buang balon asisten kosong hanya bila tidak ada teks sama sekali.
      // Teks yang masih dianimasikan (belum tampil) tetap disimpan.
      setMessages((prev) =>
        prev.filter((m) => !(m.id === assistantMsg.id && !m.content && !reveal.full)),
      );
      void loadConfig(sessionId);
    }
  };

  const reset = () => {
    abortRef.current?.abort();
    setMessages([]);
    setError(null);
    setRevealingId(null);
    autoScrollRef.current = false;
    atBottomRef.current = true;
    turnCountRef.current = 0;
    extractedTurnRef.current = -1;
    setDiscoveryState(null);
    try {
      sessionStorage.removeItem(MESSAGES_KEY);
      if (sessionId) sessionStorage.removeItem(`${STATE_KEY}:${sessionId}`);
      const fresh =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(SESSION_KEY, fresh);
      setSessionId(fresh);
    } catch {
      setSessionId(newId());
    }
  };

  /* Logout lalu muat ulang: riwayat tetap ada di sessionStorage, status login
     dibaca ulang dari backend sebagai tamu. */
  const signOut = async () => {
    try {
      await fetch("/api/python/user/logout", { method: "POST", credentials: "include" });
    } catch {
      /* cookie tetap akan kedaluwarsa sendiri */
    }
    window.location.assign("/chat");
  };

  /* ── Aksi balasan ──────────────────────────────────────────────────── */

  const stop = () => abortRef.current?.abort();

  /* ── Render ────────────────────────────────────────────────────────── */

  const canBrief = history.some((m) => m.role === "assistant" && m.content.trim().length > 0);
  const isWelcome = messages.length === 0;

  return (
    <div
      className="chat-field obsidian-field relative isolate min-h-dvh overflow-x-clip font-sans text-[#f7f8f8]"
      data-theme="dark"
      style={{ fontFeatureSettings: '"cv01", "ss03"' }}
    >
      {/* Latar atmosferik identik dengan Landing Page: orb spektral + bintang + GhostFibers saat welcome */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-20 overflow-hidden bg-[#05060a]"
      >
        <div
          className="absolute left-1/2 top-[38%] h-[68vmax] w-[68vmax] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35"
          style={{
            background:
              "radial-gradient(circle, rgba(139,92,246,0.34) 0%, rgba(79,70,229,0.15) 38%, transparent 68%)",
          }}
        />
        <div
          className="absolute right-[-10%] top-[-8%] h-[42vmax] w-[42vmax] rounded-full opacity-25"
          style={{
            background: "radial-gradient(circle, rgba(125,211,252,0.22) 0%, transparent 66%)",
          }}
        />
      </div>

      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 opacity-45">
        <Stars />
      </div>

      {/* Serat cahaya hero landing: aktif lembut di layar pembuka, otomatis dijeda saat chat berjalan */}
      <div
        aria-hidden
        className={`pointer-events-none fixed inset-0 -z-10 transition-opacity duration-700 ${isWelcome ? "opacity-55" : "opacity-15"
          }`}
      >
        <GhostFibers
          glowColor="#8b5cf6"
          secondaryColor="#4f46e5"
          lineColor="#cbd5e1"
          gradient="depth"
          fiberStyle="lines"
          speed={0.25}
          twist={1.1}
          thickness={1}
          threads={24}
          glow={0.6}
          brightness={0.9}
          vignette={0.5}
          particles={0}
          sparkle={0}
          mouseInteraction={isWelcome}
          hoverEffect="part"
          pulseOnClick={false}
          paused={!isWelcome}
        />
        <div className="hero-vignette absolute inset-0 opacity-80" />
      </div>

      <ClickSpark />

      {/* Nav kapsul kaca mengambang — identik dengan header Landing Page */}
      <header className="sticky top-3 z-40 px-3 sm:px-5 md:top-4 md:px-8">
        <nav className="g-flat g-float relative mx-auto flex h-[56px] w-full max-w-[1380px] items-center justify-between gap-3 rounded-full px-4 md:h-[60px] md:px-6">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-8 bottom-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-35"
          />

          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className={`group inline-flex items-center gap-2.5 rounded-full py-1 pr-2 text-[15px] font-semibold tracking-tight text-white transition-opacity hover:opacity-90 ${FOCUS}`}
            >
              <span className="inline-flex size-7 items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] text-white/70 transition-colors group-hover:border-white/25 group-hover:text-white">
                <ArrowLeft className="size-3.5" />
              </span>
              <span>ITZ AI</span>
            </Link>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-[11px] tabular-nums text-white/45 md:inline">
              {usedTurns === null ? `${maxTurns} pesan / sesi` : `${usedTurns}/${maxTurns} pesan`}
            </span>

            <button
              type="button"
              onClick={reset}
              title="Mulai sesi baru"
              aria-label="Mulai sesi baru"
              className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-white/65 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white ${FOCUS}`}
            >
              <RotateCcw className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => setBriefOpen(true)}
              disabled={!canBrief}
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-all disabled:cursor-not-allowed ${canBrief
                ? "bg-[#7dd3fc] text-[#05060a] shadow-[0_6px_22px_-6px_rgba(125,211,252,0.65)] hover:scale-[1.03]"
                : "border border-white/[0.1] bg-white/[0.04] text-white/35"
                } ${FOCUS}`}
            >
              <FileText className="size-3.5" />
              <span>Brief</span>
            </button>

            {authed ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMyBriefsOpen(true)}
                  title="Lihat riwayat & status brief proyek Anda"
                  className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.03] px-3 text-[12.5px] font-medium text-white/80 transition-colors hover:border-white/30 hover:bg-white/[0.07] hover:text-white ${FOCUS}`}
                >
                  <FolderClock className="size-3.5 text-[#7dd3fc]" />
                  <span className="hidden sm:inline">Brief Saya</span>
                </button>
                <span
                  title={config?.user?.email || profileName}
                  className="flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] py-1 pl-1 pr-3"
                >
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#7dd3fc]/20 text-[10px] font-semibold text-[#bae6fd]"
                  >
                    {profileInitials}
                  </span>
                  <span className="hidden max-w-[120px] truncate text-[12px] font-medium text-white/90 lg:inline">
                    {profileName}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  title="Keluar"
                  aria-label="Keluar dari akun"
                  className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-white/60 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white ${FOCUS}`}
                >
                  <LogOut className="size-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                title="Masuk untuk sesi lebih panjang, lampiran dokumen, dan riwayat brief"
                className={`inline-flex h-9 items-center rounded-full border border-white/[0.12] bg-white/[0.03] px-3.5 text-[13px] font-medium text-white/80 transition-colors hover:border-white/30 hover:bg-white/[0.07] hover:text-white ${FOCUS}`}
              >
                Masuk
              </Link>
            )}
          </div>
        </nav>
      </header>

      <div className="relative z-10 mx-auto grid max-w-[1380px] gap-6 px-4 pb-8 pt-6 sm:px-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_348px] xl:gap-10">
        {/* Kolom percakapan */}
        <main className="mx-auto flex min-h-[calc(100dvh-7.25rem)] w-full max-w-[820px] min-w-0 flex-col">
          {isWelcome ? (
            <section className="my-auto w-full py-8 md:py-12">
              <div className="min-w-0">
                <h1 className="font-heading text-[clamp(2rem,4.4vw,3.5rem)] font-medium leading-[1.03] tracking-[-0.045em] text-white">
                  <BlurText text="Ceritakan bisnis Anda, kami petakan solusinya." />
                </h1>

                <div className="mt-10">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {starterOrder.map((starterIndex, slot) => {
                      const card = STARTER_CARDS[starterIndex];
                      return (
                        <AnimatedContent
                          key={`${slot}:${starterIndex}`}
                          className="h-full"
                          delay={slot * 0.05}
                          y={16}
                          duration={0.55}
                        >
                          <button
                            type="button"
                            onClick={() => void send(card.prompt)}
                            onMouseEnter={() => setStarterPaused(true)}
                            onMouseLeave={() => setStarterPaused(false)}
                            onFocus={() => setStarterPaused(true)}
                            onBlur={() => setStarterPaused(false)}
                            className={`group relative flex h-full min-h-[116px] w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] border border-white/[0.09] bg-[#0a0d16]/85 p-4.5 text-left backdrop-blur-md transition-[transform,border-color,background-color] duration-300 ease-out hover:-translate-y-0.5 hover:border-white/25 hover:bg-[#0e121f]/95 ${FOCUS}`}
                          >
                            <span
                              aria-hidden
                              className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r ${card.accent} opacity-0 transition-opacity duration-300 group-hover:opacity-100`}
                            />
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-[10.5px] uppercase tracking-[0.16em] text-white/40 transition-colors group-hover:text-[#7dd3fc]">
                                <span>{card.tag}</span>
                              </span>
                            </div>
                            <span className="mt-3 text-[13.5px] leading-[1.55] text-white/75 transition-colors group-hover:text-white">
                              {card.prompt}
                            </span>
                          </button>
                        </AnimatedContent>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <div className="space-y-6 pt-2">
              {messages.map((m) => {
                if (m.role === "user") {
                  return (
                    <AnimatedContent key={m.id} className="flex justify-end" y={10} duration={0.32}>
                      <div className="max-w-[85%] rounded-[22px] rounded-br-md border border-sky-300/20 bg-gradient-to-br from-sky-400/[0.13] via-violet-500/[0.09] to-white/[0.04] px-4.5 py-3 text-[14.5px] leading-[1.6] text-white shadow-[0_14px_34px_-16px_rgba(0,0,0,0.85)] backdrop-blur-md">
                        {m.content}
                      </div>
                    </AnimatedContent>
                  );
                }
                const { keys, text } = parseIconMarker(m.content);
                const hasText = text.trim().length > 0;
                return (
                  <AnimatedContent
                    key={m.id}
                    className="relative overflow-hidden rounded-[24px] border border-white/[0.08] bg-[#0a0d16]/82 p-5 shadow-[0_22px_54px_-28px_rgba(0,0,0,0.9)] backdrop-blur-xl md:p-6"
                    y={14}
                    duration={0.42}
                    aria-busy={m.id === streamingId}
                  >
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/35 to-transparent"
                    />
                    <div className="mb-3 flex items-center gap-2.5">
                      <ITZMark size={24} />
                      <span className="text-[13px] font-medium text-white">ITZ AI</span>
                    </div>
                    <IconStrip keys={keys} />
                    {hasText ? (
                      <div
                        className="prose-itz text-[15px] leading-[1.72] text-[var(--chat-secondary)]"
                        data-streaming={m.id === streamingId ? "true" : undefined}
                      >
                        <Markdown>{text}</Markdown>
                      </div>
                    ) : m.id === streamingId || loading ? (
                      <ITZStreaming trace={m.statusTrace} />
                    ) : null}
                  </AnimatedContent>
                );
              })}

              <div role="status" aria-live="polite" className="sr-only">
                {loading ? "ITZ AI sedang menyusun jawaban." : ""}
              </div>

              {carriedSuggestions.length > 0 && (
                <AnimatedContent
                  key={carriedSuggestions.join("|")}
                  className="pt-1"
                  y={10}
                  duration={0.35}
                >
                  <div className="flex flex-wrap gap-2">
                    {carriedSuggestions.slice(0, 3).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void send(s)}
                        disabled={loading}
                        className={`group inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.11] bg-[#0a0d16]/85 px-4 py-2 text-left text-[12.5px] leading-[1.4] text-white/75 backdrop-blur-md transition-all hover:border-[#7dd3fc]/45 hover:bg-[#7dd3fc]/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS}`}
                      >
                        <span>{s}</span>
                      </button>
                    ))}
                  </div>
                </AnimatedContent>
              )}

              {(discoveryState?.gate?.ready ||
                messages.filter((m) => m.role === "user").length >= 5) &&
                !loading &&
                !outOfTurns && (
                <AnimatedContent
                  className="relative overflow-hidden rounded-[24px] border border-sky-300/25 bg-gradient-to-r from-sky-400/[0.1] via-violet-500/[0.07] to-[#0a0d16]/90 p-5 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]"
                  y={12}
                  duration={0.4}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/60 to-transparent"
                  />
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-[14px] leading-[1.6] text-white/85">
                        {discoveryState?.gate?.ready
                          ? "Informasi inti sudah cukup jelas. Rangkum percakapan ini menjadi dokumen brief proyek untuk ditindaklanjuti tim ITZ AI."
                          : "Belum semua informasi terkumpul, tetapi Anda sudah bisa membuat brief proyek sekarang. Bagian yang belum diketahui akan ditandai agar tim ITZ AI menanyakannya saat menghubungi Anda."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBriefOpen(true)}
                      className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#7dd3fc] px-4.5 text-[13px] font-semibold text-[#05060a] shadow-[0_8px_24px_-8px_rgba(125,211,252,0.7)] transition-transform hover:scale-[1.03] ${FOCUS}`}
                    >
                      <FileText className="size-4" />
                      Buat brief proyek
                    </button>
                  </div>
                </AnimatedContent>
              )}
            </div>
          )}

          {/* Kartu Berkas Kerja di layar kecil (di bawah percakapan, bisa dibuka-tutup) */}
          <div data-mobile-card className="mt-8 scroll-mt-20 lg:hidden">
            <button
              type="button"
              onClick={() => {
                const next = !mobileCardOpen;
                setMobileCardOpen(next);
                if (next) {
                  requestAnimationFrame(() =>
                    document
                      .querySelector("[data-mobile-card]")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" }),
                  );
                }
              }}
              aria-expanded={mobileCardOpen}
              className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-[20px] border border-white/[0.1] bg-[#0a0d16]/85 px-4 py-3.5 text-left backdrop-blur-md transition-colors hover:border-white/20 ${FOCUS}`}
            >
              <span className="flex items-center gap-2.5">
                <span className="text-[11px] uppercase tracking-[0.18em] text-white/85">
                  Berkas Kerja
                </span>
                {insightLoading && (
                  <Loader2 className="size-3.5 animate-spin text-[#7dd3fc]" aria-hidden />
                )}
              </span>
              <span className="flex items-center gap-1 text-[12px] text-white/50">
                {mobileCardOpen ? "Tutup" : "Lihat detail"}
                <ChevronDown
                  className={`size-4 transition-transform ${mobileCardOpen ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </span>
            </button>
            {mobileCardOpen && (
              <AnimatedContent className="mt-2.5" y={-8} duration={0.3}>
                <BusinessIntelligencePanel
                  state={discoveryState}
                  loading={insightLoading}
                  onChange={handlePanelChange}
                />
              </AnimatedContent>
            )}
          </div>

          {/* Composer kapsul kaca obsidian: menempel di bawah kolom percakapan */}
          <div className="sticky bottom-0 z-20 mt-auto bg-gradient-to-t from-[#05060a] via-[#05060a]/90 to-transparent pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-5">
            {!atBottom && messages.length > 0 && (
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label="Ke pesan terbaru"
                className={`absolute -top-9 left-1/2 inline-flex size-9 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-white/[0.14] bg-[#0e121f]/95 text-white/75 shadow-[0_12px_28px_-8px_rgba(0,0,0,0.9)] backdrop-blur-md transition-colors hover:border-white/30 hover:text-white ${FOCUS}`}
              >
                <ChevronDown className="size-4" aria-hidden />
              </button>
            )}

            <div>
              {/* Toolbar mobile */}
              <div className="mb-2.5 flex gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => setInsightOpen(true)}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0a0d16]/85 px-3.5 text-[12px] font-medium text-white/75 backdrop-blur-md transition-colors hover:border-white/25 hover:text-white ${FOCUS}`}
                >
                  Insight Bisnis
                </button>
                {outOfTurns && (
                  <button
                    type="button"
                    onClick={reset}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0a0d16]/85 px-3.5 text-[12px] font-medium text-white/75 backdrop-blur-md transition-colors hover:border-white/25 hover:text-white ${FOCUS}`}
                  >
                    <RotateCcw className="size-3.5" />
                    Sesi baru
                  </button>
                )}
              </div>

              {error && (
                <p className="mb-2.5 rounded-2xl border border-[var(--chat-danger-line)] bg-[var(--chat-danger-bg)] px-4 py-2.5 text-[12.5px] text-[var(--chat-danger)] backdrop-blur-md">
                  {error}
                </p>
              )}

              {showCommands && (
                <ul
                  role="listbox"
                  aria-label="Saran command"
                  className="mb-2 max-h-56 overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0c101b]/95 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.95)] backdrop-blur-xl"
                >
                  {commandSuggestions.map((c, i) => (
                    <li key={c.name}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={i === commandIndex}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          pickCommand(c.name);
                        }}
                        onMouseEnter={() => setCommandIndex(i)}
                        className={`flex w-full cursor-pointer items-baseline gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${i === commandIndex ? "bg-white/[0.08]" : "hover:bg-white/[0.05]"
                          } ${FOCUS}`}
                      >
                        <span className="text-[12.5px] text-[#7dd3fc]">/{c.name}</span>
                        <span className="truncate text-[12px] text-white/55">{c.purpose}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {activeCommands.length > 0 && (
                <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] text-white/45">
                  <span className="uppercase tracking-[0.12em]">Mode aktif:</span>
                  {activeCommands.map((name) => (
                    <span
                      key={name}
                      className="rounded-full border border-sky-300/30 bg-sky-400/10 px-2.5 py-0.5 text-[11px] text-[#bae6fd]"
                    >
                      /{name}
                    </span>
                  ))}
                </p>
              )}

              {attachedDocs.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {attachedDocs.map((doc) => (
                    <span
                      key={doc.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/30 bg-sky-400/10 px-2.5 py-1 text-[11.5px] text-[#bae6fd]"
                    >
                      <FileText className="size-3 shrink-0" />
                      <span className="max-w-[180px] truncate">{doc.title}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedDocs((prev) => prev.filter((d) => d.id !== doc.id))
                        }
                        aria-label={`Lepas ${doc.title}`}
                        className="rounded-full p-0.5 hover:bg-white/15"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative flex items-end gap-2.5 overflow-hidden rounded-[26px] border border-white/[0.12] bg-[#0b0f19]/92 p-2.5 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.95)] backdrop-blur-xl transition-all duration-300 focus-within:border-sky-300/35 focus-within:shadow-[0_24px_70px_-20px_rgba(0,0,0,0.95),0_0_40px_-14px_rgba(125,211,252,0.28)]">
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
                />
                {authed ? (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.txt,.md,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadDoc(f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={loading || uploadingDoc}
                      title="Lampirkan dokumen bisnis (PDF, CSV, TXT, MD — maks 2 MB)"
                      aria-label="Lampirkan dokumen bisnis"
                      className={`inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-white/65 transition-colors hover:border-sky-300/40 hover:text-white disabled:opacity-40 ${FOCUS}`}
                    >
                      {uploadingDoc ? (
                        <Loader2 className="size-4 animate-spin text-[#7dd3fc]" />
                      ) : (
                        <Paperclip className="size-4" />
                      )}
                    </button>
                  </>
                ) : (
                  <Link
                    href="/login"
                    title="Masuk untuk melampirkan SOP, katalog, atau PDF/CSV bisnis Anda"
                    aria-label="Masuk untuk melampirkan dokumen"
                    className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.02] text-white/40 transition-colors hover:border-white/25 hover:text-white/80 ${FOCUS}`}
                  >
                    <Paperclip className="size-4" />
                  </Link>
                )}
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setCommandIndex(0);
                    setCommandMenuHidden(false);
                    const el = e.currentTarget;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
                  }}
                  onKeyDown={(e) => {
                    if (showCommands) {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setCommandIndex((i) => (i + 1) % commandSuggestions.length);
                        return;
                      }
                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setCommandIndex(
                          (i) => (i - 1 + commandSuggestions.length) % commandSuggestions.length,
                        );
                        return;
                      }
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setCommandMenuHidden(true);
                        return;
                      }
                      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
                        if (highlightedCommand) {
                          e.preventDefault();
                          pickCommand(highlightedCommand.name);
                          return;
                        }
                      }
                    }
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  rows={1}
                  placeholder={
                    outOfTurns
                      ? "Batas sesi tercapai. Mulai sesi baru untuk melanjutkan"
                      : "Ceritakan proses bisnis atau ketik / untuk command…"
                  }
                  disabled={outOfTurns}
                  className="max-h-[160px] min-h-[42px] flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-[1.55] text-white placeholder:text-white/35 focus:outline-none disabled:cursor-not-allowed"
                />
                {loading ? (
                  <button
                    type="button"
                    onClick={stop}
                    aria-label="Hentikan jawaban"
                    className={`inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-400/30 bg-rose-500/15 text-rose-200 transition-colors hover:bg-rose-500/25 ${FOCUS}`}
                  >
                    <Square className="size-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void send()}
                    disabled={!input.trim() || outOfTurns}
                    aria-label="Kirim"
                    className={`inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#05060a] shadow-[0_6px_20px_-4px_rgba(255,255,255,0.45)] transition-all hover:scale-[1.05] hover:bg-[#7dd3fc] disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-white/25 disabled:shadow-none ${FOCUS}`}
                  >
                    <ArrowUp className="size-4" strokeWidth={2.2} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </main>

        {/* Sidebar desktop: Berkas Kerja mengambang selaras kaca obsidian */}
        <aside className="sticky top-[88px] hidden max-h-[calc(100dvh-6.75rem)] w-full self-start overflow-y-auto lg:block">
          <BusinessIntelligencePanel
            state={discoveryState}
            loading={insightLoading}
            onChange={handlePanelChange}
          />
        </aside>
      </div>

      {/* Drawer insight bisnis di layar kecil */}
      {insightOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Tutup insight"
            onClick={() => setInsightOpen(false)}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />
          <div className="absolute inset-y-0 right-0 flex w-[min(368px,92vw)] flex-col border-l border-white/[0.1] bg-[#070910]/95 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
              <span className="inline-flex items-center text-[11px] uppercase tracking-[0.18em] text-white/85">
                Insight Bisnis
              </span>
              <button
                type="button"
                onClick={() => setInsightOpen(false)}
                aria-label="Tutup"
                className={`rounded-full p-1.5 text-white/50 transition-colors hover:bg-white/[0.08] hover:text-white ${FOCUS}`}
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <BusinessIntelligencePanel
                state={discoveryState}
                loading={insightLoading}
                onChange={handlePanelChange}
              />
            </div>
          </div>
        </div>
      )}

      <BriefPanel
        open={briefOpen}
        onClose={() => setBriefOpen(false)}
        sessionId={sessionId}
        history={history}
        authenticated={authed}
        unknownSlots={discoveryState?.gate?.missing ?? []}
        needsConfirmationSlots={discoveryState?.gate?.needs_confirmation ?? []}
        defaultName={config?.user?.display_name || config?.user?.username || ""}
        defaultEmail={config?.user?.email || ""}
      />

      <MyBriefsModal open={myBriefsOpen} onClose={() => setMyBriefsOpen(false)} />
      <OnboardingModal open={onboardingOpen} onDismiss={dismissOnboarding} />
    </div>
  );
}

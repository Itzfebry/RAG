"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUp,
  ChevronDown,
  Compass,
  FileText,
  Loader2,
  LogOut,
  Moon,
  RotateCcw,
  Square,
  Sun,
  X,
} from "lucide-react";
import Markdown from "@/components/chat/markdown";
import { IconStrip } from "@/components/chat/IconTags";
import { AnimatedContent, AuroraBackground, BlurText, DotGrid } from "@/components/chat/react-bits";
import BriefPanel from "@/components/discovery/BriefPanel";
import BusinessIntelligencePanel from "@/components/discovery/BusinessIntelligencePanel";
import { aiStatus } from "@/lib/ai-status";
import { activeCommandsFromInput, suggestCommands } from "@/lib/chat-commands";
import { parseIconMarker } from "@/lib/chat-tags";
import { apiErrorMessage, SERVER_UNAVAILABLE_MESSAGE } from "@/lib/fetch-api";
import { revealCharCount } from "@/lib/reveal";
import type { DiscoveryConfig, DiscoveryContextResult, DiscoveryState } from "@/lib/api-types";

/* ── Konstanta & util ─────────────────────────────────────────────────── */

const MAX_HISTORY_MESSAGES = 20;
const SESSION_KEY = "itz_discovery_session";
const MESSAGES_KEY = "itz_discovery_messages";
const STATE_KEY = "itz_discovery_state";
const THEME_KEY = "itz_chat_theme";
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-accent)]/45";

type Theme = "light" | "dark";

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

const STARTERS = [
  "Saya punya tiga cabang laundry dan admin kewalahan menjawab pelanggan.",
  "Toko online saya masih rekap pesanan manual di spreadsheet.",
  "Saya ingin tahu bagian operasional mana yang paling layak diotomasi.",
  "Butuh sistem untuk tim lapangan yang sering bekerja di luar kantor.",
];

/** Logo resmi ITZ — aset yang sama dengan favicon, tanpa aksen oranye. */
function ITZMark({ size = 24, alt = "ITZ" }: { size?: number; alt?: string }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-[var(--chat-line)]"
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

/** Indikator streaming: logo ITZ + titik berdenyut + tahap aktif. */
function ITZStreaming({ trace }: { trace?: string[] }) {
  const key = trace?.length ? trace[trace.length - 1] : "REQUEST_RECEIVED";
  const s = aiStatus(key);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--chat-secondary)]">
        <ITZMark size={20} alt="" />
        <span>ITZ AI</span>
        <span className="flex items-center gap-1" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="itz-dot size-1.5 rounded-full bg-[var(--chat-accent)]/70"
              style={{ animationDelay: `${i * 160}ms` }}
            />
          ))}
        </span>
        <span className="sr-only">sedang menyusun jawaban</span>
      </div>
      {s.description && (
        <p className="text-[12.5px] leading-[1.5] text-[var(--chat-muted)]">{s.description}</p>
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
  const [discoveryState, setDiscoveryState] = useState<DiscoveryState | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightOpen, setInsightOpen] = useState(false);
  const [mobileCardOpen, setMobileCardOpen] = useState(false);
  const [starterOrder, setStarterOrder] = useState<number[]>(() => STARTERS.map((_, i) => i));
  const [starterPaused, setStarterPaused] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [theme, setTheme] = useState<Theme>("light");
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

  /* Tema: pakai pilihan tersimpan; jika belum ada, ikuti preferensi sistem. */
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setTheme(saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light");
    } catch {
      /* localStorage tidak wajib */
    }
  }, []);

  /* Warna chrome browser ikut tema supaya tidak ada kontras kasar. */
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#262624" : "#faf9f5");
  }, [theme]);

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

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        /* localStorage tidak wajib */
      }
      return next;
    });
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

  return (
    <div className="chat-field min-h-dvh overflow-x-clip font-sans" data-theme={theme}>
      <AuroraBackground />
      <header className="sticky top-0 z-30 border-b border-[var(--chat-line)] bg-[var(--chat-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1120px] items-center gap-3 px-5 sm:px-6">
          <Link href="/" className="text-[15px] font-medium tracking-tight text-[var(--chat-text)]">
            ITZ AI
          </Link>
          <span className="hidden items-center gap-3 text-[12px] text-[var(--chat-muted)] sm:flex">
            <span className="h-3.5 w-px bg-[var(--chat-line)]" aria-hidden />
            Konsultasi
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="hidden font-mono text-[12px] tabular-nums text-[var(--chat-muted)] sm:inline">
              {usedTurns === null ? `${maxTurns} pesan / sesi` : `${usedTurns}/${maxTurns} pesan`}
            </span>
            <span className="hidden h-3.5 w-px bg-[var(--chat-line)] sm:block" aria-hidden />
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Tema terang" : "Tema gelap"}
              aria-label={theme === "dark" ? "Ganti ke tema terang" : "Ganti ke tema gelap"}
              aria-pressed={theme === "dark"}
              className={`inline-flex size-8 items-center justify-center rounded-lg text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] ${FOCUS}`}
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <button
              type="button"
              onClick={reset}
              title="Mulai sesi baru"
              aria-label="Mulai sesi baru"
              className={`inline-flex size-8 items-center justify-center rounded-lg text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] ${FOCUS}`}
            >
              <RotateCcw className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setBriefOpen(true)}
              disabled={!canBrief}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--chat-text)] px-3.5 text-[13px] font-medium text-[var(--chat-bg)] transition-colors hover:opacity-90 disabled:opacity-40 ${FOCUS}`}
            >
              <FileText className="size-4" />
              Brief
            </button>
            {authed ? (
              <div className="ml-1 flex items-center gap-1">
                <span
                  title={config?.user?.email || profileName}
                  className="flex items-center gap-2 rounded-full border border-[var(--chat-line)] bg-[var(--chat-card)] py-1 pl-1 pr-2.5"
                >
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--chat-accent)]/15 text-[10px] font-semibold text-[var(--chat-accent-ink)]"
                  >
                    {profileInitials}
                  </span>
                  <span className="hidden min-w-0 flex-col leading-tight md:flex">
                    <span className="max-w-[132px] truncate text-[12px] font-medium text-[var(--chat-text)]">
                      {profileName}
                    </span>
                    {config?.user?.email && (
                      <span className="max-w-[132px] truncate text-[10.5px] text-[var(--chat-muted)]">
                        {config.user.email}
                      </span>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  title="Keluar"
                  aria-label="Keluar dari akun"
                  className={`inline-flex size-8 items-center justify-center rounded-lg text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] ${FOCUS}`}
                >
                  <LogOut className="size-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                title="Login untuk mengunduh brief"
                className={`rounded-lg px-2.5 py-1 text-[13px] text-[var(--chat-secondary)] transition-colors hover:text-[var(--chat-text)] ${FOCUS}`}
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex max-w-[1120px] gap-8 px-5 pb-8 pt-6 sm:px-6 lg:mr-[41px] xl:mx-auto">
        {/* Kolom percakapan */}
        <main className="flex min-h-[calc(100dvh-7rem)] min-w-0 flex-1 flex-col">
          {messages.length === 0 ? (
            <section className="relative mx-auto my-auto w-full max-w-[720px] py-10">
              <DotGrid />
              <div className="relative z-10 min-w-0">
                <p className="flex items-center gap-2 text-[12px] text-[var(--chat-muted)]">
                  <span
                    className="inline-block size-1.5 shrink-0 rounded-full bg-[var(--chat-accent)]"
                    aria-hidden
                  />
                  Konsultasi bisnis
                </p>
                <h1 className="mt-4 text-balance font-serif text-[clamp(1.75rem,3.4vw,2.6rem)] font-normal leading-[1.1] tracking-[-0.01em] text-[var(--chat-text)]">
                  <BlurText text="Ceritakan bisnis Anda, kami bantu arahkan" />
                </h1>
                <AnimatedContent className="mt-4" delay={0.15} y={12} duration={0.5}>
                  <p className="max-w-[54ch] text-[14.5px] leading-[1.7] text-[var(--chat-secondary)]">
                    Kami dengarkan dulu: bisnis Anda, cara kerjanya, dan bagian yang paling ingin
                    diperbaiki. Lalu kami bantu memilih solusi paling relevan dari layanan ITZ, dan
                    merangkumnya jadi brief proyek untuk ditindaklanjuti tim kami.
                  </p>
                </AnimatedContent>

                <div className="mt-8 grid gap-2 sm:grid-cols-2">
                  {starterOrder.map((starterIndex, slot) => (
                    <AnimatedContent
                      key={`${slot}:${starterIndex}`}
                      className="h-full"
                      delay={slot * 0.05}
                      y={16}
                      duration={0.6}
                    >
                      <button
                        type="button"
                        onClick={() => void send(STARTERS[starterIndex])}
                        onMouseEnter={() => setStarterPaused(true)}
                        onMouseLeave={() => setStarterPaused(false)}
                        onFocus={() => setStarterPaused(true)}
                        onBlur={() => setStarterPaused(false)}
                        className={`group flex h-full min-h-[84px] w-full items-center rounded-xl border border-[var(--chat-line)] bg-[var(--chat-card)]/70 p-3.5 text-left hover:border-[var(--chat-accent)]/30 hover:bg-[var(--chat-card)] ${FOCUS}`}
                      >
                        <span className="text-[13px] leading-[1.55] text-[var(--chat-secondary)] group-hover:text-[var(--chat-text)]">
                          {STARTERS[starterIndex]}
                        </span>
                      </button>
                    </AnimatedContent>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <div className="space-y-7">
              {messages.map((m) => {
                if (m.role === "user") {
                  return (
                    <AnimatedContent key={m.id} className="flex justify-end" y={10} duration={0.32}>
                      <div className="max-w-[85%] rounded-2xl rounded-br-md border border-[var(--chat-line)] bg-[var(--chat-raised)] px-4 py-2.5 text-[14.5px] leading-[1.6] text-[var(--chat-text)]">
                        {m.content}
                      </div>
                    </AnimatedContent>
                  );
                }
                // Penanda [[ikon: ...]] di awal balasan jadi strip chip solid;
                // sisanya dirender sebagai markdown biasa.
                const { keys, text } = parseIconMarker(m.content);
                return (
                  <AnimatedContent
                    key={m.id}
                    className="max-w-[72ch]"
                    y={14}
                    duration={0.42}
                    aria-busy={m.id === streamingId}
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <ITZMark size={24} />
                      <span className="text-[11.5px] text-[var(--chat-muted)]">
                        ITZ AI | Konsultan
                      </span>
                    </div>
                    <IconStrip keys={keys} />
                    {text ? (
                      <div
                        className="prose-itz text-[15px] leading-[1.7] text-[var(--chat-secondary)]"
                        data-streaming={m.id === streamingId ? "true" : undefined}
                      >
                        <Markdown>{text}</Markdown>
                      </div>
                    ) : carriedSuggestions.length === 0 ? (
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
                  className="max-w-[72ch]"
                  y={10}
                  duration={0.35}
                >
                  <p className="mb-2 text-[12px] text-[var(--chat-muted)]">
                    {loading ? "Menunggu jawaban ITZ AI…" : "Lanjutkan dengan"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {carriedSuggestions.slice(0, 3).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void send(s)}
                        disabled={loading}
                        className={`rounded-full border border-[var(--chat-line)] bg-[var(--chat-bg)] px-3.5 py-1.5 text-left text-[12.5px] leading-[1.4] text-[var(--chat-secondary)] transition-colors hover:border-[var(--chat-accent)]/40 hover:text-[var(--chat-text)] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </AnimatedContent>
              )}
              {messages.filter((m) => m.role === "user").length >= 3 && !loading && !outOfTurns && (
                <AnimatedContent
                  className="max-w-[72ch] rounded-xl border border-[var(--chat-line)] bg-[var(--chat-card)] p-4"
                  y={12}
                  duration={0.4}
                >
                  <p className="text-[14px] leading-[1.6] text-[var(--chat-text)]">
                    Kalau sudah cukup jelas, saya bisa rangkum percakapan ini jadi brief proyek
                    untuk tim ITZ tindak lanjuti.
                  </p>
                  <button
                    type="button"
                    onClick={() => setBriefOpen(true)}
                    className={`mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--chat-text)] px-3.5 text-[13px] font-medium text-[var(--chat-bg)] transition-colors hover:opacity-90 ${FOCUS}`}
                  >
                    <FileText className="size-4" />
                    Buat brief proyek
                  </button>
                </AnimatedContent>
              )}
            </div>
          )}

          {/* Sidebar disembunyikan di layar kecil: kartu berkas kerja ditampilkan
              langsung di kolom chat, bisa dibuka-tutup agar tidak menutup percakapan. */}
          <div data-mobile-card className="mt-8 scroll-mt-16 lg:hidden">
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
              className={`flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--chat-line)] bg-[var(--chat-card)] px-4 py-3 text-left transition-colors hover:bg-[var(--chat-raised)] ${FOCUS}`}
            >
              <span className="flex items-center gap-2">
                <span className="text-[13px] font-medium text-[var(--chat-text)]">
                  Berkas kerja
                </span>
                {insightLoading && (
                  <Loader2 className="size-3.5 animate-spin text-[var(--chat-muted)]" aria-hidden />
                )}
              </span>
              <span className="flex items-center gap-1 text-[12px] text-[var(--chat-muted)]">
                {mobileCardOpen ? "Tutup" : "Lihat detail"}
                <ChevronDown
                  className={`size-4 transition-transform ${mobileCardOpen ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </span>
            </button>
            {mobileCardOpen && (
              <AnimatedContent className="mt-2" y={-8} duration={0.3}>
                <BusinessIntelligencePanel
                  state={discoveryState}
                  loading={insightLoading}
                  onChange={handlePanelChange}
                />
              </AnimatedContent>
            )}
          </div>

          {/* Composer: menempel di bawah kolom percakapan, tetap terlihat saat
              riwayat panjang (sticky) maupun saat halaman masih kosong. */}
          <div className="sticky bottom-0 z-20 mt-auto pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-4">
            {!atBottom && messages.length > 0 && (
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label="Ke pesan terbaru"
                className={`absolute -top-11 left-1/2 inline-flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--chat-line)] bg-[var(--chat-raised)] text-[var(--chat-secondary)] shadow-lg transition-colors hover:bg-[var(--chat-card)] hover:text-[var(--chat-text)] ${FOCUS}`}
              >
                <ChevronDown className="size-4" aria-hidden />
              </button>
            )}
            <div className="pb-1">
              {/* Toolbar mobile: aksi yang tidak tersedia di sidebar kecil. */}
              <div className="mb-2 flex gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => setInsightOpen(true)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--chat-line)] px-3 text-[12.5px] text-[var(--chat-secondary)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] ${FOCUS}`}
                >
                  <Compass className="size-4" />
                  Insight
                </button>
                {outOfTurns && (
                  <button
                    type="button"
                    onClick={reset}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--chat-line)] px-3 text-[12.5px] text-[var(--chat-secondary)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] ${FOCUS}`}
                  >
                    <RotateCcw className="size-4" />
                    Sesi baru
                  </button>
                )}
              </div>
              {error && (
                <p className="mb-2 rounded-lg border border-[var(--chat-danger-line)] bg-[var(--chat-danger-bg)] px-3 py-2 text-[12.5px] text-[var(--chat-danger)]">
                  {error}
                </p>
              )}
              {showCommands && (
                <ul
                  role="listbox"
                  aria-label="Saran command"
                  className="mb-1.5 max-h-56 overflow-y-auto rounded-xl border border-[var(--chat-line)] bg-[var(--chat-card)] p-1 shadow-lg"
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
                        className={`flex w-full items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${i === commandIndex ? "bg-[var(--chat-raised)]" : "hover:bg-[var(--chat-raised)]"} ${FOCUS}`}
                      >
                        <span className="font-mono text-[13px] text-[var(--chat-text)]">
                          /{c.name}
                        </span>
                        <span className="truncate text-[12px] text-[var(--chat-muted)]">
                          {c.purpose}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {activeCommands.length > 0 && (
                <p className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--chat-muted)]">
                  <span>Mode aktif:</span>
                  {activeCommands.map((name) => (
                    <span
                      key={name}
                      className="rounded-full bg-[var(--chat-raised)] px-2 py-0.5 font-mono text-[11px] text-[var(--chat-text)]"
                    >
                      /{name}
                    </span>
                  ))}
                </p>
              )}
              <div className="flex items-end gap-2 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-card)] p-2 transition-colors focus-within:border-[var(--chat-accent)]/40 focus-within:bg-[var(--chat-raised)]/40">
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
                    // Menu saran command menangkap panah/Enter/Esc lebih dulu.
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
                      ? "Batas sesi tercapai. Mulai sesi baru"
                      : "Ceritakan kebutuhan bisnis Anda"
                  }
                  disabled={outOfTurns}
                  className="max-h-[160px] min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] leading-[1.55] text-[var(--chat-text)] placeholder:text-[var(--chat-muted)] focus:outline-none disabled:cursor-not-allowed"
                />
                {loading ? (
                  <button
                    type="button"
                    onClick={stop}
                    aria-label="Hentikan jawaban"
                    className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--chat-line)] bg-[var(--chat-raised)] text-[var(--chat-text)] transition-colors hover:bg-[var(--chat-card)] ${FOCUS}`}
                  >
                    <Square className="size-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void send()}
                    disabled={!input.trim() || outOfTurns}
                    aria-label="Kirim"
                    className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--chat-text)] text-[var(--chat-bg)] transition-colors hover:opacity-90 disabled:opacity-40 ${FOCUS}`}
                  >
                    <ArrowUp className="size-4" />
                  </button>
                )}
              </div>
              <p className="mt-2 text-center text-[12px] text-[var(--chat-muted)]">
                Jawaban bisa keliru. Estimasi bersifat kasar, bukan penawaran resmi.
              </p>
            </div>
          </div>
        </main>

        {/* Sidebar desktop */}
        <aside className="-mr-[65px] sticky top-[72px] hidden max-h-[calc(100dvh-6rem)] w-[320px] shrink-0 self-start space-y-3 overflow-y-auto lg:block">
          <BusinessIntelligencePanel
            state={discoveryState}
            loading={insightLoading}
            onChange={handlePanelChange}
          />
        </aside>
      </div>

      {/* Drawer insight bisnis di layar kecil (sidebar desktop hidden). */}
      {insightOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Tutup insight"
            onClick={() => setInsightOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="absolute inset-y-0 right-0 flex w-[min(360px,90vw)] flex-col border-l border-[var(--chat-line)] bg-[var(--chat-bg)]">
            <div className="flex items-center justify-between border-b border-[var(--chat-line)] px-4 py-3">
              <span className="text-[13px] font-medium text-[var(--chat-text)]">
                Insight bisnis
              </span>
              <button
                type="button"
                onClick={() => setInsightOpen(false)}
                aria-label="Tutup"
                className={`rounded-lg p-1.5 text-[var(--chat-muted)] transition-colors hover:bg-[var(--chat-raised)] hover:text-[var(--chat-text)] ${FOCUS}`}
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
      />
    </div>
  );
}

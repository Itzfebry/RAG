"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, History, LogOut, Plus, Square } from "lucide-react";
import ChatHistoryPanel, { type ChatSummary } from "@/components/chat/ChatHistoryPanel";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { AIChatInput, type ChatAttachment } from "@/components/ui/ai-chat-input";
import { apiErrorMessage, fetchApi, SERVER_UNAVAILABLE_MESSAGE, tryFetch } from "@/lib/fetch-api";
import type { ExtractedDocument, Me, TrialInfo } from "@/lib/api-types";

interface SourceRef {
  id?: string;
  title?: string;
  page?: number | null;
  excerpt?: string;
  chunk_index?: number | null;
}

interface AttachmentRef {
  id?: string;
  title?: string;
  page_count?: number | null;
  char_count?: number;
}

interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceRef[];
  attachments?: AttachmentRef[];
  suggestions?: string[];
  statusKey?: string;
  durationMs?: number;
}

interface ChatSessionDetail {
  id: string;
  title: string;
  messages: {
    role: "user" | "assistant";
    content: string;
    documents?: ExtractedDocument[];
  }[];
  documents?: ExtractedDocument[];
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `m-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nowMs(): number {
  return performance.now();
}

function formatDocMeta(d: ExtractedDocument): string {
  const parts: string[] = [];
  if (d.page_count) parts.push(`${d.page_count} hal.`);
  if (d.char_count) parts.push(`${Math.round(d.char_count / 1000)}k kar.`);
  if (d.truncated) parts.push("dipangkas");
  return parts.join(" · ");
}

export default function AssistantPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [trial, setTrial] = useState<TrialInfo | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starters, setStarters] = useState<string[]>([]);

  // Chat history state (authenticated users)
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chatItems, setChatItems] = useState<ChatSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatLimit, setChatLimit] = useState(3);
  const [retentionDays, setRetentionDays] = useState(7);

  // Document attachments (/doc)
  const [attachedDocs, setAttachedDocs] = useState<ExtractedDocument[]>([]);
  const [docBusy, setDocBusy] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const startedAtRef = useRef(0);

  const loadAccount = useCallback(async () => {
    const res = await tryFetch<Me>("/api/python/user/me");
    if (res.ok) {
      setMe(res.data);
      setTrial(null);
      const chats = await tryFetch<{
        items: ChatSummary[];
        limit: number;
        retention_days: number;
      }>("/api/python/user/chats");
      if (chats.ok) {
        setChatItems(chats.data.items || []);
        setChatLimit(chats.data.limit || 3);
        setRetentionDays(chats.data.retention_days || 7);
      }
      return;
    }
    setMe(null);
    const t = await tryFetch<TrialInfo>("/api/python/trial");
    if (t.ok) setTrial(t.data);
  }, []);

  useEffect(() => {
    void loadAccount();
    void tryFetch<{ suggestions?: string[] }>("/api/python/suggestions?limit=3&mode=default").then(
      (r) => {
        if (r.ok && Array.isArray(r.data.suggestions)) {
          setStarters(r.data.suggestions);
        }
      },
    );
  }, [loadAccount]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loading]);

  const handleOpenChat = async (id: string) => {
    setError(null);
    try {
      const detail = await fetchApi<ChatSessionDetail>(`/api/python/user/chats/${id}`);
      setActiveChatId(detail.id);
      setMessages(
        (detail.messages || []).map((m) => ({
          id: newId(),
          role: m.role,
          content: m.content,
          attachments: m.documents?.map((d) => ({
            id: d.id,
            title: d.title,
            page_count: d.page_count,
            char_count: d.char_count,
          })),
        })),
      );
      setAttachedDocs([]);
      setHistoryOpen(false);
    } catch (e) {
      setError(apiErrorMessage(e, "Gagal membuka riwayat chat."));
    }
  };

  const handleDeleteChat = async (id: string) => {
    try {
      await fetchApi(`/api/python/user/chats/${id}`, { method: "DELETE" });
      setChatItems((prev) => prev.filter((c) => c.id !== id));
      if (activeChatId === id) {
        setActiveChatId(null);
        setMessages([]);
      }
    } catch (e) {
      setError(apiErrorMessage(e, "Gagal menghapus chat."));
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setActiveChatId(null);
    setMessages([]);
    setAttachedDocs([]);
    setError(null);
    setHistoryOpen(false);
  };

  const handleAttachFile = async (file: File) => {
    if (!me?.daily_quota?.doc_access) {
      setError("Fitur lampiran dokumen khusus pengguna dengan akses dokumen dari admin.");
      return;
    }
    if (attachedDocs.length >= 5) {
      setError("Maksimal 5 dokumen per pesan.");
      return;
    }
    setDocBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/python/user/documents/extract", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.detail || `Gagal memproses file (${res.status})`);
      }
      if (data?.document) {
        setAttachedDocs((prev) => [...prev, data.document as ExtractedDocument]);
      }
    } catch (e) {
      setError(apiErrorMessage(e, "Gagal mengunggah dokumen."));
    } finally {
      setDocBusy(false);
    }
  };

  const handleRemoveAttachment = async (docId: string) => {
    setAttachedDocs((prev) => prev.filter((d) => d.id !== docId));
    await tryFetch(`/api/python/user/documents/${docId}`, { method: "DELETE" });
  };

  const sendMessage = async (textOverride?: string, historyOverride?: AssistantMessage[]) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || loading) return;

    setError(null);
    if (!textOverride) setInput("");

    const currentDocs = attachedDocs;
    const docIds = currentDocs.map((d) => d.id);
    setAttachedDocs([]);

    const baseMessages = historyOverride ?? messages;
    const userMsg: AssistantMessage = {
      id: newId(),
      role: "user",
      content: trimmed,
      attachments: currentDocs.map((d) => ({
        id: d.id,
        title: d.title,
        page_count: d.page_count,
        char_count: d.char_count,
      })),
    };
    const assistantMsg: AssistantMessage = {
      id: newId(),
      role: "assistant",
      content: "",
      statusKey: "REQUEST_RECEIVED",
    };

    setMessages([...baseMessages, userMsg, assistantMsg]);
    setLoading(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    startedAtRef.current = nowMs();

    let finalContent = "";
    let finalSources: SourceRef[] | undefined;
    let finalSuggestions: string[] | undefined;

    const patchAssistant = (patch: Partial<AssistantMessage>) => {
      setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? { ...m, ...patch } : m)));
    };

    try {
      const res = await fetch("/api/python/chat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          message: trimmed,
          history: baseMessages.slice(-20).map((m) => ({ role: m.role, content: m.content })),
          document_ids: docIds.length > 0 ? docIds : undefined,
          mode: "default",
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(
          errData?.detail ||
            (res.status >= 500 ? SERVER_UNAVAILABLE_MESSAGE : `Permintaan gagal (${res.status})`),
        );
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("Koneksi streaming tidak tersedia.");
      const decoder = new TextDecoder();
      let buf = "";

      const handleLine = (line: string): boolean => {
        if (!line.startsWith("data: ")) return false;
        const raw = line.slice(6).trim();
        if (raw === "[DONE]") return true;
        try {
          const p = JSON.parse(raw);
          if (typeof p.status === "string" && p.status) {
            patchAssistant({ statusKey: p.status });
          }
          if (Array.isArray(p.sources)) {
            finalSources = p.sources as SourceRef[];
            patchAssistant({ sources: finalSources });
          }
          if (Array.isArray(p.suggestions)) {
            finalSuggestions = p.suggestions as string[];
            patchAssistant({ suggestions: finalSuggestions });
          }
          if (typeof p.content === "string" && p.content) {
            finalContent += p.content;
            patchAssistant({
              content: finalContent,
              durationMs: Math.round(nowMs() - startedAtRef.current),
            });
          }
          if (p.error) {
            setError(String(p.error));
          }
        } catch {
          /* frame parsial diabaikan */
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
          if (handleLine(line)) break;
        }
      }
      if (buf) handleLine(buf);

      // Simpan ke riwayat chat jika user login dan ada balasan
      if (me && finalContent.trim()) {
        let sessionId = activeChatId;
        if (!sessionId && chatItems.length < chatLimit) {
          const created = await tryFetch<{ id: string; title: string; updated_at?: string }>(
            "/api/python/user/chats",
            { json: { title: trimmed.slice(0, 60) } },
          );
          if (created.ok) {
            sessionId = created.data.id;
            setActiveChatId(sessionId);
          }
        }
        if (sessionId) {
          await tryFetch(`/api/python/user/chats/${sessionId}/messages`, {
            json: {
              messages: [
                { role: "user", content: trimmed, document_ids: docIds },
                { role: "assistant", content: finalContent },
              ],
              document_ids: docIds.length > 0 ? docIds : undefined,
            },
          });
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError(apiErrorMessage(e, "Gagal mengirim pesan."));
        if (!finalContent) {
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsg.id));
        }
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
      void loadAccount();
    }
  };

  const handleRegenerate = async () => {
    if (loading || messages.length < 2) return;
    const last = messages[messages.length - 1];
    const prevUser = messages[messages.length - 2];
    if (last.role !== "assistant" || prevUser.role !== "user") return;
    const trimmedHistory = messages.slice(0, -2);
    if (me && activeChatId) {
      await tryFetch(`/api/python/user/chats/${activeChatId}/truncate-last-turn`, {
        method: "POST",
      });
    }
    await sendMessage(prevUser.content, trimmedHistory);
  };

  const signOut = async () => {
    await tryFetch("/api/python/user/logout", { method: "POST" });
    setMe(null);
    setActiveChatId(null);
    setChatItems([]);
    void loadAccount();
  };

  const chatAttachments: ChatAttachment[] = attachedDocs.map((d) => ({
    id: d.id,
    label: d.title,
    meta: formatDocMeta(d),
  }));

  const quotaLabel = me
    ? me.remaining === null
      ? "Unlimited"
      : `${me.remaining} tersisa`
    : trial
      ? `${trial.remaining}/${trial.trial_prompts} trial`
      : null;

  return (
    <div className="flex min-h-dvh flex-col bg-[#08080c] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#08080c]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[960px] items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="text-[15px] font-semibold tracking-tight text-white">
            ITZ AI
          </Link>
          <span className="hidden h-3.5 w-px bg-white/[0.1] sm:block" aria-hidden />
          <span className="hidden text-[12.5px] text-zinc-400 sm:inline">Asisten</span>
          <Link
            href="/chat"
            className="hidden text-[12.5px] text-zinc-500 transition-colors hover:text-zinc-200 sm:inline"
          >
            Konsultasi
          </Link>

          <div className="ml-auto flex items-center gap-2">
            {quotaLabel && (
              <span className="hidden rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[11px] text-zinc-400 sm:inline">
                {quotaLabel}
              </span>
            )}
            <Link
              href="/docs"
              title="Dokumentasi slash command"
              className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <BookOpen className="size-4" />
            </Link>
            {me && (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                title="Riwayat chat"
                aria-label="Buka riwayat chat"
                className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                <History className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleNewChat}
              title="Chat baru"
              aria-label="Mulai chat baru"
              className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <Plus className="size-4" />
            </button>
            {me ? (
              <button
                type="button"
                onClick={() => void signOut()}
                title={`Keluar (${me.display_name || me.username})`}
                aria-label="Keluar"
                className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                <LogOut className="size-4" />
              </button>
            ) : (
              <Link
                href="/login"
                className="rounded-lg border border-white/[0.1] px-2.5 py-1 text-[12.5px] text-zinc-300 hover:bg-white/[0.06] hover:text-white"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col px-4 pb-6 pt-6 sm:px-6">
        {messages.length === 0 ? (
          <section className="my-auto py-10">
            <p className="text-[12px] uppercase tracking-[0.14em] text-zinc-500">
              ITZ AI · Personal Assistant
            </p>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {me?.display_name
                ? `Halo ${me.display_name}, ada yang bisa dibantu?`
                : "Tanyakan apa saja kepada ITZ AI"}
            </h1>
            <p className="mt-2 max-w-[54ch] text-[14px] leading-relaxed text-zinc-400">
              Gunakan slash command seperti{" "}
              <code className="font-mono text-zinc-200">/explain</code> atau{" "}
              <code className="font-mono text-zinc-200">/summarize</code>, atau lampirkan dokumen
              PDF/TXT untuk dianalisis.
            </p>
            {starters.length > 0 && (
              <div className="mt-6 grid gap-2 sm:grid-cols-3">
                {starters.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void sendMessage(s)}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left text-[13px] leading-snug text-zinc-300 transition-colors hover:border-white/[0.16] hover:bg-white/[0.06] hover:text-white"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="flex-1 space-y-6 pb-4">
            {messages.map((m, idx) => (
              <MessageBubble
                key={m.id}
                role={m.role}
                content={m.content}
                isStreaming={loading && idx === messages.length - 1 && m.role === "assistant"}
                durationMs={m.durationMs}
                sources={m.sources}
                attachments={m.attachments}
                suggestions={idx === messages.length - 1 ? m.suggestions : undefined}
                onSuggestionClick={(s) => void sendMessage(s)}
                onRegenerate={
                  idx === messages.length - 1 && m.role === "assistant" && !loading
                    ? () => void handleRegenerate()
                    : undefined
                }
                statusKey={m.statusKey}
              />
            ))}
            <div ref={bottomRef} />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-[13px] text-red-200"
          >
            {error}
          </div>
        )}

        <div className="sticky bottom-0 bg-[#08080c]/95 pt-2 backdrop-blur-sm">
          {loading && (
            <div className="mb-2 flex justify-center">
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-[12px] text-zinc-300 hover:bg-white/[0.08]"
              >
                <Square className="size-3 fill-current" />
                Hentikan
              </button>
            </div>
          )}
          <AIChatInput
            value={input}
            onChange={setInput}
            onSubmit={() => void sendMessage()}
            isLoading={loading}
            onAttachFile={handleAttachFile}
            attachments={chatAttachments}
            onRemoveAttachment={(id) => void handleRemoveAttachment(id)}
            attachmentBusy={docBusy}
            attachDisabled={!me?.daily_quota?.doc_access}
          />
        </div>
      </main>

      <ChatHistoryPanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        items={chatItems}
        activeId={activeChatId}
        limit={chatLimit}
        retentionDays={retentionDays}
        onOpenChat={(id) => void handleOpenChat(id)}
        onDeleteChat={(id) => void handleDeleteChat(id)}
        onNewChat={handleNewChat}
      />
    </div>
  );
}

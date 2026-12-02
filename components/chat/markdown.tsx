"use client";

import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import { Check, Copy } from "lucide-react";

/**
 * Merapikan output AI sebelum dirender: rapatkan baris kosong berlebih,
 * buang baris berisi spasi saja, dan samakan tanda bullet/strip (– — •) ke
 * "-" standar markdown. Segmen di dalam code fence (```) tidak disentuh.
 */
function normalizeSegment(segment: string): string {
  return segment
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^[^\S\n]+$/gm, "")
    .replace(/^(\s*)[–—]\s+/gm, "$1- ")
    .replace(/^(\s*)•\s+/gm, "$1- ")
    .replace(/^(\s*)▪\s+/gm, "$1- ")
    .replace(/^(#{1,6})\s*(\S)/gm, "$1 $2"); // pastikan spasi setelah heading
}

function tidyOutput(raw: string): string {
  if (!raw) return raw;
  // Pecah per code fence: segmen genap = teks biasa, ganjil = isi code block.
  const parts = raw.split("```");
  return parts.map((seg, i) => (i % 2 === 1 ? seg : normalizeSegment(seg))).join("```");
}

/** Blok kode dengan tombol salin. */
function CodeBlock({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ref.current?.textContent ?? "");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard diblokir: abaikan */
    }
  };
  return (
    <div className="group/code relative">
      <pre ref={ref}>{children}</pre>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Tersalin" : "Salin kode"}
        className="absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-md border border-[var(--chat-line)] bg-[var(--chat-card)] text-[var(--chat-muted)] opacity-0 transition-opacity hover:text-[var(--chat-text)] focus-visible:opacity-100 group-hover/code:opacity-100"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  );
}

/**
 * Client-only markdown renderer. Kept in its own module so react-markdown,
 * remark-gfm and rehype-raw are all code-split out of the chat entry chunk.
 */
export default function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeRaw]}
      components={{
        br: () => <br />,
        a: ({ href, children, title }) => {
          const external = Boolean(href && /^https?:/.test(href));
          return (
            <a
              href={href}
              title={title}
              target={external ? "_blank" : undefined}
              rel={external ? "noreferrer noopener" : undefined}
            >
              {children}
            </a>
          );
        },
        table: ({ children }) => (
          <div className="itz-table-wrap">
            <table>{children}</table>
          </div>
        ),
        pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
      }}
    >
      {tidyOutput(children)}
    </ReactMarkdown>
  );
}

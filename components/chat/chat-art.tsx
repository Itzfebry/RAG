"use client";

import { FileText, Sparkles } from "lucide-react";

/* Aset visual halaman chat — semuanya SVG inline supaya ikut token tema
   (terang/gelap), tajam di semua DPR, dan tanpa request gambar tambahan. */

function Spark({ x, y, size, fill }: { x: number; y: number; size: number; fill: string }) {
  const s = size / 2;
  return (
    <path
      d={`M${x} ${y - s} C${x + s * 0.18} ${y - s * 0.18} ${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} C${x + s * 0.18} ${y + s * 0.18} ${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} C${x - s * 0.18} ${y + s * 0.18} ${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} C${x - s * 0.18} ${y - s * 0.18} ${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s} Z`}
      fill={fill}
      opacity={0.9}
    />
  );
}

/** Ilustrasi: percakapan bisnis mengalir jadi brief proyek. */
export function ChatHeroArt({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-card)] shadow-[0_18px_50px_-38px_rgba(30,26,21,0.45)] ${className}`}
    >
      <svg
        viewBox="0 0 520 400"
        className="block h-auto w-full"
        role="img"
        aria-label="Ilustrasi obrolan bisnis yang dirangkum menjadi brief proyek"
      >
        {/* Latar lembut */}
        <circle cx="438" cy="58" r="128" fill="var(--chat-accent)" opacity="0.1" />
        <circle cx="62" cy="356" r="150" fill="var(--chat-raised)" opacity="0.75" />

        {/* Alur: obrolan -> brief */}
        <path
          d="M232 208 C276 208 286 196 320 196"
          fill="none"
          stroke="var(--chat-accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="2 8"
          opacity="0.55"
        />
        <circle
          cx="288"
          cy="202"
          r="17"
          fill="var(--chat-card)"
          stroke="var(--chat-accent)"
          strokeWidth="1.5"
        />
        <Spark x={288} y={202} size={14} fill="var(--chat-accent)" />

        {/* Gelembung percakapan */}
        <g className="art-float">
          <rect x="44" y="112" width="158" height="70" rx="20" fill="var(--chat-accent)" />
          <path d="M78 182 L70 204 L104 182 Z" fill="var(--chat-accent)" />
          <rect x="64" y="134" width="92" height="7" rx="3.5" fill="#fbf7ee" opacity="0.95" />
          <rect x="64" y="151" width="118" height="6" rx="3" fill="#fbf7ee" opacity="0.72" />
          <rect x="64" y="165" width="64" height="6" rx="3" fill="#fbf7ee" opacity="0.55" />
        </g>

        <g className="art-float art-float-slow">
          <rect
            x="86"
            y="232"
            width="126"
            height="54"
            rx="16"
            fill="var(--chat-raised)"
            stroke="var(--chat-line)"
          />
          <circle cx="110" cy="259" r="4" fill="var(--chat-accent)" />
          <circle cx="126" cy="259" r="4" fill="var(--chat-accent)" opacity="0.7" />
          <circle cx="142" cy="259" r="4" fill="var(--chat-accent)" opacity="0.4" />
        </g>

        {/* Dokumen brief */}
        <g className="art-float art-float-slow">
          <rect
            x="326"
            y="84"
            width="158"
            height="232"
            rx="18"
            fill="var(--chat-card)"
            stroke="var(--chat-line)"
          />
          <rect
            x="326"
            y="84"
            width="158"
            height="46"
            rx="18"
            fill="var(--chat-accent)"
            opacity="0.14"
          />
          <rect
            x="344"
            y="101"
            width="54"
            height="7"
            rx="3.5"
            fill="var(--chat-text)"
            opacity="0.75"
          />
          <rect
            x="344"
            y="114"
            width="34"
            height="5"
            rx="2.5"
            fill="var(--chat-muted)"
            opacity="0.6"
          />
          <circle cx="462" cy="107" r="10" fill="var(--chat-accent)" />
          <path
            d="M457 107 l3.5 3.5 6-7"
            fill="none"
            stroke="#fbf7ee"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(0 ${i * 34})`}>
              <circle cx="349" cy="164" r="7" fill="var(--chat-accent)" opacity="0.18" />
              <circle cx="349" cy="164" r="2.5" fill="var(--chat-accent)" />
              <rect
                x="366"
                y="158"
                width={i === 1 ? 72 : 92}
                height="6"
                rx="3"
                fill="var(--chat-text)"
                opacity="0.55"
              />
              <rect
                x="366"
                y="170"
                width={i === 1 ? 48 : 60}
                height="5"
                rx="2.5"
                fill="var(--chat-muted)"
                opacity="0.4"
              />
            </g>
          ))}

          {/* Mini bar chart */}
          <rect
            x="346"
            y="268"
            width="58"
            height="6"
            rx="3"
            fill="var(--chat-muted)"
            opacity="0.35"
          />
          {[18, 30, 24, 40].map((h, i) => (
            <rect
              key={i}
              x={346 + i * 16}
              y={296 - h}
              width="9"
              height={h}
              rx="3"
              fill="var(--chat-accent)"
              opacity={0.45 + i * 0.15}
            />
          ))}
          <rect
            x="420"
            y="270"
            width="46"
            height="26"
            rx="8"
            fill="var(--chat-accent)"
            opacity="0.12"
          />
          <rect
            x="430"
            y="279"
            width="26"
            height="5"
            rx="2.5"
            fill="var(--chat-accent)"
            opacity="0.75"
          />
        </g>

        {/* Percikan dekoratif */}
        <Spark x={300} y={74} size={18} fill="var(--chat-accent)" />
        <Spark x={54} y={76} size={12} fill="var(--chat-text)" />
        <Spark x={492} y={336} size={14} fill="var(--chat-accent)" />
        <circle cx="250" cy="300" r="4" fill="var(--chat-accent)" opacity="0.5" />
        <circle cx="306" cy="336" r="6" fill="var(--chat-text)" opacity="0.12" />
      </svg>

      {/* Stiker mengambang: menambah energi tanpa menutupi ilustrasi */}
      <span className="art-float absolute left-4 top-4 inline-flex translate-y-0 items-center gap-1.5 rounded-full border border-[var(--chat-line)] bg-[var(--chat-card)]/90 px-2.5 py-1 text-[11px] font-medium text-[var(--chat-secondary)] shadow-sm backdrop-blur-sm">
        <FileText className="size-3.5 text-[var(--chat-accent)]" aria-hidden />
        Brief
      </span>
      <span
        className="art-float art-float-slow absolute bottom-4 right-4 inline-flex size-9 items-center justify-center rounded-full border border-[var(--chat-line)] bg-[var(--chat-card)]/90 text-[var(--chat-accent)] shadow-sm backdrop-blur-sm"
        aria-hidden
      >
        <Sparkles className="size-4" />
      </span>
    </div>
  );
}

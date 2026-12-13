"use client";

import { memo, useCallback, useState } from "react";
import { Plus } from "lucide-react";

export type FaqItem = {
  q: string;
  a: string;
};

type FaqSectionProps = {
  items: readonly FaqItem[];
};

function FaqAccordion({ items }: FaqSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggle = useCallback((idx: number) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  }, []);

  return (
    <div className="border-t border-white/[0.12]">
      {items.map(({ q, a }, idx) => {
        const isOpen = openIndex === idx;
        const panelId = `faq-panel-${idx}`;
        const buttonId = `faq-btn-${idx}`;

        return (
          <div
            key={q}
            className={`js-faq-row border-b border-white/[0.12] transition-colors duration-200 [contain:layout_style] ${
              isOpen ? "bg-white/[0.025]" : "hover:bg-white/[0.015]"
            }`}
          >
            <button
              id={buttonId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggle(idx)}
              className="group flex w-full cursor-pointer items-center justify-between gap-5 px-2 py-6 text-left focus-visible:rounded-xl md:gap-8 md:px-4 md:py-7"
            >
              <span
                className={`text-[clamp(1.05rem,1.6vw,1.375rem)] font-normal leading-[1.3] tracking-[-0.02em] transition-colors duration-200 ${
                  isOpen ? "text-white" : "text-white/85 group-hover:text-white"
                }`}
              >
                {q}
              </span>

              <span
                aria-hidden
                className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isOpen
                    ? "rotate-45 border-white bg-white text-[#05060a]"
                    : "border-white/[0.14] bg-white/[0.03] text-white/60 group-hover:border-white/35 group-hover:text-white"
                }`}
              >
                <Plus className="size-4" strokeWidth={1.8} />
              </span>
            </button>

            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="overflow-hidden">
                <p className="max-w-[62ch] pb-7 pl-2 pr-4 text-[15px] leading-[1.7] text-white/60 md:pl-4 md:pr-12">
                  {a}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default memo(FaqAccordion);

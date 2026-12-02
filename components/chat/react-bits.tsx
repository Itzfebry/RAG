"use client";

import { Fragment, useEffect, useRef } from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "framer-motion";

/* Adaptasi React Bits (reactbits.dev) untuk kebutuhan chat.
   Semua efek dimatikan otomatis saat prefers-reduced-motion aktif. */

/** BlurText — kata muncul dari blur lalu naik, sekali saat mount. */
export function BlurText({
  text,
  className = "",
  delay = 80,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const words = text.split(" ");
  const reduce = useReducedMotion();
  return (
    <span className={className}>
      {words.map((word, i) => (
        <Fragment key={`${i}-${word}`}>
          <motion.span
            initial={reduce ? false : { opacity: 0, filter: "blur(10px)", y: 16 }}
            animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
            transition={{ duration: 0.7, delay: i * (delay / 1000), ease: [0.22, 1, 0.36, 1] }}
            style={{ display: "inline-block", willChange: "transform, filter, opacity" }}
          >
            {word}
          </motion.span>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </span>
  );
}

/** AnimatedContent — reveal fade + geser sekali saat mount (bukan saat scroll). */
export function AnimatedContent({
  children,
  className,
  delay = 0,
  y = 20,
  duration = 0.45,
  ...rest
}: HTMLMotionProps<"div"> & { delay?: number; y?: number; duration?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration, delay, ease: [0.22, 1, 0.36, 1] }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** ShinyText — kilau halus melintas untuk label status aktif. */
export function ShinyText({
  text,
  className = "",
  speed = 4,
}: {
  text: string;
  className?: string;
  speed?: number;
}) {
  return (
    <span className={`shiny-text ${className}`} style={{ animationDuration: `${speed}s` }}>
      {text}
    </span>
  );
}

/** DotGrid — kisi titik dengan sorot ember yang mengikuti kursor. */
export function DotGrid({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        el.style.setProperty("--my", `${e.clientY - rect.top}px`);
        el.style.setProperty("--lit", "0.55");
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduce]);

  return <div ref={ref} aria-hidden className={`dot-grid ${className}`} />;
}

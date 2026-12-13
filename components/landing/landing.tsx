"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { CustomEase } from "gsap/CustomEase";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import ShinyText from "@/components/ShinyText";
import FaqSection from "./FaqSection";
import GhostFibers from "@/components/GhostFibers";
import ClickSpark from "@/components/ClickSpark";
import StarBorder from "@/components/StarBorder";
import CardNav from "@/components/CardNav";
import CtaProcessStepper from "./CtaProcessStepper";
import {
  CONTACT,
  FAQ,
  INTEGRATIONS,
  MAS_LOGO_BUBBLES,
  NAV,
  PROJECTS,
  SERVICES,
  STRIP,
} from "./data";

const IntegrationOrbit = dynamic(() => import("@/components/IntegrationOrbit"), {
  ssr: false,
});
const Stars = dynamic(() => import("@/components/Stars"), {
  ssr: false,
});
const FlexCarousel = dynamic(() => import("@/components/FlexCarousel"), {
  ssr: false,
}) as unknown as ComponentType<Record<string, unknown>>;
const SHOWCASE_ITEMS = PROJECTS.map((project) => ({
  src: project.image,
  alt: project.name,
  title: project.name,
  subtitle: project.tag,
}));

/* Kerangka mengikuti monoai.framer.website:
   kontainer 1320px · H1 800px terpusat · art hero full-bleed 2:1 tanpa radius ·
   grid 3×440 tanpa gap · FAQ 700px terpusat · footer 12px.
   Narasi halaman: Masalah → Layanan → Project Launch → Cara Kerja → FAQ. */
const SHELL = "mx-auto w-full max-w-[1480px] px-5 md:px-10";
const LABEL = "js-label font-mono text-[11px] uppercase tracking-[0.18em] text-white/45";
const HEADLINE = "mx-auto w-full max-w-[904px] px-5 md:px-[52px]";
const H1 =
  "text-balance font-heading text-[clamp(1.5rem,2.6vw,2rem)] font-normal leading-[1.2] tracking-[-0.02em]";
const BRANDLABEL =
  "font-heading text-[clamp(3rem,5.5vw,5rem)] font-medium uppercase tracking-[0.06em] text-white [mask-image:linear-gradient(to_bottom,black_54%,transparent_86%)]";
const H2 =
  "font-heading text-[clamp(2.25rem,5.6vw,5rem)] font-medium leading-[0.98] tracking-[-0.055em]";
const BODY = "text-[15px] leading-[1.65] text-white/65 md:text-[16px]";
const NAVLINK = "text-[15px] text-white/80 transition-[color,opacity] hover:text-white";

export default function Landing() {
  const root = useRef<HTMLElement>(null);
  // Dimatikan saat hero tertutup tirai ATAU saat user sedang scroll:
  // GhostFibers berhenti merender frame GPU selama scroll (paling terasa jank).
  const [heroPaused, setHeroPaused] = useState(false);
  // Section yang sedang aktif (untuk sorot link navbar).
  const [active, setActive] = useState("");

  useEffect(() => {
    const sections = NAV.map((item) => document.getElementById(item.href.slice(1))).filter(
      (node): node is HTMLElement => !!node,
    );
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(`#${top.target.id}`);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase, ScrambleTextPlugin);
    // Kurva gerak khas ITZ AI — dipakai ulang di reveal agar terasa konsisten.
    // easeOutQuint: awal tetap cepat, tapi ekor lebih panjang & halus
    // (dulu 0.16,1,0.3,1 terlalu "sentak" untuk reveal 0.7–0.85 detik).
    CustomEase.create("itz", "0.22, 1, 0.36, 1");

    let stopMarquee: (() => void) | undefined;
    let stopCursorGlow: (() => void) | undefined;
    let onHeroScroll: (() => void) | undefined;

    const ctx = gsap.context(() => {
      // 0 · Background saling berkaitan: 1 timeline ScrollTrigger tunggal (lebih ringan dari 5 trigger).
      const orb = el.querySelector<HTMLElement>(".js-ambient-orb");
      if (orb) {
        gsap
          .timeline({
            scrollTrigger: {
              trigger: el,
              start: "top top",
              end: "bottom bottom",
              scrub: 1,
            },
          })
          .to(orb, { xPercent: -15, yPercent: -10, scale: 1.05, opacity: 0.35, ease: "none" })
          .to(orb, { xPercent: 18, yPercent: 6, scale: 1.18, opacity: 0.3, ease: "none" })
          .to(orb, { xPercent: -14, yPercent: 14, scale: 1.12, opacity: 0.36, ease: "none" })
          .to(orb, { xPercent: 15, yPercent: -8, scale: 1.2, opacity: 0.32, ease: "none" })
          .to(orb, { xPercent: -10, yPercent: 8, scale: 1.0, opacity: 0.25, ease: "none" });
      }

      // 0b · Animasi unik per section (ringan, hanya transform + opacity).
      // Integrasi (#integrasi): ekspansi orbital dari tengah pada konten orbit
      const integrasiOrbit = el.querySelector<HTMLElement>("#integrasi .js-integrasi-orbit");
      if (integrasiOrbit) {
        gsap.fromTo(
          integrasiOrbit,
          { scale: 0.9, opacity: 0.3 },
          {
            scale: 1,
            opacity: 1,
            ease: "none",
            scrollTrigger: { trigger: "#integrasi", start: "top 90%", end: "top 35%", scrub: 0.6 },
          },
        );
      }

      // FAQ (#faq): cascade masuk sekali per baris, lalu bersihkan inline transform
      const faqItems = el.querySelectorAll<HTMLElement>("#faq .js-faq-row");
      if (faqItems.length > 0) {
        gsap.from(faqItems, {
          y: 20,
          opacity: 0,
          stagger: 0.06,
          duration: 0.55,
          ease: "itz",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: "#faq",
            start: "top 84%",
            once: true,
          },
        });
      }

      // 1 · Nav kaca saat digulir + garis kemajuan spektral.
      const nav = el.querySelector<HTMLElement>(".js-nav");
      ScrollTrigger.create({
        start: 24,
        end: "max",
        onEnter: () => {
          if (!nav) return;
          nav.style.background = "linear-gradient(160deg,rgba(16,19,26,0.72),rgba(8,9,14,0.62))";
          nav.style.borderColor = "rgba(255,255,255,0.12)";
        },
        onLeaveBack: () => {
          if (!nav) return;
          nav.style.background =
            "linear-gradient(160deg,rgba(255,255,255,0.07),rgba(255,255,255,0.02))";
          nav.style.borderColor = "rgba(255,255,255,0.10)";
        },
      });
      gsap.fromTo(
        ".js-progress",
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: "none",
          transformOrigin: "left",
          scrollTrigger: { start: 0, end: "max", scrub: 0.25 },
        },
      );

      // 2 · Judul: kata muncul dari blur saat heading masuk viewport.
      // SplitText menangani pemecahan kata (tag span agar aman di dalam <em>/<span>),
      // autoSplit menjaga pemecahan tetap benar setelah font termuat / resize,
      // dan aria default menjaga heading tetap terbaca pembaca layar.
      // Reveal per baris dengan mask (overflow clip): baris naik dari bawah garis.
      // Hanya transform → tanpa layout/paint tambahan.
      el.querySelectorAll<HTMLElement>("h2").forEach((heading) => {
        SplitText.create(heading, {
          type: "lines",
          mask: "lines",
          linesClass: "js-line",
          autoSplit: true,
          onSplit(self) {
            return gsap.from(self.lines, {
              yPercent: 110,
              rotate: 2,
              stagger: 0.09,
              duration: 1,
              ease: "itz",
              scrollTrigger: { trigger: heading, start: "top 88%", once: true },
            });
          },
        });
      });

      // 2a · Label mono: scramble sekali saat masuk viewport (hanya label teks polos).
      el.querySelectorAll<HTMLElement>(".js-label").forEach((label) => {
        if (label.children.length > 0) return;
        const finalText = label.textContent ?? "";
        ScrollTrigger.create({
          trigger: label,
          start: "top 92%",
          once: true,
          onEnter: () =>
            gsap.fromTo(
              label,
              { opacity: 0 },
              {
                opacity: 1,
                duration: 0.9,
                ease: "none",
                scrambleText: { text: finalText, chars: "01/—", speed: 0.8 },
              },
            ),
        });
      });

      // 2b' · Baris layanan: garis digambar, gambar dibuka lewat clip-path (kompositor).
      el.querySelectorAll<HTMLElement>(".js-service-card").forEach((row) => {
        const line = row.querySelector<HTMLElement>(".js-row-line");
        const img = row.querySelector<HTMLElement>(".js-row-img");
        const tl = gsap.timeline({
          scrollTrigger: { trigger: row, start: "top 88%", once: true },
        });
        if (line)
          tl.fromTo(
            line,
            { scaleX: 0 },
            { scaleX: 1, duration: 1.1, ease: "itz", transformOrigin: "left" },
            0,
          );
        if (img)
          tl.fromTo(
            img,
            { clipPath: "inset(0 0 100% 0)" },
            { clipPath: "inset(0 0 0% 0)", duration: 0.9, ease: "itz" },
            0.15,
          );
      });

      // 2c' · Wordmark footer: huruf naik berurutan, terikat scroll.
      const wordmark = el.querySelector<HTMLElement>(".js-wordmark");
      if (wordmark) {
        const split = new SplitText(wordmark, { type: "chars", tag: "span" });
        if (split.chars.length > 0) {
          gsap.set(split.chars, { display: "inline-block" });
          gsap.fromTo(
            split.chars,
            { yPercent: 105 },
            {
              yPercent: 0,
              stagger: 0.06,
              ease: "none",
              scrollTrigger: {
                trigger: wordmark,
                start: "top 100%",
                end: "top 55%",
                scrub: 0.5,
              },
            },
          );
        }
      }

      // 2b · Masalah: spotlight parallax + narasi per paragraf.
      const spot = el.querySelector<HTMLElement>(".js-masalah-spot");
      if (spot) {
        gsap.fromTo(
          spot,
          { yPercent: -4, scale: 1 },
          {
            yPercent: 10,
            scale: 1.15,
            ease: "none",
            scrollTrigger: {
              trigger: "#masalah",
              start: "top bottom",
              end: "bottom top",
              scrub: 0.6,
            },
          },
        );
      }
      const masalahLines = el.querySelector<HTMLElement>(".js-masalah-lines");
      if (masalahLines) {
        // Satu timeline scrub: paragraf → bubble, berurutan seperti film.
        // Dimulai tepat saat tirai mulai membuka (top 46%) dan selesai sebelum
        // tirai benar-benar hilang.
        const intro = gsap.timeline({
          scrollTrigger: {
            trigger: "#masalah",
            start: "top 46%",
            end: "top 4%",
            scrub: 0.55,
          },
        });
        intro
          .fromTo(
            Array.from(masalahLines.children),
            { opacity: 0, y: 24 },
            { opacity: 1, y: 0, stagger: 0.2, ease: "none" },
            0.1,
          )
          // Bubble hanya opacity: transform-nya dipakai animasi CSS/hover.
          .fromTo(
            ".mas-bubble-wrap",
            { opacity: 0 },
            { opacity: 1, stagger: 0.07, ease: "none" },
            0.18,
          );
      }

      // 2c · Masalah: spotlight mengikuti kursor (transform only).
      const masalahSection = el.querySelector<HTMLElement>("#masalah");
      const cursorGlow = el.querySelector<HTMLElement>(".js-masalah-cursor");
      if (masalahSection && cursorGlow) {
        const half = 210;
        const xTo = gsap.quickTo(cursorGlow, "x", { duration: 0.55, ease: "power3" });
        const yTo = gsap.quickTo(cursorGlow, "y", { duration: 0.55, ease: "power3" });
        const place = (event: PointerEvent) => {
          if (event.pointerType === "touch") return;
          const box = masalahSection.getBoundingClientRect();
          xTo(event.clientX - box.left - half);
          yTo(event.clientY - box.top - half);
        };
        const onEnter = (event: PointerEvent) => {
          place(event);
          gsap.to(cursorGlow, { opacity: 1, duration: 0.35, overwrite: "auto" });
        };
        const onLeave = () =>
          gsap.to(cursorGlow, { opacity: 0, duration: 0.35, overwrite: "auto" });
        masalahSection.addEventListener("pointermove", place, { passive: true });
        masalahSection.addEventListener("pointerenter", onEnter);
        masalahSection.addEventListener("pointerleave", onLeave);
        stopCursorGlow = () => {
          masalahSection.removeEventListener("pointermove", place);
          masalahSection.removeEventListener("pointerenter", onEnter);
          masalahSection.removeEventListener("pointerleave", onLeave);
        };
      }

      // 2d · Layanan (#kenali): staggered bento reveal (in/out saat scroll, tanpa duplikasi trigger).
      const kenali = el.querySelector<HTMLElement>("#kenali");
      if (kenali) {
        const serviceCards = kenali.querySelectorAll<HTMLElement>(".js-service-card");
        if (serviceCards.length > 0) {
          gsap.fromTo(
            serviceCards,
            { y: 36, opacity: 0, scale: 0.96 },
            {
              y: 0,
              opacity: 1,
              scale: 1,
              duration: 0.65,
              stagger: 0.07,
              ease: "itz",
              scrollTrigger: {
                trigger: kenali,
                start: "top 80%",
                toggleActions: "play none none reverse",
              },
            },
          );
        }
      }

      // 2e · Project Launch: masuk ala "launch" — header naik, garis ignition menyala.
      const karya = el.querySelector<HTMLElement>("#karya");
      if (karya) {
        const head = karya.querySelector<HTMLElement>(".js-launch-head");
        const line = karya.querySelector<HTMLElement>(".js-launch-line");
        const launch = { trigger: karya, start: "top 92%", end: "top 52%", scrub: 0.6 };
        const tl = gsap.timeline({ scrollTrigger: launch });
        if (head) tl.fromTo(head, { opacity: 0, y: 48 }, { opacity: 1, y: 0, ease: "none" }, 0);
        if (line) tl.fromTo(line, { scaleX: 0 }, { scaleX: 1, ease: "none" }, 0.18);
      }

      // 3 · Reveal per kelompok — di-batch agar grup yang masuk bareng
      //     mendapat satu stagger terkoordinasi (lebih sedikit ScrollTrigger).
      const revealGroups = gsap.utils
        .toArray<HTMLElement>(".js-reveal")
        .filter((group) => group.children.length > 0);
      const revealTargets = revealGroups.flatMap((group) => Array.from(group.children));
      if (revealTargets.length > 0) {
        gsap.set(revealTargets, { y: 26, opacity: 0 });
        ScrollTrigger.batch(revealGroups, {
          start: "top 86%",
          onEnter: (batch) =>
            gsap.to(
              batch.flatMap((group) => Array.from(group.children)),
              {
                y: 0,
                opacity: 1,
                duration: 0.65,
                stagger: 0.07,
                ease: "itz",
                overwrite: true,
              },
            ),
          onLeaveBack: (batch) =>
            gsap.to(
              batch.flatMap((group) => Array.from(group.children)),
              {
                y: 26,
                opacity: 0,
                duration: 0.4,
                stagger: 0.04,
                ease: "power2.in",
                overwrite: true,
              },
            ),
        });
      }

      // 4 · Hero: keluar sinematik saat digulir + parallax pointer halus.
      gsap.from(".hero-fibers", { opacity: 0, duration: 1.2, ease: "itz" });
      // H1: hanya transform, tanpa opacity, supaya langsung ter-paint (LCP).
      gsap.from(".js-hero-h1", { y: 18, duration: 0.8, ease: "itz" });

      // 4a · Opening wordmark "ITZ AI": naik + menjauh lalu mengunci
      //     (scaleX menggantikan animasi letter-spacing agar tetap transform-only).
      //     Shine ShinyText mulai di 1.2s tepat saat entrance selesai.
      gsap.from(".js-brand", {
        y: 18,
        scaleX: 1.06,
        opacity: 0,
        duration: 1.0,
        ease: "itz",
        clearProps: "transform,opacity",
      });
      const hero = el.querySelector<HTMLElement>(".js-hero");
      const heroCopy = el.querySelector<HTMLElement>(".js-hero-copy");
      if (hero && heroCopy) {
        gsap.to(heroCopy, {
          yPercent: -14,
          opacity: 0,
          ease: "none",
          scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.4 },
        });
        gsap.fromTo(
          ".js-hero-bg",
          { opacity: 1 },
          {
            // Tanpa scale: menghindari resample tekstur canvas WebGL tiap frame.
            opacity: 0.22,
            ease: "none",
            scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.6 },
          },
        );
        // Tirai tenggelam: (A) naik linear ke 0.85 lalu DITAHAN sampai Masalah
        // mencapai tengah viewport; (B) baru setelah itu meredup terbuka.
        // Jeda hitam setelah hero memberi ruang scroll ekstra untuk hold.
        const veil = el.querySelector<HTMLElement>(".js-page-veil");
        if (veil) {
          gsap
            .timeline({
              scrollTrigger: {
                trigger: hero,
                start: "top top",
                endTrigger: "#masalah",
                end: "top 50%",
                scrub: 0.5,
              },
            })
            .fromTo(veil, { opacity: 0 }, { opacity: 1, ease: "none", duration: 0.75 })
            // Hold: hitam penuh, hanya menahan jarak scroll.
            .to(veil, { opacity: 1, ease: "none", duration: 1 });
          // Fade-out baru mulai saat #masalah top di tengah layar.
          gsap.fromTo(
            veil,
            { opacity: 1 },
            {
              opacity: 0,
              ease: "none",
              immediateRender: false,
              scrollTrigger: {
                trigger: "#masalah",
                start: "top 50%",
                end: "top 8%",
                scrub: 0.5,
              },
            },
          );
        }
        // Selama tirai hitam (waktu idle), panaskan aset section berikutnya:
        // logo bubble + gambar Layanan. Reveal jadi mulus, tanpa nunggu decode.
        ScrollTrigger.create({
          trigger: "#masalah",
          start: "top 80%",
          once: true,
          onEnter: () => {
            const warm = () => {
              if (
                (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
                  ?.saveData
              )
                return;
              MAS_LOGO_BUBBLES.forEach(({ src }) => {
                const probe = document.createElement("img");
                probe.decoding = "async";
                probe.src = src;
                probe.decode?.().catch(() => {});
              });
              document.querySelectorAll<HTMLImageElement>("#kenali img").forEach((img) => {
                if (img.loading === "lazy") img.loading = "eager";
                img.decode?.().catch(() => {});
              });
            };
            if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1200 });
            else window.setTimeout(warm, 150);
          },
        });
        // GhostFibers: berhenti merender saat hero tertutup tirai / saat scroll
        // turun, TAPI hidup lagi lebih awal ketika user scroll naik dan hero
        // masih di balik tirai hitam. Jadi saat hero terlihat, ribbon sudah
        // berjalan — tidak terkesan "start ulang" setelah freeze.
        // Listener scroll langsung, bukan callback arah ScrollTrigger, supaya
        // lompatan scroll cepat dari Lenis tetap konsisten.
        let prevY = window.scrollY;
        onHeroScroll = () => {
          const y = window.scrollY;
          const goingUp = y < prevY - 1;
          prevY = y;
          const covered = y > hero.offsetHeight * 0.45;
          setHeroPaused(goingUp && y < hero.offsetHeight ? false : covered);
        };
        window.addEventListener("scroll", onHeroScroll, { passive: true });
        setHeroPaused(window.scrollY > hero.offsetHeight * 0.45);
        gsap.to(".js-hero-cue", {
          opacity: 0,
          y: 12,
          ease: "none",
          scrollTrigger: { trigger: hero, start: "top top", end: "30% top", scrub: 0.3 },
        });

        const xTo = gsap.quickTo(heroCopy, "x", { duration: 1.1, ease: "power3" });
        const yTo = gsap.quickTo(heroCopy, "y", { duration: 1.1, ease: "power3" });
        hero.addEventListener(
          "pointermove",
          (event) => {
            if (event.pointerType === "touch") return;
            const nx = event.clientX / window.innerWidth - 0.5;
            const ny = event.clientY / window.innerHeight - 0.5;
            xTo(nx * 22);
            yTo(ny * 14);
          },
          { passive: true },
        );
        hero.addEventListener("pointerleave", () => {
          xTo(0);
          yTo(0);
        });
      }

      // 5 · Pantulan kaca mengikuti pointer.
      el.querySelectorAll<HTMLElement>(".g-sheen").forEach((panel) => {
        panel.addEventListener("pointermove", (event) => {
          const point = event as PointerEvent;
          if (point.pointerType === "touch") return;
          const box = panel.getBoundingClientRect();
          panel.style.setProperty("--mx", `${point.clientX - box.left}px`);
          panel.style.setProperty("--my", `${point.clientY - box.top}px`);
        });
      });

      // 6 · Pita kapabilitas: kecepatan ikut gulir, jeda saat kursor di atasnya.
      const marquee = gsap.to(".js-marquee", {
        xPercent: -50,
        duration: 42,
        repeat: -1,
        ease: "none",
      });
      ScrollTrigger.create({
        onUpdate: (self) => {
          const boost = 1 + Math.min(Math.abs(self.getVelocity()) / 900, 2.4);
          gsap.to(marquee, { timeScale: boost, duration: 0.5, overwrite: true });
        },
      });
      const marqueeWrap = el.querySelector<HTMLElement>(".js-marquee-wrap");
      const pauseMarquee = () => gsap.to(marquee, { timeScale: 0, duration: 0.4, overwrite: true });
      const resumeMarquee = () =>
        gsap.to(marquee, { timeScale: 1, duration: 0.4, overwrite: true });
      marqueeWrap?.addEventListener("pointerenter", pauseMarquee);
      marqueeWrap?.addEventListener("pointerleave", resumeMarquee);
      stopMarquee = () => {
        marqueeWrap?.removeEventListener("pointerenter", pauseMarquee);
        marqueeWrap?.removeEventListener("pointerleave", resumeMarquee);
      };

      // 8 · Parallax material gambar.
      el.querySelectorAll<HTMLElement>(".js-material img").forEach((img) => {
        gsap.fromTo(
          img,
          { yPercent: -5, scale: 1.08 },
          {
            yPercent: 5,
            scale: 1.08,
            ease: "none",
            scrollTrigger: {
              trigger: img.parentElement,
              start: "top bottom",
              end: "bottom top",
              scrub: true,
            },
          },
        );
      });

      // 8c · Proyek: panel bergeser halus (grid catalog) + garis atas digambar.
      el.querySelectorAll<HTMLElement>(".js-project").forEach((card) => {
        gsap.fromTo(
          card,
          { y: 16 },
          {
            y: -16,
            ease: "none",
            scrollTrigger: { trigger: card, start: "top bottom", end: "bottom top", scrub: true },
          },
        );
      });

      // 8d · Proyek: tilt 3D + sorot kaca mengikuti pointer.
      el.querySelectorAll<HTMLElement>(".js-tilt").forEach((card) => {
        gsap.set(card, { transformPerspective: 1200, transformStyle: "preserve-3d" });
        const rotX = gsap.quickTo(card, "rotationX", { duration: 0.5, ease: "power2" });
        const rotY = gsap.quickTo(card, "rotationY", { duration: 0.5, ease: "power2" });
        const glare = card.querySelector<HTMLElement>(".js-glare");
        const move = (event: PointerEvent) => {
          if (event.pointerType === "touch") return;
          const box = card.getBoundingClientRect();
          const px = (event.clientX - box.left) / box.width - 0.5;
          const py = (event.clientY - box.top) / box.height - 0.5;
          rotX(-py * 6);
          rotY(px * 8);
          if (!glare) return;
          glare.style.setProperty("--gx", `${(px + 0.5) * 100}%`);
          glare.style.setProperty("--gy", `${(py + 0.5) * 100}%`);
          glare.style.opacity = "1";
        };
        const leave = () => {
          rotX(0);
          rotY(0);
          if (glare) glare.style.opacity = "0";
        };
        card.addEventListener("pointermove", move, { passive: true });
        card.addEventListener("pointerleave", leave);
      });

      // 9 · FAQ: buka/tutup native <details>; animasi fade via CSS (tanpa tween height = tanpa layout tiap frame).

      // 11 · Transisi presentasi antar-section (ala web komersil).
      el.querySelectorAll<HTMLElement>(".js-section-reveal").forEach((sec) => {
        gsap.from(sec, {
          opacity: 0,
          y: 44,
          scale: 0.985,
          duration: 0.85,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: sec,
            start: "top 84%",
            once: true,
          },
        });
      });

      // 10 · Tombol magnetik.
      el.querySelectorAll<HTMLElement>(".js-magnet").forEach((magnet) => {
        const toX = gsap.quickTo(magnet, "x", { duration: 0.45, ease: "power3" });
        const toY = gsap.quickTo(magnet, "y", { duration: 0.45, ease: "power3" });
        magnet.addEventListener("pointermove", (event) => {
          const point = event as PointerEvent;
          const box = magnet.getBoundingClientRect();
          toX((point.clientX - (box.left + box.width / 2)) * 0.28);
          toY((point.clientY - (box.top + box.height / 2)) * 0.38);
        });
        magnet.addEventListener("pointerleave", () => {
          toX(0);
          toY(0);
        });
      });
    }, el);

    // Hitung ulang posisi trigger setelah font & gambar selesai dimuat,
    // supaya start/end tidak meleset dari layout akhir.
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh, { once: true });

    return () => {
      window.removeEventListener("load", refresh);
      if (onHeroScroll) window.removeEventListener("scroll", onHeroScroll);
      stopMarquee?.();
      stopCursorGlow?.();
      ctx.revert();
      ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    };
  }, []);

  return (
    <main
      ref={root}
      id="main"
      className="obsidian-field relative isolate min-h-full overflow-x-hidden font-sans text-[#f7f8f8]"
      style={{ fontFeatureSettings: '"cv01", "ss03"' }}
    >
      <a
        href="#kenali"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-[13px] focus:text-black"
      >
        Lompat ke konten
      </a>

      {/* Vignette tepi atas/bawah untuk semua section setelah hero: statis,
          tidak menutup konten, nol biaya per frame. */}
      <div
        aria-hidden
        className="js-ambient-bg pointer-events-none fixed inset-0 -z-20 overflow-hidden bg-[#000000]"
      >
        <div
          className="js-ambient-orb absolute left-1/2 top-1/2 h-[70vmax] w-[70vmax] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-30"
          style={{
            background:
              "radial-gradient(circle, rgba(139,92,246,0.38) 0%, rgba(79,70,229,0.16) 38%, transparent 68%)",
          }}
        />
      </div>
      <div aria-hidden className="page-vignette pointer-events-none fixed inset-0 z-[38]" />
      {/* Tirai dip-to-black: hanya sekali, hero → Masalah (opening).
          pointer-events-none, opacity saja. */}
      <div
        aria-hidden
        className="js-page-veil pointer-events-none fixed inset-0 z-[40] bg-[#05060a] opacity-0"
      />
      <ClickSpark />
      <div className="js-progress fixed inset-x-0 top-0 z-[60] h-[2px] origin-left scale-x-0 bg-white/70" />

      {/* Nav kaca mengambang: link penuh di desktop, menu kartu di mobile */}
      <header className="fixed inset-x-0 top-3 z-50 px-4 md:top-4 md:px-8">
        <nav className="g-flat g-float mx-auto hidden h-[60px] w-full max-w-[1320px] items-center justify-between gap-6 rounded-full px-5 md:px-6 lg:flex">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-8 bottom-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-30"
          />
          <Link href="/" className="text-[15px] font-semibold">
            ITZ AI
          </Link>
          <div className="ml-auto flex items-center gap-8">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={active === item.href ? "true" : undefined}
                className={`${NAVLINK} font-light ${active && active !== item.href ? "opacity-40" : ""}`}
              >
                {item.label}
              </a>
            ))}
          </div>
        </nav>
        <div className="lg:hidden">
          <CardNav
            logo={<span className="text-[15px] font-semibold">ITZ AI</span>}
            logoHref="/"
            linkComponent={Link}
            items={[
              {
                label: "Jelajahi",
                description: "Bagian utama landing page.",
                links: NAV.map((item) => ({ label: item.label, href: item.href })),
              },
              {
                label: "Coba langsung",
                description: "Lihat ITZ AI bekerja.",
                links: [
                  { label: "Discovery", href: "/chat" },
                  { label: "FAQ", href: "#faq" },
                ],
              },
            ]}
            theme="dark"
            surface="glass"
            maxWidth={1320}
            accentColor="#fafafa"
            menuLabel={false}
            intro={false}
            cardEffect="rise"
          />
        </div>
      </header>

      {/* 1 · Hero: gambar iridescent jadi latar, konten mengapung di atasnya */}
      <section className="js-hero relative flex min-h-[100svh] flex-col justify-center overflow-hidden pb-20 pt-[calc(env(safe-area-inset-top,0px)+8rem)] md:pb-28 md:pt-40">
        <div aria-hidden className="js-hero-bg pointer-events-none absolute inset-0 -z-10">
          <div className="hero-fibers absolute inset-0">
            <GhostFibers
              glowColor="#8b5cf6"
              secondaryColor="#4f46e5"
              lineColor="#cbd5e1"
              gradient="depth"
              fiberStyle="lines"
              speed={0.35}
              twist={1.1}
              thickness={1}
              threads={32}
              glow={0.7}
              brightness={1}
              vignette={0.4}
              particles={0}
              sparkle={0}
              mouseInteraction
              hoverEffect="part"
              pulseOnClick={false}
              paused={heroPaused}
            />
          </div>
          {/* Vignette + fade hitam — satu layer, bukan tiga, supaya komposit
              di atas canvas tiap frame lebih murah. */}
          <div className="hero-vignette absolute inset-0" />
        </div>

        <div className={`${HEADLINE} js-hero-copy relative isolate text-center`}>
          <div className="js-brand relative">
            <ShinyText
              text="ITZ AI"
              color="#c7ccd4"
              shineColor="#ffffff"
              speed={3.6}
              delay={1.2}
              angle={115}
              shineWidth={24}
              softness={0.9}
              direction="right"
              className={BRANDLABEL}
            />
          </div>
          {/* H1 dan paragraf hero sengaja tampil langsung (bukan opacity:0) agar LCP
              tidak tertahan animasi entrance. Gerak hanya transform. */}
          <h1 className={`${H1} js-hero-h1 relative mt-4`}>
            Hadirkan Kecerdasan AI ke dalam Bisnis Anda.
          </h1>
          <p className={`${BODY} mx-auto mt-5 max-w-[54ch]`}>
            Sambungkan AI ke aplikasi Anda, atau bangun aplikasi baru yang berdiri di atasnya,
            sesuai kebutuhan integrasi maupun pengembangan khusus bisnis Anda.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <span className="js-magnet inline-flex">
              <StarBorder
                as={Link}
                href="/chat"
                color="#ffffff"
                trailColor="#ffffff"
                backgroundColor="rgba(255,255,255,0.12)"
                textColor="#ffffff"
                borderColor="rgba(255,255,255,0.3)"
                duration={6}
                thickness={1}
                radius={999}
                glow={0.55}
                className="transition-transform duration-300 hover:scale-[1.04]"
              >
                Mulai discovery
              </StarBorder>
            </span>
          </div>
        </div>

        <div
          aria-hidden
          className="js-hero-cue pointer-events-none absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 md:flex"
        >
          <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/35">
            scroll
          </span>
          <span className="relative h-12 w-px overflow-hidden bg-white/10">
            <span className="hero-cue-run absolute inset-x-0 top-0 h-4 bg-gradient-to-b from-transparent via-white/70 to-transparent" />
          </span>
        </div>
      </section>

      {/* 2 · Strip kapabilitas */}
      <section className="relative isolate border-y border-white/[0.08] py-8">
        {/* fade simetris di belakang marquee biar tak ada pita gelap */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-[1] h-24 bg-[linear-gradient(180deg,#05060a,transparent)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-[1] h-24 bg-[linear-gradient(0deg,#05060a,transparent)]"
        />
        <p className={`${SHELL} text-center text-[12px] tracking-[0.02em] text-white/50`}>
          Kapabilitas yang bisa dibawa ke bisnis Anda
        </p>
        <div className="group mt-5 flex overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_22%,black_78%,transparent)]">
          <div className="js-marquee-wrap flex w-full overflow-hidden">
            <div className="js-marquee flex shrink-0 items-center gap-14 pr-14 text-[14px] text-white/60">
              {[...STRIP, ...STRIP].map((item, i) => (
                <span
                  key={`${item}-${i}`}
                  className="whitespace-nowrap"
                  aria-hidden={i >= STRIP.length}
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Jeda hitam + fade bertopeng antara hero dan Masalah.
          CSS murni (tanpa JS/opacity gate) supaya tidak menambah biaya LCP. */}
      <div aria-hidden className="relative h-[32vh] overflow-hidden bg-[#05060a] md:h-[40vh]">
        <div className="absolute inset-x-0 top-0 h-full bg-[linear-gradient(180deg,rgba(139,92,246,0.10),transparent_72%)] [mask-image:linear-gradient(180deg,black,transparent)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(167,139,250,0.22),transparent)]" />
      </div>

      {/* 3 · Masalah: cinematic, storytelling */}
      <section
        id="masalah"
        className="relative isolate scroll-mt-28 overflow-hidden border-b border-white/[0.06] bg-[#05060a]/55 py-16 md:py-24"
      >
        {/* Latar sinematik: foto section + spotlight violet + fade tepi */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="js-masalah-spot absolute inset-0 origin-center bg-[radial-gradient(75%_55%_at_50%_-5%,rgba(139,92,246,0.18),transparent_62%)]" />
          <div className="absolute inset-x-0 top-0 h-48 bg-[linear-gradient(180deg,#05060a,transparent)]" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-[linear-gradient(0deg,#05060a,transparent)]" />
          <div className="absolute left-1/2 top-0 h-px w-[70%] -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(167,139,250,0.5),transparent)]" />
        </div>

        {/* Spotlight mengikuti kursor (radial gradient lembut tanpa CSS blur filter) */}
        <div
          aria-hidden
          className="js-masalah-cursor pointer-events-none absolute left-0 top-0 -z-[1] h-[420px] w-[420px] rounded-full opacity-0"
          style={{ background: "radial-gradient(circle,rgba(139,92,246,0.18),transparent 68%)" }}
        />

        {/* Bubble logo model AI (kiri & kanan, desktop) */}
        <div aria-hidden className="pointer-events-none absolute inset-0 hidden lg:block">
          {MAS_LOGO_BUBBLES.map((b) => (
            <div
              key={b.name}
              className="mas-bubble-wrap pointer-events-auto absolute"
              style={{ position: "absolute", ...b.style }}
              title={b.name}
            >
              <div className={`mas-bubble ${b.size}`} style={{ animationDelay: b.delay }}>
                <span
                  className="block bg-white/85"
                  style={{
                    width: "46%",
                    height: "46%",
                    maskImage: `url(${b.src})`,
                    WebkitMaskImage: `url(${b.src})`,
                    maskSize: "contain",
                    WebkitMaskSize: "contain",
                    maskRepeat: "no-repeat",
                    WebkitMaskRepeat: "no-repeat",
                    maskPosition: "center",
                    WebkitMaskPosition: "center",
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className={SHELL}>
          <div className="mx-auto max-w-[1000px] text-center">
            <p className={`${LABEL} mb-8`}>Masalah</p>
            <h2 className={`${H2}`}>Apakah infrastruktur bisnis Anda siap menghadapi era AI?</h2>
          </div>

          {/* Narasi */}
          <div className="mt-14">
            <div className="js-masalah-lines mx-auto max-w-[62ch] space-y-5 text-center text-[18px] leading-[1.75] text-white/60 md:text-[19px]">
              <p>
                Mengelola operasional dan menyatukan informasi dari banyak sistem terasa makin berat
                bila dikerjakan manual, sementara pekerjaan berulang terus menyita waktu tim setiap
                hari.
              </p>
              <p className="text-white/80">
                <ShinyText
                  text="ITZ AI menyatukan AI dengan sistem bisnis Anda."
                  className="font-semibold"
                  color="#dfe3ea"
                  shineColor="#ffffff"
                  speed={3.2}
                  delay={0.4}
                  angle={110}
                  shineWidth={22}
                  softness={0.9}
                />
              </p>
              <p>
                Kami menyambungkan AI ke sistem yang sudah berjalan atau membangun aplikasi baru
                berbasis AI, supaya alur kerja jadi lebih cepat dan tidak lagi dikerjakan manual.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5 · Apa yang bisa ITZ AI lakukan: daftar layanan bergaya editorial */}
      <section
        id="kenali"
        className="js-section-reveal scroll-mt-28 bg-[#0c0c0c]/70 py-20 md:py-32"
      >
        <div className={SHELL}>
          <div className="grid gap-10 md:grid-cols-[1fr_2.2fr] md:gap-16">
            <p className={LABEL}>Layanan</p>
            <div>
              <h2 className={H2}>Apa yang bisa ITZ AI lakukan.</h2>
              <p className="mt-8 max-w-[56ch] text-[17px] leading-[1.7] text-white/55 md:text-[18px]">
                Layanan kami merancang sekaligus menerapkan solusi AI: chatbot, basis pengetahuan,
                otomasi proses bisnis, integrasi API, sampai sistem multi-agen. Semuanya disesuaikan
                dengan kebutuhan dan kesiapan sistem yang Anda miliki.
              </p>
            </div>
          </div>
          <div className="js-layanan-pop mt-16 border-b border-white/[0.12] md:mt-24">
            {SERVICES.map((service, idx) => {
              const Icon = service.icon;
              const stepNum = String(idx + 1).padStart(2, "0");
              return (
                <article
                  key={service.title}
                  className="js-service-card group relative grid items-center gap-6 py-8 transition-colors duration-500 hover:bg-white/[0.03] md:grid-cols-[90px_1.2fr_1fr_220px] md:gap-10 md:px-4 md:py-10"
                >
                  <span
                    aria-hidden
                    className="js-row-line absolute inset-x-0 top-0 h-px bg-white/[0.14]"
                  />
                  <span className="font-mono text-[12px] tracking-[0.2em] text-white/35 transition-colors duration-300 group-hover:text-white">
                    {stepNum}
                  </span>
                  <h3 className="flex items-center gap-4 text-[clamp(1.5rem,2.6vw,2.5rem)] font-medium leading-[1.05] tracking-[-0.04em] text-white">
                    <Icon
                      className="size-6 shrink-0 text-white/40 transition-colors duration-300 group-hover:text-white"
                      strokeWidth={1.5}
                    />
                    {service.title}
                  </h3>
                  <p className="text-[15px] leading-[1.65] text-white/55 transition-colors duration-300 group-hover:text-white/80">
                    {service.body}
                  </p>
                  {service.material && (
                    <div className="js-row-img relative aspect-[16/10] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0c0c] md:justify-self-end md:w-full">
                      <Image
                        src={service.material}
                        alt={service.title}
                        fill
                        sizes="(min-width:768px) 220px, 90vw"
                        quality={90}
                        className="object-cover grayscale transition-[transform,filter] duration-700 ease-out group-hover:scale-105 group-hover:grayscale-0"
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5b · Integrasi: peta orbit — latar luar angkasa full-bleed */}
      <section
        id="integrasi"
        className="js-section-reveal relative isolate scroll-mt-28 overflow-hidden bg-[#06070d]/55 py-14 md:py-20"
      >
        {/* Bintang + gelap pekat, melebar sampai tepi kiri/kanan halaman. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <Stars />
          <div className="absolute inset-0 bg-[radial-gradient(58%_68%_at_50%_58%,rgba(76,29,149,0.22),transparent_72%)]" />
          {/* Vignette hitam kiri/kanan menyatu dengan tepi; atas/bawah memudar. */}
          <div className="absolute inset-y-0 left-0 w-1/5 bg-gradient-to-r from-[#05060a] to-transparent" />
          <div className="absolute inset-y-0 right-0 w-1/5 bg-gradient-to-l from-[#05060a] to-transparent" />
          <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#05060a] to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#05060a] to-transparent" />
        </div>

        <div className={SHELL}>
          <div className="mx-auto max-w-[900px] text-center">
            <p className={`${LABEL} mb-8`}>Integrasi</p>
            <h2 className={H2}>Integrasikan AI ke dalam aplikasi Anda.</h2>
            <p className="mx-auto mt-8 max-w-[56ch] text-center text-[17px] leading-[1.7] text-white/55 md:text-[18px]">
              Sambungkan AI ke chat, dokumen, sampai pembayaran, supaya seluruh alat kerja Anda
              terhubung.
            </p>
          </div>
          <div className="js-integrasi-orbit mt-12 md:mt-16">
            <IntegrationOrbit items={INTEGRATIONS} />
          </div>
        </div>
      </section>

      {/* 6 · Project Launch: proyek yang sudah jalan */}
      <section
        id="karya"
        className="js-section-reveal relative isolate scroll-mt-28 overflow-hidden bg-[#070913]/55 py-14 md:py-20"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.07),transparent_60%)]"
        />
        <div className={SHELL}>
          <div className="js-launch-head grid gap-10 md:grid-cols-[1fr_2.2fr] md:gap-16">
            <p className={LABEL}>Project</p>
            <h2 className={`${H2}`}>Sistem yang sudah jalan, lengkap dengan operasionalnya.</h2>
          </div>
          <div className="js-launch-line mt-12 h-px w-full origin-left scale-x-0 bg-white/20" />
          <div className="relative mt-16 h-[420px] w-full md:mt-24 md:h-[560px]">
            <FlexCarousel
              items={SHOWCASE_ITEMS}
              preset="liquid"
              intro="rise"
              cardHeight={0.5}
              gap={12}
              squeeze={0.2}
              focusOnClick
              captions
            />
          </div>
        </div>
      </section>

      {/* 7 · FAQ: dua kolom editorial, akordeon terisolasi tanpa reflow berat */}
      <section
        id="faq"
        className="js-section-reveal relative isolate scroll-mt-28 overflow-hidden bg-[#08070f]/55 py-14 md:py-20"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_bottom_right,rgba(139,92,246,0.07),transparent_55%)]"
        />
        <div className={SHELL}>
          <div className="grid gap-10 md:grid-cols-[1fr_2.2fr] md:gap-16">
            <div>
              <p className={LABEL}>FAQ</p>
              <h2 className={`${H2} mt-8`}>Kami punya jawabannya.</h2>
            </div>
            <FaqSection items={FAQ} />
          </div>
        </div>
      </section>

      {/* 8 · CTA Penawaran & Proses Kerja ITZ AI */}
      <section className="js-section-reveal relative isolate overflow-hidden bg-[#05060a]/60 py-20 text-center md:py-28">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(125,211,252,0.16),rgba(139,92,246,0.08)_48%,transparent_74%)]"
        />
        <div className={`${SHELL} relative`}>
          <p className={`${LABEL} relative`}>
            <ShinyText text="Penawaran & Proses Kerja" speed={4} />
          </p>
          <h2 className={`${H2} relative mx-auto mt-8 max-w-[16ch]`}>
            Siap mengotomasi pekerjaan yang berulang?
          </h2>
          <p className="relative mx-auto mt-6 max-w-[58ch] text-center text-[17px] leading-[1.7] text-white/55 md:text-[18px]">
            Dari pemetaan alur, pilihan paket integrasi atau aplikasi penuh, sampai serah terima di
            produksi—satu proses kerja yang jelas dengan satu pintu tanggung jawab.
          </p>
          <div className="relative mt-12 md:mt-14">
            <CtaProcessStepper />
          </div>
          <p className="relative mt-7 font-mono text-[11px] uppercase tracking-[0.16em] text-white/40">
            Cakupan & biaya transparan · Tanpa bongkar sistem lama · Opsi cloud sendiri
          </p>
        </div>
      </section>

      {/* 9 · Footer: 4 kolom + bilah legal (pola referensi) */}
      <footer className="overflow-hidden border-t border-white/[0.12]">
        <div
          className={`${SHELL} grid gap-10 py-14 text-[12px] md:grid-cols-[1.8fr_1fr_1fr_1fr] md:py-16`}
        >
          <div>
            <div className="text-[15px] font-semibold">ITZ AI</div>
            <p className="mt-4 max-w-[28ch] text-[13px] leading-[1.7] text-white/45">
              AI yang menyatu dengan sistem dan cara kerja sehari-hari, sampai benar-benar dipakai.
            </p>
          </div>
          <div>
            <p className="text-[12px] text-white/40">Layanan</p>
            <ul className="mt-4 space-y-2.5 text-[13px]">
              {SERVICES.slice(0, 3).map((service) => (
                <li key={service.title}>
                  <a href="#kenali" className="text-white/65 transition-colors hover:text-white">
                    {service.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-[12px] text-white/40">Proyek</p>
            <ul className="mt-4 space-y-2.5 text-[13px]">
              {PROJECTS.map((project) => (
                <li key={project.name}>
                  <a href="#karya" className="text-white/65 transition-colors hover:text-white">
                    {project.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-[12px] text-white/40">Kontak</p>
            <ul className="mt-4 space-y-2.5 text-[13px]">
              <li>
                <a
                  href={CONTACT}
                  className="inline-flex items-center gap-2 text-white/65 transition-colors hover:text-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logos/gmail.svg" alt="" width={16} height={16} className="h-4 w-4" />
                  Gmail
                </a>
              </li>
              <li>
                <a
                  href="https://wa.me/6287776445013"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-white/65 transition-colors hover:text-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logos/whatsapp.svg"
                    alt=""
                    width={16}
                    height={16}
                    className="h-4 w-4"
                  />
                  WhatsApp
                </a>
              </li>
              <li>
                <Link
                  href="/chat"
                  prefetch={false}
                  className="text-white/65 transition-colors hover:text-white"
                >
                  Discovery
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/[0.07] py-6">
          <div
            className={`${SHELL} flex flex-col gap-2 text-[12px] text-white/35 sm:flex-row sm:items-center sm:justify-between`}
          >
            <p className="font-mono uppercase tracking-[0.14em]">© 2026 ITZ AI</p>
            <p>
              By{" "}
              <a href={CONTACT} className="text-white/55 transition-colors hover:text-white">
                Mochammad Ginata Febryansyah
              </a>
            </p>
          </div>
        </div>
        <div
          aria-hidden
          className="js-wordmark select-none whitespace-nowrap text-center font-heading text-[clamp(5rem,26vw,24rem)] font-medium leading-[0.8] tracking-[-0.07em] text-white/[0.06] [mask-image:linear-gradient(to_bottom,black_40%,transparent)]"
        >
          ITZ AI
        </div>
      </footer>
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import ItzLoadingScreen from "./ItzLoadingScreen";

/** Splash screen ringan saat halaman pertama kali dimuat, lalu memudar halus. */
export default function SplashScreen() {
  const [phase, setPhase] = useState<"visible" | "fading" | "done">("visible");

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPhase("done");
      return;
    }

    const fadeTimer = window.setTimeout(() => setPhase("fading"), 550);
    const doneTimer = window.setTimeout(() => setPhase("done"), 880);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "done") return null;

  return <ItzLoadingScreen fading={phase === "fading"} />;
}

import type { Metadata } from "next";
import Landing from "@/components/landing/landing";

// Halaman server tipis: metadata tetap di sini, seluruh animasi GSAP ada di komponen klien.
export const metadata: Metadata = {
  title: {
    absolute: "ITZ AI — Sistem AI & RAG oleh Mochammad Ginata Febryansyah",
  },
  description:
    "ITZ AI oleh Mochammad Ginata Febryansyah (ItzFebry): merancang, membangun, dan mengoperasikan sistem AI untuk bisnis, mulai dari chatbot RAG berbasis data sendiri hingga otomasi alur kerja.",
  alternates: {
    canonical: "/",
  },
};

export default function RootPage() {
  return <Landing />;
}

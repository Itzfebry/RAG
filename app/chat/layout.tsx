import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Konsultasi AI & Discovery",
  description:
    "Mulai sesi konsultasi bisnis dengan ITZ AI untuk memetakan masalah operasional, Berkas Kerja, dan Brief Proyek secara terarah.",
  alternates: {
    canonical: "/chat",
  },
};

/* Samakan warna chrome browser (address bar / status bar) dengan latar chat
   supaya tidak ada kontras kasar antara browser dan aplikasi. */
export const viewport: Viewport = {
  themeColor: "#05060a",
  colorScheme: "dark",
};

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return children;
}

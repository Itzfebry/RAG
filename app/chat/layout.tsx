import type { Viewport } from "next";

/* Samakan warna chrome browser (address bar / status bar) dengan latar chat
   supaya tidak ada kontras kasar antara browser dan aplikasi. */
export const viewport: Viewport = {
  themeColor: "#faf8f4",
  colorScheme: "light",
};

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return children;
}

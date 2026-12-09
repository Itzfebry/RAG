import type { Metadata } from "next";
import MotionProvider from "@/components/motion-provider";

export const metadata: Metadata = {
  title: "Asisten AI",
  description:
    "Asisten AI personal dengan basis pengetahuan, riwayat chat, slash command, dan analisis dokumen.",
};

export default function AssistantLayout({ children }: { children: React.ReactNode }) {
  return <MotionProvider>{children}</MotionProvider>;
}

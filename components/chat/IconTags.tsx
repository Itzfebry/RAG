"use client";

import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Boxes,
  Brain,
  Briefcase,
  Building2,
  CalendarCheck,
  Car,
  Coffee,
  Cpu,
  CreditCard,
  Globe,
  GraduationCap,
  HardHat,
  HeartPulse,
  MessageCircle,
  MessageSquare,
  Package,
  Plane,
  Plug,
  Scissors,
  Shirt,
  ShoppingCart,
  Smartphone,
  Sprout,
  Store,
  Truck,
  Users,
  UtensilsCrossed,
  Wallet,
  WashingMachine,
  Zap,
} from "lucide-react";

/** Satu tag = ikon + label + satu warna solid (bukan aksen transparan). */
interface TagStyle {
  icon: LucideIcon;
  label: string;
  color: string;
}

const TAGS: Record<string, TagStyle> = {
  // Industri / jenis usaha
  kafe: { icon: Coffee, label: "Kafe", color: "#B45309" },
  restoran: { icon: UtensilsCrossed, label: "Kuliner", color: "#B91C1C" },
  toko: { icon: Store, label: "Toko", color: "#0E7490" },
  fashion: { icon: Shirt, label: "Fashion", color: "#BE185D" },
  laundry: { icon: WashingMachine, label: "Laundry", color: "#0369A1" },
  salon: { icon: Scissors, label: "Salon", color: "#A21CAF" },
  kesehatan: { icon: HeartPulse, label: "Kesehatan", color: "#047857" },
  pendidikan: { icon: GraduationCap, label: "Pendidikan", color: "#1D4ED8" },
  properti: { icon: Building2, label: "Properti", color: "#4338CA" },
  bengkel: { icon: Car, label: "Otomotif", color: "#374151" },
  travel: { icon: Plane, label: "Travel", color: "#0891B2" },
  logistik: { icon: Truck, label: "Logistik", color: "#C2410C" },
  pertanian: { icon: Sprout, label: "Pertanian", color: "#4D7C0F" },
  jasa: { icon: Briefcase, label: "Jasa", color: "#7C3AED" },
  konstruksi: { icon: HardHat, label: "Konstruksi", color: "#92400E" },
  teknologi: { icon: Cpu, label: "Teknologi", color: "#0F766E" },
  // Kebutuhan / platform
  web: { icon: Globe, label: "Web", color: "#2563EB" },
  mobile: { icon: Smartphone, label: "Mobile", color: "#6D28D9" },
  ai: { icon: Brain, label: "AI", color: "#9333EA" },
  chatbot: { icon: MessageCircle, label: "Chatbot", color: "#0D9488" },
  otomasi: { icon: Zap, label: "Otomasi", color: "#EA580C" },
  integrasi: { icon: Plug, label: "Integrasi", color: "#475569" },
  dashboard: { icon: BarChart3, label: "Dashboard", color: "#16A34A" },
  ecommerce: { icon: ShoppingCart, label: "E-commerce", color: "#E11D48" },
  pos: { icon: CreditCard, label: "POS/Kasir", color: "#9A3412" },
  crm: { icon: Users, label: "CRM", color: "#2563EB" },
  erp: { icon: Boxes, label: "ERP", color: "#7E22CE" },
  pembayaran: { icon: Wallet, label: "Pembayaran", color: "#15803D" },
  whatsapp: { icon: MessageSquare, label: "WhatsApp", color: "#16A34A" },
  booking: { icon: CalendarCheck, label: "Booking", color: "#DB2777" },
  inventory: { icon: Package, label: "Stok", color: "#A16207" },
};

/** Sinonim (termasuk istilah Inggris) -> tag kanonik di atas. */
const SYNONYMS: Record<string, string> = {
  cafe: "kafe",
  kopi: "kafe",
  coffee: "kafe",
  coffee_shop: "kafe",
  kuliner: "restoran",
  makanan: "restoran",
  food: "restoran",
  resto: "restoran",
  retail: "toko",
  ritel: "toko",
  minimarket: "toko",
  shop: "toko",
  pakaian: "fashion",
  butik: "fashion",
  clothing: "fashion",
  kecantikan: "salon",
  barbershop: "salon",
  beauty: "salon",
  klinik: "kesehatan",
  apotek: "kesehatan",
  health: "kesehatan",
  sekolah: "pendidikan",
  kursus: "pendidikan",
  education: "pendidikan",
  real_estate: "properti",
  property: "properti",
  otomotif: "bengkel",
  mobil: "bengkel",
  wisata: "travel",
  hotel: "travel",
  penginapan: "travel",
  tourism: "travel",
  pengiriman: "logistik",
  ekspedisi: "logistik",
  kurir: "logistik",
  agrikultur: "pertanian",
  agriculture: "pertanian",
  servis: "jasa",
  service: "jasa",
  konsultan: "jasa",
  kontraktor: "konstruksi",
  construction: "konstruksi",
  startup: "teknologi",
  software: "teknologi",
  website: "web",
  situs: "web",
  landing_page: "web",
  android: "mobile",
  ios: "mobile",
  app: "mobile",
  aplikasi: "mobile",
  kecerdasan_buatan: "ai",
  artificial_intelligence: "ai",
  bot: "chatbot",
  automation: "otomasi",
  api: "integrasi",
  integration: "integrasi",
  analitik: "dashboard",
  laporan: "dashboard",
  reporting: "dashboard",
  marketplace: "ecommerce",
  toko_online: "ecommerce",
  olshop: "ecommerce",
  kasir: "pos",
  payment: "pembayaran",
  payments: "pembayaran",
  wa: "whatsapp",
  chat: "whatsapp",
  reservasi: "booking",
  reservation: "booking",
  stock: "inventory",
  stok: "inventory",
  gudang: "inventory",
  warehouse: "inventory",
};

function resolveStyle(key: string): TagStyle | null {
  const canon = TAGS[key] ? key : SYNONYMS[key];
  return canon ? TAGS[canon] : null;
}

/**
 * Strip chip solid untuk konteks yang ditulis AI di awal balasan.
 * `keys` berasal dari `parseIconMarker`; tag tak dikenal diabaikan diam-diam.
 */
export function IconStrip({ keys }: { keys: string[] }) {
  const items: TagStyle[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const style = resolveStyle(key);
    if (style && !seen.has(style.label)) {
      seen.add(style.label);
      items.push(style);
    }
  }
  if (!items.length) return null;

  return (
    <div
      className="mb-3 flex flex-wrap items-center gap-1.5"
      aria-label="Konteks bisnis yang terdeteksi"
    >
      {items.map((t) => {
        const Icon = t.icon;
        return (
          <span
            key={t.label}
            title={t.label}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] tracking-[0.04em] text-white/85 backdrop-blur-sm transition-colors hover:border-white/25"
          >
            <span
              aria-hidden
              className="inline-flex size-4 items-center justify-center rounded-full"
              style={{ backgroundColor: `${t.color}33`, color: "#e2e8f0" }}
            >
              <Icon className="size-2.5 shrink-0" strokeWidth={2.2} />
            </span>
            {t.label}
          </span>
        );
      })}
    </div>
  );
}

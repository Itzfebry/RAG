import { Bot, Boxes, Database, MessagesSquare, Network, Workflow, Wrench } from "lucide-react";

export const CONTACT = "mailto:sineecore@gmail.com?subject=Discovery%20proyek%20AI";

export const NAV = [
  { href: "#masalah", label: "Masalah" },
  { href: "#kenali", label: "Layanan" },
  { href: "#integrasi", label: "Integrasi" },
  { href: "#karya", label: "Project" },
  { href: "#faq", label: "FAQ" },
];

export const STRIP = [
  "AI Integration",
  "Chatbot",
  "Otomasi Dokumen",
  "RAG & Basis Pengetahuan",
  "Dashboard",
  "Otomasi Pembayaran",
  "Voice AI",
  "Workflow",
];

export const CAPABILITIES = [
  {
    icon: MessagesSquare,
    step: "01",
    title: "AI Chatbot",
    body: "Chatbot dengan identitas, gaya bicara, dan instruksi tersendiri, siap dipasang di web, WhatsApp, atau Telegram.",
    img: "/landing/layanan-chatbot.webp",
  },
  {
    icon: Database,
    step: "02",
    title: "RAG & Knowledge AI",
    body: "Dokumen dipecah jadi chunk, di-embed, disimpan di pgvector, dicari dengan cosine HNSW. Jawaban disertai sumbernya.",
    img: "/landing/layanan-rag.webp",
  },
  {
    icon: Workflow,
    step: "03",
    title: "AI Automation",
    body: "AI memanggil tool dan API yang benar-benar berjalan: mencatat transaksi, menyusun laporan, mengirim notifikasi ke sistem yang sudah jalan.",
    img: "/landing/layanan-automation.webp",
  },
  {
    icon: Bot,
    step: "04",
    title: "AI Agent",
    body: "Agen yang memutuskan sendiri kapan perlu bertanya, kapan memanggil tool, dan kapan berhenti.",
    img: "/landing/layanan-agent.webp",
  },
  {
    icon: Network,
    step: "05",
    title: "Multi-Agent System",
    body: "Beberapa agen dengan peran berbeda bekerja dari satu perintah bahasa alami, saling menyerahkan hasil.",
    img: "/landing/layanan-multiagent.webp",
  },
  {
    icon: Wrench,
    step: "06",
    title: "AI API Integration",
    body: "AI disambungkan ke sistem yang sudah berjalan lewat REST, webhook, atau konektor, tanpa perlu membongkar aplikasi lama.",
    img: "/landing/layanan-api.webp",
  },
];

export const ACCORDION_ITEMS = CAPABILITIES.map(({ title, img }) => ({
  image: img,
  label: title,
  alt: title,
}));

export const MAS_LOGO_BUBBLES = [
  {
    name: "OpenAI",
    src: "/logos/llm-openai.svg",
    size: "size-20",
    delay: "0s",
    style: { left: "5%", top: "30%" },
  },
  {
    name: "Anthropic",
    src: "/logos/llm-anthropic.svg",
    size: "size-16",
    delay: "1.2s",
    style: { left: "12%", top: "54%" },
  },
  {
    name: "DeepSeek",
    src: "/logos/llm-deepseek.svg",
    size: "size-14",
    delay: "2.4s",
    style: { left: "4%", top: "72%" },
  },
  {
    name: "Google Gemini",
    src: "/logos/llm-googlegemini.svg",
    size: "size-20",
    delay: "0.6s",
    style: { right: "5%", top: "26%" },
  },
  {
    name: "Mistral",
    src: "/logos/llm-mistralai.svg",
    size: "size-16",
    delay: "1.8s",
    style: { right: "12%", top: "52%" },
  },
  {
    name: "Meta",
    src: "/logos/llm-meta.svg",
    size: "size-14",
    delay: "3s",
    style: { right: "4%", top: "70%" },
  },
];

export const INTEGRATIONS = [
  // Sosial media
  { name: "Instagram", logo: "/logos/instagram.svg" },
  { name: "TikTok", logo: "/logos/tiktok.svg" },
  // Chat & kolaborasi
  { name: "WhatsApp", logo: "/logos/whatsapp.svg" },
  { name: "Telegram", logo: "/logos/telegram.svg" },
  { name: "Discord", logo: "/logos/discord.svg" },
  { name: "Microsoft Teams", logo: "/logos/microsoft-teams.svg" },
  // Dokumen & penyimpanan
  { name: "Google Sheets", logo: "/logos/google-sheets.svg" },
  { name: "Excel", logo: "/logos/excel.svg" },
  { name: "Google Drive", logo: "/logos/google-drive.svg" },
  { name: "OneDrive", logo: "/logos/onedrive.svg" },
  // Penjadwalan & pengembangan
  { name: "Google Calendar", logo: "/logos/google-calendar.svg" },
  { name: "GitHub", logo: "/logos/github.svg" },
  // E-commerce & pembayaran
  { name: "Shopee", logo: "/logos/shopee.svg" },
  { name: "Midtrans", logo: null },
  { name: "Xendit", logo: "/logos/xendit.svg" },
];

export const SERVICES = [
  {
    icon: Boxes,
    title: "Aplikasi AI end-to-end",
    body: "Kami tangani mulai dari pemetaan masalah, arsitektur, pembuatan, sampai sistem dipakai tim Anda.",
    material: "/landing/layanan-agent.webp",
  },
  {
    icon: MessagesSquare,
    title: "Chatbot & basis pengetahuan",
    body: "Menjawab pertanyaan pelanggan atau tim langsung dari dokumen, SOP, dan katalog produk Anda.",
    material: "/landing/layanan-chatbot.webp",
  },
  {
    icon: Database,
    title: "RAG & pencarian semantik",
    body: "Mencari jawaban akurat di dalam arsip dokumen internal perusahaan Anda, lengkap dengan sumbernya.",
    material: "/landing/layanan-rag.webp",
  },
  {
    icon: Workflow,
    title: "Otomasi alur kerja",
    body: "Mengambil alih pekerjaan berulang: membaca dokumen masuk, mencatat data, menyusun laporan rutin, dan mengirim notifikasi ke tim.",
    material: "/landing/layanan-automation.webp",
  },
  {
    icon: Wrench,
    title: "Integrasi API & sistem lama",
    body: "Menyambungkan AI ke kasir, database, dan layanan yang sudah Anda pakai lewat API atau webhook tanpa membongkar sistem lama.",
    material: "/landing/layanan-api.webp",
  },
  {
    icon: Bot,
    title: "Orchestrator multi-agen",
    body: "Mengatur beberapa peran AI untuk alur kerja kompleks, lengkap dengan batasan akses, catatan aktivitas, dan kontrol biaya token.",
    material: "/landing/layanan-multiagent.webp",
  },
];

// Sumber gambar carousel di section Project (kartu grid-nya sudah dihapus).
export const PROJECTS = [
  {
    name: "UMKM-AI",
    tag: "Platform keuangan & analisis bisnis",
    body: "Pencatatan transaksi, utang-piutang, laporan dengan ekspor CSV/Excel/PDF, dan AI Finance Analyst yang membaca kondisi bisnis langsung dari angka aktual.",
    stack: "Next.js 15, Drizzle, PostgreSQL, Auth.js, Cloudflare R2",
    image: "/landing/project-umkmai.png",
  },
  {
    name: "Axtra",
    tag: "AI Agent & Orchestrator multi-model di Telegram",
    body: "Chat multi-mode dengan memori personal yang dicari secara semantik, multi-provider LLM, riset web, pembuatan gambar, jurnal, jadwal, PWA + Telegram, dan beranda orchestrator.",
    stack: "Next.js, FastAPI, Supabase + pgvector",
    image: "/landing/project-axtra.png",
  },
  {
    name: "ITZ AI Chat",
    tag: "Chatbot dengan RAG & Knowledge AI multi-model",
    body: "Chat streaming dengan panel admin penuh: pengetahuan per kategori, chunking, embedding asimetris, prompt anti-halusinasi, kuota, dan tagihan otomatis.",
    stack: "Next.js, FastAPI, SSE, PostgreSQL + pgvector",
    image: "/landing/project-itzai.png",
  },
];

export const OFFER_WHATSAPP =
  "https://wa.me/6287776445013?text=Halo%20ITZ%20AI%2C%20saya%20ingin%20mendiskusikan%20penawaran%20implementasi%20AI%20untuk%20bisnis%20kami.";
export const OFFER_EMAIL =
  "mailto:sineecore@gmail.com?subject=Permintaan%20Penawaran%20Implementasi%20AI%20%E2%80%94%20ITZ%20AI";

export const FAQ = [
  {
    q: "Kalau data kami masih tersebar di banyak file, apakah bisa mulai?",
    a: "Bisa langsung mulai dari dokumen, spreadsheet, catatan operasional, atau riwayat chat yang sudah ada. Kami bantu rapikan alurnya sambil sistem dibangun, jadi tidak perlu menunggu semuanya sempurna dulu.",
  },
  {
    q: "Apakah sistem yang sudah dipakai sekarang harus diganti?",
    a: "Tidak perlu mengganti sistem lama. AI disambungkan ke aplikasi kasir, database, atau layanan yang sudah berjalan lewat API dan webhook, dan antarmuka baru hanya dibuat kalau memang dibutuhkan.",
  },
  {
    q: "Bagaimana cara mengontrol biaya pemakaian AI setiap bulan?",
    a: "Biaya terbesar datang dari pemakaian model, jadi sistem dilengkapi batas kuota harian, cache untuk pertanyaan berulang, pemilihan model sesuai tingkat kerumitan tugas, serta laporan pemakaian token yang transparan.",
  },
  {
    q: "Bagaimana keamanan data bisnis dan akses tim dijaga?",
    a: "Hak akses dibagi per peran, aktivitas penting tercatat di log, dan kredensial API disimpan terenkripsi di server. Jika diperlukan, seluruh sistem juga bisa dipasang langsung di server atau akun cloud milik Anda sendiri.",
  },
];

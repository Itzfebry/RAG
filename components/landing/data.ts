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
    body: "Pemetaan masalah, arsitektur, pembangunan, deploy, dan serah terima. Satu pekerjaan, satu tanggung jawab.",
    material: "/landing/layanan-agent.webp",
  },
  {
    icon: MessagesSquare,
    title: "Chatbot & basis pengetahuan",
    body: "Menjawab dari dokumen, SOP, produk, atau katalog sendiri, bisa dibatasi hanya ke sumber itu.",
    material: "/landing/layanan-chatbot.webp",
  },
  {
    icon: Database,
    title: "RAG & pencarian semantik",
    body: "Chunking, embedding asimetris, dan hybrid retrieval agar AI menjawab akurat dari data internal Anda.",
    material: "/landing/layanan-rag.webp",
  },
  {
    icon: Workflow,
    title: "Otomasi alur kerja",
    body: "Menempel ke alur kerja yang ada: pemrosesan dokumen, entri data, laporan berkala, notifikasi tim.",
    material: "/landing/layanan-automation.webp",
  },
  {
    icon: Wrench,
    title: "Integrasi API & sistem lama",
    body: "Menghubungkan POS, database, webhook, dan layanan pihak ketiga tanpa membongkar sistem yang sudah jalan.",
    material: "/landing/layanan-api.webp",
  },
  {
    icon: Bot,
    title: "Orchestrator multi-agen",
    body: "Koordinasi beberapa agen spesialis dengan guardrail, audit trail, kuota, dan pemantauan biaya.",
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
    q: "Data kami masih berantakan. Bisa mulai dari situ?",
    a: "Justru dari situ paling sering dimulai. Dokumen, spreadsheet, catatan, sampai riwayat percakapan bisa jadi bahan awal. Data yang belum rapi bukan alasan untuk menunda langkah yang sudah jelas.",
  },
  {
    q: "Apakah sistem yang sekarang harus diganti?",
    a: "Tidak. AI disambungkan ke sistem yang sudah jalan lewat API, konektor, atau webhook, dan antarmuka baru hanya dibuat kalau memang perlu.",
  },
  {
    q: "Berapa biaya bulanannya?",
    a: "Pemakaian model jadi komponen terbesar. Biaya itu dikendalikan lewat kuota harian, cache hasil, pemilihan model per kebutuhan, serta laporan token per model.",
  },
  {
    q: "Seberapa aman data kami diproses?",
    a: "Akses dibatasi per peran, aktivitas admin tercatat di audit log, kunci akses model dienkripsi di server, dan permintaan dibatasi rate limit. Sistem juga bisa ditempatkan di akun cloud milik Anda sendiri.",
  },
  {
    q: "Modelnya bisa diganti nanti?",
    a: "Bisa. Sistem dibangun di atas API yang kompatibel dengan OpenAI, jadi Groq, OpenAI, Gemini, OpenRouter, Cloudflare, bahkan model yang di-host sendiri bisa dipakai tanpa membongkar aplikasi.",
  },
  {
    q: "Berapa lama pengerjaannya?",
    a: "Bergantung cakupan. Chatbot di atas data yang sudah tersedia jauh lebih cepat dibanding orchestrator yang menyentuh beberapa sistem sekaligus.",
  },
];

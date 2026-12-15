/**
 * Tipe data bentuk response backend (FastAPI) yang dipakai lintas halaman.
 * Semua field backend yang opsional menjadi `?:` agar assert cast tidak diperlukan.
 */

/* ---- auth / user ---- */

export interface LoginResponse {
  email_verified?: boolean;
  email?: string;
}

/** Status kuota dari backend (`GET /api/python/user/me#daily_quota`). */
export interface DailyQuota {
  mode: "daily" | "total" | "legacy" | "unlimited" | "expired";
  plan_id?: string | null;
  plan_label?: string | null;
  /** "manual" (grant admin) | "default" | "unlimited" */
  plan_source?: "manual" | "default" | "unlimited" | null;
  /** true = pelanggan paket (plan paid / grant manual). */
  subscribed?: boolean | null;
  /** "daily" = reset harian WIB; "total" = kumulatif tanpa reset (kuota gratis). */
  period?: "daily" | "total" | null;
  /** true = user boleh memakai fitur lampiran dokumen. */
  doc_access?: boolean | null;
  daily_limit?: number | null;
  used_today?: number | null;
  remaining?: number | null;
  quota_day?: string | null;
  next_reset_wib?: string | null;
}

/** Response `/api/python/user/me`. */
export interface Me {
  username: string;
  display_name?: string | null;
  email?: string | null;
  email_verified?: boolean;
  max_prompts: number;
  prompts_used: number;
  remaining: number | null;
  daily_quota?: DailyQuota | null;
  has_password?: boolean;
  goal?: string;
  style_id?: string;
  gender?: string;
}

/** Response `/api/python/trial`. */
export interface TrialInfo {
  trial_prompts: number;
  used: number;
  remaining: number;
  allowed: boolean;
}

/* ---- dokumen lampiran chat (premium, disimpan server-side) ---- */

/** Metadata dokumen tersimpan. Isi teks TIDAK dikirim ke client. */
export interface ExtractedDocument {
  id: string;
  title: string;
  char_count?: number;
  truncated?: boolean;
  page_count?: number | null;
  file_type?: string;
  created_at?: string;
}

/* ---- discovery publik (halaman /chat) ---- */

/** Satu potongan knowledge yang dipakai menjawab, untuk panel trace RAG. */
export interface RagTraceChunk {
  title: string;
  /** Cosine similarity (method "vector") atau jumlah kecocokan (method "keyword"). */
  score: number | null;
  method: string;
  excerpt: string;
}

/** Metadata retrieval yang dikirim backend bersama jawaban discovery. */
export interface RagTrace {
  retrieval_query: string;
  threshold: number | null;
  match_count: number;
  method: "vector" | "keyword" | "none" | string;
  hit_count: number;
  chunks: RagTraceChunk[];
}

/** `GET /api/discovery/config`. */
export interface DiscoveryConfig {
  max_turns: number;
  /** True bila request datang dari sesi login yang valid (untuk gating unduh brief). */
  authenticated: boolean;
  /** Profil ringkas saat login, dipakai header chat. */
  user?: { username: string; display_name?: string | null; email?: string | null } | null;
  remaining_turns: number | null;
  threshold_low: number;
  threshold_high: number;
  compare_enabled: boolean;
  /** State sesi tersimpan di server (dipakai memulihkan panel saat refresh/ganti perangkat). */
  state?: DiscoveryState | null;
}

/** Struktur brief proyek hasil discovery. */
export interface DiscoveryBrief {
  project_title: string;
  profile?: string[];
  problem: string;
  challenges?: string[];
  goals: string[];
  current_stack: string[];
  data_available: string[];
  recommended_solution: string;
  integrations: { name: string; why: string }[];
  suggested_scope: string[];
  opportunities?: string[];
  estimate: { range: string; timeline: string; note: string };
  success_metrics?: { metric: string; baseline: string; target: string; how_to_measure: string }[];
  assumptions?: string[];
  needs_confirmation?: string[];
  out_of_scope?: string[];
  risks: string[];
  next_steps: string[];
  unknowns?: string[];
}

/** `POST /api/discovery/brief`. */
export interface BriefResult {
  id?: string | null;
  brief: DiscoveryBrief;
  markdown: string;
  created_at?: string | null;
}

/* ---- discovery: state bisnis terstruktur (Business Intelligence Panel) ---- */

export type DiscoveryStatus = "confirmed" | "inferred" | "unknown" | "needs_validation";

export type DiscoveryStage =
  | "not_started"
  | "information_gathering"
  | "business_understanding"
  | "problem_identified"
  | "solution_exploration"
  | "assessment_ready";

export interface DiscoveryField {
  value: string;
  status: DiscoveryStatus;
  evidence?: string;
}

export interface DiscoveryListField {
  value: string[];
  status: DiscoveryStatus;
  evidence?: string;
}

export interface DiscoveryItem {
  value: string;
  status: DiscoveryStatus;
  evidence?: string;
}

export interface DiscoveryRecommendation {
  name: string;
  problem: string;
  approach: string;
  benefits: string;
  technologies: string[];
  complexity: string;
  cost_category: string;
  priority: string;
}

export interface DiscoveryState {
  business_profile: {
    business_name: DiscoveryField;
    industry: DiscoveryField;
    business_model: DiscoveryField;
    products_services: DiscoveryListField;
    target_customers: DiscoveryListField;
    business_scale: DiscoveryField;
  };
  business_challenges: DiscoveryItem[];
  business_objectives: DiscoveryItem[];
  current_workflows: DiscoveryItem[];
  existing_systems: DiscoveryItem[];
  technology_opportunities: DiscoveryItem[];
  recommendations: DiscoveryRecommendation[];
  open_questions: string[];
  discovery_stage: DiscoveryStage;
  /** Slot wajib + statusnya, dihitung server-side. */
  slots?: Record<string, DiscoverySlot>;
  /** Gerbang "siap asesmen" berbasis slot (bukan jumlah giliran). */
  gate?: DiscoveryGate;
  /** Kebutuhan baru yang memicu analisis ulang. */
  scope_change?: { required: boolean; reasons: string[] };
  /** Ringkasan berjalan fakta penting dari giliran lama (di luar jendela riwayat). */
  conversation_summary?: string;
}

export interface DiscoverySlot {
  key: string;
  label: string;
  value: string;
  status: "filled" | "unknown" | "needs_confirmation";
  reason: string;
  acknowledged_unknown: boolean;
}

export interface DiscoveryGate {
  ready: boolean;
  missing: string[];
  needs_confirmation: string[];
  next_slot: string;
  /** Alasan gate ditutup karena kebutuhan baru (perlu analisis ulang). */
  reasons?: string[];
}

/** `POST /api/discovery/context`. */
export interface DiscoveryContextResult {
  state: DiscoveryState;
  session_id?: string | null;
}

/* ---- users ---- */

export interface AdminUserQuota {
  mode: "daily" | "total" | "legacy" | "unlimited" | "expired";
  plan_id?: string | null;
  plan_label?: string | null;
  /** "manual" (grant admin) | "default" (kuota default) | "unlimited" */
  plan_source?: "manual" | "default" | "unlimited" | null;
  /** true = langganan/mendapat kuota khusus; false = tidak berlangganan (kuota default). */
  subscribed?: boolean | null;
  period?: "daily" | "total" | null;
  doc_access?: boolean | null;
  daily_limit?: number | null;
  used_today?: number | null;
  remaining?: number | null;
  quota_day?: string | null;
  next_reset_wib?: string | null;
  plan_expires_at?: string | null;
  plan_days_left?: number | null;
}

export interface AdminUser {
  id: string;
  username: string;
  display_name?: string | null;
  email?: string | null;
  email_verified?: boolean;
  max_prompts: number;
  prompts_used?: number;
  is_active?: boolean;
  unlimited?: boolean;
  /** Status kuota harian dari backend (sumber kebenaran, bukan max_prompts). */
  quota?: AdminUserQuota | null;
  /** Grant kuota manual admin (null = tidak ada). */
  manual_daily_limit?: number | null;
  manual_plan_label?: string | null;
  manual_expires_at?: string | null;
  provider?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/* ---- knowledge base ---- */

export interface KnowledgeCategory {
  id: string;
  slug: string;
  name: string;
}

export interface KnowledgeEntry {
  id: string;
  title: string;
  content: string;
  category_id: string;
  category_slug?: string;
  tags?: string[];
  is_active?: boolean;
}

/* ---- model catalog ---- */

export interface ModelCatalogEntry {
  id: string;
  name?: string | null;
  description?: string | null;
  context_length?: number | string | null;
  pricing?: {
    prompt?: number | string | null;
    completion?: number | string | null;
    [key: string]: unknown;
  };
}

/* ---- admin: health / audit / settings ---- */

export interface AdminHealth {
  database?: { ok?: boolean | null; mode?: string | null };
  token_budget?: { today: number; budget: number; remaining: number | null };
  last_login_failure?: {
    created_at?: string | null;
    actor?: string | null;
    detail?: string | null;
  };
}

export interface AuditRow {
  created_at?: string | null;
  actor?: string | null;
  action?: string | null;
  target?: string | null;
  detail?: string | null;
  ip?: string | null;
}

/** Bentuk mentah object settings dari backend (nilai masih mixed). */
export interface AppSettingsRaw {
  user_token_expiry_hours?: number | string | null;
  trial_prompts?: number | string | null;
  rag_match_count_short?: number | string | null;
  rag_match_count_long?: number | string | null;
  rag_match_threshold?: number | string | null;
  [key: string]: unknown;
}

/* ---- admin: konfigurasi persona/styles ---- */

export interface IdentityConfig {
  name: string;
  role: string;
  description: string;
  identity: string;
  purpose: string;
}

export interface PersonalConfig {
  profile: string;
  background: string;
  interests: string;
  experience: string;
  projects: string;
  preferences: string;
  relevant_context: string;
}

export interface PersonalityConfig {
  personality: string;
  tone: string;
  attitude: string;
  reasoning_style: string;
  criticism_style: string;
  response_behavior: string;
  prohibited_behavior: string;
}

export interface CommunicationConfig {
  primary_language: string;
  tone: string;
  response_length: string;
  formatting_preference: string;
  technical_depth: string;
  explanation_style: string;
}

export interface SystemConfig {
  behavioral_rules: string;
  response_rules: string;
  safety_rules: string;
  knowledge_priority: string;
  reasoning_constraints: string;
  formatting_rules: string;
}

export interface StyleConfig {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

/* ---- admin: bootstrap (gabungan semua data panel) ---- */

export interface ModelConfigRaw {
  active_model?: string;
  fallback_models?: string[];
  provider?: string;
  api_base_url?: string;
  temperature?: number | string;
  reasoning_enabled?: boolean;
  max_tokens?: number | string;
  [key: string]: unknown;
}

export interface AdminBootstrapConfig {
  identity?: IdentityConfig;
  personal?: PersonalConfig;
  personality?: PersonalityConfig;
  communication?: CommunicationConfig;
  system?: SystemConfig;
  response_styles?: { styles?: StyleConfig[] };
}

export interface AdminModelsPayload extends ModelConfigRaw {
  current?: ModelConfigRaw;
  live_catalog?: {
    data?: ModelCatalogEntry[];
    fallback?: { data?: ModelCatalogEntry[] };
    error?: unknown;
  };
}

export interface AdminBootstrap {
  config?: AdminBootstrapConfig;
  categories?: KnowledgeCategory[];
  entries?: KnowledgeEntry[];
  models?: AdminModelsPayload;
  users?: AdminUser[];
  /** Bisa berbentuk flat (object settings) atau nested `{ settings: ... }`. */
  settings?: { settings?: AppSettingsRaw };
}

/* ---- admin: token usage ---- */

export interface TokenUsageDaily {
  day?: string | null;
  prompt?: number;
  completion?: number;
  total: number;
}

export interface TokenUsageByUserRow {
  owner?: string | null;
  label?: string | null;
  kind?: string | null;
  today?: number;
  prompt?: number;
  completion?: number;
  total?: number;
  share?: number;
  prompts_used?: number;
  max_prompts?: number | null;
}

/** Response `/api/python/admin/token-usage`. */
export interface TokenUsageStats {
  budget?: number;
  daily?: TokenUsageDaily[];
  today?: { prompt?: number; completion?: number; total?: number };
  yesterday?: { prompt?: number; completion?: number; total?: number };
  total?: { prompt?: number; completion?: number; total?: number };
  remaining?: number | null;
  by_user?: TokenUsageByUserRow[];
}

/* ---- admin: shared UI types untuk hook admin ---- */

/** Jenis toast AdminPanel. */
export type AdminToastKind = "success" | "error" | "info";

/** Bentuk pushToast AdminPanel, dipakai lintas hook admin (Phase A). */
export type AdminPushToast = (kind: AdminToastKind, title: string, desc?: string) => void;

/* ---- admin: bulk import/export ---- */

export interface KnowledgeExportEntry {
  id?: string;
  category_slug?: string;
  category_id?: string;
  title: string;
  content: string;
  tags?: string[];
  is_active: boolean;
}

export interface AdminExportPayload {
  version: number;
  exported_at: string;
  ai_identity: IdentityConfig;
  personal_information: PersonalConfig;
  ai_personality: PersonalityConfig;
  communication_settings: CommunicationConfig;
  system_instructions: SystemConfig;
  knowledge_entries: KnowledgeExportEntry[];
}

/** Payload JSON hasil paste/upload pada modal bulk import. */
export interface AdminImportData {
  ai_identity?: Partial<IdentityConfig>;
  personal_information?: Partial<PersonalConfig>;
  ai_personality?: Partial<PersonalityConfig>;
  communication_settings?: Partial<CommunicationConfig>;
  system_instructions?: Partial<SystemConfig>;
  knowledge_entries?: KnowledgeExportEntry[];
  [key: string]: unknown;
}

export interface AdminImportResult {
  errors?: unknown;
  applied_sections?: string[];
  knowledge_entries_applied?: number;
  [key: string]: unknown;
}

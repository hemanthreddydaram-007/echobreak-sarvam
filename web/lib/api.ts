export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export interface TestCase {
  id: string;
  bucket: string;
  language: string;
  speaker: string;
  pace: number;
  enable_preprocessing: boolean;
  text: string;
  tested_in_history?: boolean;
}

export interface CoverageItem {
  language: string;
  label: string;
  preset_count: number;
  recorded_runs: number;
  status: "TESTED" | "NOT TESTED";
}

export interface ModelOption {
  id: string;
  label: string;
  tier?: string;
  status?: string;
  version_label?: string;
  description?: string;
}

export interface CasesResponse {
  cases: TestCase[];
  models: ModelOption[];
  speakers: Record<string, string[]>;
  coverage?: CoverageItem[];
}

export interface ProductStatus {
  name: string;
  models: string[];
  tier: string;
  status: string;
  notes?: string;
}

export interface SystemStatusResponse {
  status: string;
  version: string;
  api_key_configured: boolean;
  default_tts_model: string;
  preview_tts_configured: boolean;
  preview_tts_status: string;
  preview_tts_note: string;
  timeout_seconds: number;
  allowed_origins: string[];
  rate_limit: {
    max_requests: number;
    window_seconds: number;
    trusted_proxy_count?: number;
  };
  access_control?: {
    admin_auth_configured: boolean;
    demo_mode: boolean;
    delete_requires_admin: boolean;
    cache_prune_requires_admin?: boolean;
    reviewer_identity_verified?: boolean;
    eval_trust_note: string;
    demo_isolation_note?: string;
  };
  cache?: {
    entry_count: number;
    total_bytes: number;
    ttl_seconds: number;
    max_entries: number;
    stores_base64_audio: boolean;
    retention_note: string;
  };
  supported_languages: string[];
  models: ModelOption[];
  products: ProductStatus[];
}

export interface AudioMetadata {
  format: string;
  byte_size: number;
  duration_seconds: number | null;
  sample_rate_hz?: number | null;
  channels?: number | null;
  sample_width_bytes?: number | null;
}

export interface DriftError {
  type: "skipped" | "changed" | "extra";
  expected: string;
  heard: string;
  at_seconds: number | null;
  category?: string;
  category_label?: string;
  severity?: "critical" | "high" | "warning" | "info";
  is_harmless_candidate?: boolean;
  explanation?: string;
}

export interface RoundResult {
  round: number;
  input: string;
  heard: string;
  audio?: string;
  has_audio?: boolean;
  audio_metadata?: AudioMetadata;
  model: string;
  model_tier?: string;
  speaker: string;
  tts_request_id: string | null;
  stt_request_id: string | null;
  latency_ms: number;
  stt_latency_ms: number;
  wer: number;
  cer: number;
  skipped?: string[];
  changed?: string[];
  extra?: string[];
  errors: DriftError[];
  error_summary?: Record<string, number>;
  harmless_candidate_count?: number;
  critical_or_high_count?: number;
}

export interface TelephoneResponse {
  test_id: string;
  timestamp: string;
  run_type: string;
  original: string;
  language: string;
  model: string;
  model_tier?: string;
  speaker: string;
  pace: number;
  enable_preprocessing: boolean;
  rounds: RoundResult[];
  cached: boolean;
  warnings?: string[];
}

export interface ModelSummary {
  avg_wer: number;
  avg_cer: number;
  avg_tts_latency_ms: number;
  avg_stt_latency_ms: number;
  wer_drift_r1_to_rn: number;
  critical_or_high_errors: number;
  harmless_candidate_diffs: number;
}

export interface CompareResponse {
  test_id: string;
  timestamp: string;
  run_type: string;
  original: string;
  language: string;
  pace: number;
  enable_preprocessing: boolean;
  rounds_count: number;
  baseline: {
    model: string;
    model_tier: string;
    speaker: string;
    summary: ModelSummary;
    rounds: RoundResult[];
    cached: boolean;
  };
  candidate: {
    model: string;
    model_tier: string;
    speaker: string;
    summary: ModelSummary;
    rounds: RoundResult[];
    cached: boolean;
  };
  deltas: {
    wer_delta_candidate_minus_baseline: number;
    cer_delta_candidate_minus_baseline: number;
    tts_latency_delta_ms: number;
    drift_delta: number;
  };
  warnings?: string[];
}

export interface BugFinding {
  type: string;
  expected: string;
  heard: string;
  category?: string;
  category_label?: string;
  severity?: string;
  is_harmless_candidate?: boolean;
  explanation?: string;
  count: number;
  total_runs: number;
  consistency: string;
  voice_suspect: boolean;
  at_seconds: number | null;
}

export interface BugRun {
  run: number;
  heard: string;
  audio?: string;
  audio_metadata?: AudioMetadata;
  latency_ms: number;
  stt_latency_ms: number;
  tts_request_id: string | null;
  stt_request_id?: string | null;
  wer: number;
  cer: number;
  errors: DriftError[];
}

export interface BugCheckResponse {
  test_id: string;
  timestamp: string;
  run_type: string;
  original: string;
  model: string;
  model_tier?: string;
  speaker: string;
  language: string;
  pace: number;
  enable_preprocessing: boolean;
  voice_suspect: boolean;
  bugs: BugFinding[];
  report: string;
  runs: BugRun[];
  cached: boolean;
  warnings?: string[];
}

export interface HistoryItem {
  test_id: string;
  timestamp: string;
  run_type: string;
  original: string;
  language: string;
  model: string;
  model_tier?: string;
  speaker?: string;
  pace?: number;
  enable_preprocessing?: boolean;
  rounds?: RoundResult[];
  runs?: BugRun[];
  voice_suspect?: boolean;
  deltas?: CompareResponse["deltas"];
  warnings?: string[];
}

export interface HumanEvaluation {
  evaluation_id: string;
  created_at: string;
  storage_scope?: "demo" | "reviewer";
  source: string;
  auth_mode?: string;
  access_authenticated?: boolean;
  reviewer_identity_verified?: boolean;
  reviewer_verified?: boolean;
  test_id: string;
  round_or_run: number | null;
  error_ref: string | null;
  verdict: "confirmed_real" | "harmless" | "false_positive" | "needs_review";
  pronunciation_rating: number | null;
  intelligibility_rating: number | null;
  reviewer: string;
  comment: string;
}

export interface TranslateResponse {
  translated_text: string;
  source_language_code: string;
  target_language_code: string;
  model: string;
  mode: string;
  output_script: string | null;
  latency_ms: number;
  request_id: string | null;
  cached: boolean;
}

async function parseError(res: Response, fallback: string): Promise<string> {
  const err = await res.json().catch(() => ({}));
  return typeof err.detail === "string" ? err.detail : `${fallback} (${res.status})`;
}

export async function fetchCases(retries = 4): Promise<CasesResponse> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${API_URL}/api/cases`, { cache: "no-store" });
      if (res.ok) return res.json();
      lastErr = new Error(`Failed to load cases (${res.status})`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, 2500 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("Backend is waking up; please refresh in a moment.");
}

export async function fetchSystemStatus(): Promise<SystemStatusResponse> {
  const res = await fetch(`${API_URL}/api/status`, { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res, "Status check failed"));
  return res.json();
}

export function getAuthHeaders(token?: string): Record<string, string> {
  const clean = (token || "").trim();
  return clean ? { Authorization: `Bearer ${clean}` } : {};
}

export async function runTelephone(
  payload: {
    text: string;
    language: string;
    model: string;
    speaker: string;
    pace: number;
    enable_preprocessing: boolean;
    rounds: number;
    use_cache: boolean;
    case_id?: string;
  },
  adminToken?: string
): Promise<TelephoneResponse> {
  const res = await fetch(`${API_URL}/api/telephone`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders(adminToken) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Telephone loop failed"));
  return res.json();
}

export async function runCompare(
  payload: {
    text: string;
    language: string;
    baseline_model: string;
    candidate_model: string;
    baseline_speaker?: string;
    candidate_speaker?: string;
    pace: number;
    enable_preprocessing: boolean;
    rounds: number;
    use_cache: boolean;
  },
  adminToken?: string
): Promise<CompareResponse> {
  const res = await fetch(`${API_URL}/api/compare`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders(adminToken) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Model comparison failed"));
  return res.json();
}

export async function runBugCheck(
  payload: {
    text: string;
    language: string;
    model: string;
    speaker: string;
    pace: number;
    enable_preprocessing: boolean;
    runs: number;
    use_cache: boolean;
    case_id?: string;
  },
  adminToken?: string
): Promise<BugCheckResponse> {
  const res = await fetch(`${API_URL}/api/bug`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders(adminToken) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Bug verification failed"));
  return res.json();
}

export async function runAnalyze(
  original: string,
  heard: string[],
  use_cache = true,
  language?: string
): Promise<{ text: string; cached: boolean }> {
  const res = await fetch(`${API_URL}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      original,
      heard,
      use_cache,
      ...(language ? { language } : {}),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, "Analyze failed"));
  return res.json();
}

export interface PrismResponse {
  model: string;
  critical_fact_loss: number;
  pronoun_or_role_flip: number;
  failure_category: {
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  severity: {
    score: number;
    label: string;
    confidence: number;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
  critical_risk: boolean;
  risk_reason?: string | null;
  latency_ms: number;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
  cached: boolean;
}

export interface DictateCorrection {
  heard: string;
  wrote: string;
  source: string;
}

export interface DictateCompareResponse {
  test_id: string;
  timestamp: string;
  original: string;
  language: string;
  model: string;
  speaker: string;
  pace: number;
  enable_preprocessing: boolean;
  vocabulary: string[];
  audio?: string;
  audio_metadata?: AudioMetadata;
  tts_latency_ms: number;
  tts_request_id: string | null;
  tts_cached?: boolean;
  saaras: {
    model: string;
    heard: string;
    latency_ms: number;
    request_id: string | null;
    wer: number;
    cer: number;
    errors: DriftError[];
    harmless_candidate_count?: number;
    critical_or_high_count?: number;
  };
  dictate: {
    model: string;
    heard: string;
    raw_transcript: string;
    corrections: DictateCorrection[];
    degraded: string | null;
    vocabulary_used: string[];
    latency_ms: number;
    request_id: string | null;
    wer: number;
    cer: number;
    errors: DriftError[];
    harmless_candidate_count?: number;
    critical_or_high_count?: number;
  };
  winner: "dictate" | "saaras" | "tie";
  winner_reason: string;
  cached: boolean;
  warnings?: string[];
}

export interface DocExtractResponse {
  job_id: string;
  status: string;
  model: string;
  language: string;
  filename: string;
  content_type: string;
  byte_size: number;
  page_count: number;
  block_count: number;
  full_text: string;
  preview_text: string;
  truncated: boolean;
  download_url?: string | null;
  latency_ms: number;
  cached: boolean;
}

export async function runDictateCompare(payload: {
  text: string;
  language: string;
  model: string;
  speaker: string;
  pace: number;
  enable_preprocessing: boolean;
  vocabulary: string[];
  use_cache: boolean;
}): Promise<DictateCompareResponse> {
  const res = await fetch(`${API_URL}/api/dictate-compare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Dictate A/B comparison failed"));
  return res.json();
}

export async function runDocExtract(
  file: File,
  language: string,
  useCache = true
): Promise<DocExtractResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("language", language);
  form.append("use_cache", String(useCache));
  const res = await fetch(`${API_URL}/api/doc-extract`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res, "Document AI extraction failed"));
  return res.json();
}

export async function runPrism(
  original: string,
  heard: string[],
  language: string,
  use_cache = true
): Promise<PrismResponse> {
  const res = await fetch(`${API_URL}/api/prism`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ original, heard, language, use_cache }),
  });
  if (!res.ok) throw new Error(await parseError(res, "Sarvam Prism failed"));
  return res.json();
}
export async function runTranslate(payload: {
  text: string;
  target_language_code: string;
  source_language_code?: string;
  mode?: string;
  output_script?: string | null;
  use_cache?: boolean;
}): Promise<TranslateResponse> {
  const res = await fetch(`${API_URL}/api/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source_language_code: "auto",
      mode: "code-mixed",
      output_script: null,
      use_cache: true,
      ...payload,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, "Translate failed"));
  return res.json();
}

export async function fetchHistory(
  limit = 50,
  mode: "demo" | "reviewer" = "demo",
  adminToken?: string
): Promise<HistoryItem[]> {
  const path = mode === "reviewer" ? "/api/history" : "/api/demo/history";
  const res = await fetch(`${API_URL}${path}?limit=${limit}`, {
    cache: "no-store",
    headers: mode === "reviewer" ? getAuthHeaders(adminToken) : {},
  });
  if (!res.ok) throw new Error(await parseError(res, "Failed to load history"));
  const data = await res.json();
  return data.items || [];
}

export async function deleteHistoryItem(testId: string, adminToken: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/history/${encodeURIComponent(testId)}`, {
    method: "DELETE",
    headers: getAuthHeaders(adminToken),
  });
  if (!res.ok) throw new Error(await parseError(res, "Failed to delete run"));
}

export async function fetchEvaluations(
  testId?: string,
  mode: "demo" | "reviewer" = "demo",
  adminToken?: string
): Promise<HumanEvaluation[]> {
  const basePath = mode === "reviewer" ? "/api/evaluations" : "/api/demo/evaluations";
  const qs = testId ? `?test_id=${encodeURIComponent(testId)}` : "";
  const res = await fetch(`${API_URL}${basePath}${qs}`, {
    cache: "no-store",
    headers: mode === "reviewer" ? getAuthHeaders(adminToken) : {},
  });
  if (!res.ok) throw new Error(await parseError(res, "Failed to load evaluations"));
  const data = await res.json();
  return data.evaluations || [];
}

export async function submitEvaluation(
  payload: {
    test_id: string;
    round_or_run?: number | null;
    error_ref?: string | null;
    verdict: HumanEvaluation["verdict"];
    pronunciation_rating?: number | null;
    intelligibility_rating?: number | null;
    reviewer: string;
    comment: string;
  },
  mode: "demo" | "reviewer" = "demo",
  adminToken?: string
): Promise<HumanEvaluation> {
  const path = mode === "reviewer" ? "/api/evaluations" : "/api/demo/evaluations";
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(mode === "reviewer" ? getAuthHeaders(adminToken) : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Failed to save evaluation"));
  return res.json();
}

export async function pruneCache(adminToken: string): Promise<{
  removed_expired: number;
  removed_overflow: number;
  remaining: number;
}> {
  const res = await fetch(`${API_URL}/api/cache/prune`, {
    method: "POST",
    headers: getAuthHeaders(adminToken),
  });
  if (!res.ok) throw new Error(await parseError(res, "Cache prune failed"));
  return res.json();
}

export async function downloadExport(
  testId: string,
  format: "json" | "csv" | "markdown",
  mode: "demo" | "reviewer" = "demo",
  adminToken?: string
): Promise<void> {
  const basePath =
    mode === "reviewer"
      ? `/api/export/${encodeURIComponent(testId)}`
      : `/api/demo/export/${encodeURIComponent(testId)}`;
  const res = await fetch(`${API_URL}${basePath}?format=${format}`, {
    method: "GET",
    headers: mode === "reviewer" ? getAuthHeaders(adminToken) : {},
  });
  if (!res.ok) throw new Error(await parseError(res, "Export download failed"));
  const blob = await res.blob();
  const ext = format === "markdown" ? "md" : format;
  const filename = `echobreak-${mode}-${testId.slice(0, 8)}.${ext}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

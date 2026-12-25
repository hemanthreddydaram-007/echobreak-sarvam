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
}

export interface ModelOption {
  id: string;
  label: string;
}

export interface CasesResponse {
  cases: TestCase[];
  models: ModelOption[];
  speakers: Record<string, string[]>;
}

export interface DriftError {
  type: "skipped" | "changed" | "extra";
  expected: string;
  heard: string;
  at_seconds: number | null;
}

export interface RoundResult {
  round: number;
  input: string;
  heard: string;
  audio: string;
  model: string;
  speaker: string;
  tts_request_id: string | null;
  stt_request_id: string | null;
  latency_ms: number;
  stt_latency_ms: number;
  wer: number;
  cer: number;
  errors: DriftError[];
}

export interface TelephoneResponse {
  original: string;
  rounds: RoundResult[];
  cached: boolean;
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
  throw lastErr instanceof Error ? lastErr : new Error("Backend is waking up; please refresh in a moment.");
}

export async function runTelephone(payload: {
  text: string;
  language: string;
  model: string;
  speaker: string;
  pace: number;
  enable_preprocessing: boolean;
  rounds: number;
  use_cache: boolean;
}): Promise<TelephoneResponse> {
  const res = await fetch(`${API_URL}/api/telephone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Telephone loop failed (${res.status})`);
  }
  return res.json();
}

export async function runAnalyze(
  original: string,
  heard: string[],
  use_cache = true
): Promise<{ text: string; cached: boolean }> {
  const res = await fetch(`${API_URL}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ original, heard, use_cache }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Analyze failed (${res.status})`);
  }
  return res.json();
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
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Translate failed (${res.status})`);
  }
  return res.json();
}

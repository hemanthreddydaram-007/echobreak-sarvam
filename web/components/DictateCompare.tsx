"use client";

import { useState } from "react";
import { runDictateCompare, type DictateCompareResponse } from "@/lib/api";

interface DictateCompareProps {
  text: string;
  language: string;
  model: string;
  speaker: string;
  pace: number;
  enablePreprocessing: boolean;
  useCache: boolean;
}

const ENTITY_RE =
  /\b(?:PNR|OTP|UPI|COD|GSTIN|PAN|RBI|EMI|ISRO|API|ID|Dr\.?)\b|\b\d{1,2}:\d{2}\s*(?:AM|PM)?\b|(?:Rs\.?|₹)\s*[\d,]+|\b\d{4,}\b/gi;

function extractSeedVocab(prompt: string): string[] {
  const matches = prompt.match(ENTITY_RE) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const clean = m.trim().replace(/[.,;]+$/, "");
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.slice(0, 20);
}

export function DictateCompare({
  text,
  language,
  model,
  speaker,
  pace,
  enablePreprocessing,
  useCache,
}: DictateCompareProps) {
  const [vocabText, setVocabText] = useState<string>("");
  const [manualVocab, setManualVocab] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DictateCompareResponse | null>(null);

  const effectiveVocabText = manualVocab
    ? vocabText
    : extractSeedVocab(text).join(", ");

  const parsedVocab = effectiveVocabText
    .split(/[,\n]+/)
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 50);

  const handleSeed = () => {
    setManualVocab(false);
    setVocabText("");
  };

  const handleRun = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runDictateCompare({
        text,
        language,
        model,
        speaker,
        pace,
        enable_preprocessing: enablePreprocessing,
        vocabulary: parsedVocab,
        use_cache: useCache,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dictate A/B comparison failed");
    } finally {
      setLoading(false);
    }
  };

  const winnerBadge = (winner: DictateCompareResponse["winner"]) => {
    if (winner === "dictate") {
      return "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40";
    }
    if (winner === "saaras") {
      return "bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40";
    }
    return "bg-slate-800 text-slate-200 ring-1 ring-slate-700";
  };

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Sarvam Dictate vs. Saaras v4 (STT A/B)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Synthesizes one shared Bulbul WAV and transcribes it through both{" "}
              <span className="text-slate-200">saaras:v4</span> and{" "}
              <span className="text-slate-200">Sarvam Dictate</span> with custom
              domain vocabulary biasing (PNRs, OTPs, time markers, brand/station names).
            </p>
          </div>
          <div className="flex items-center gap-2">
            {result && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  result.cached
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                {result.cached ? "Cache Hit (0 credits)" : "Live API"}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={loading || !text.trim()}
              className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Comparing STT..." : "Run Dictate A/B"}
            </button>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-300">
            <label htmlFor="dictate-vocab">
              Custom Vocabulary ({parsedVocab.length} terms, comma or newline separated)
            </label>
            <button
              type="button"
              onClick={handleSeed}
              className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-slate-800"
            >
              Auto-seed from prompt
            </button>
          </div>
          <textarea
            id="dictate-vocab"
            rows={2}
            value={effectiveVocabText}
            onChange={(e) => {
              setManualVocab(true);
              setVocabText(e.target.value);
            }}
            placeholder="PNR, OTP, 7:15 AM, 651209, Tirupati..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-white focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {!result ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
          Edit custom vocabulary above if needed, then click{" "}
          <strong>Run Dictate A/B</strong> to compare Saaras v4 vs. Sarvam Dictate on
          the same synthesized audio.
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${winnerBadge(
                    result.winner
                  )}`}
                >
                  Winner:{" "}
                  {result.winner === "dictate"
                    ? "Sarvam Dictate"
                    : result.winner === "saaras"
                      ? "Saaras v4"
                      : "Tie"}
                </span>
                <span className="text-xs text-slate-300">{result.winner_reason}</span>
              </div>
              <span className="text-[11px] text-slate-400">
                Shared Bulbul WAV ({result.tts_latency_ms} ms
                {result.tts_cached ? ", cached" : ""})
              </span>
            </div>
            {result.audio && (
              <audio
                controls
                src={`data:audio/wav;base64,${result.audio}`}
                className="h-9 w-full"
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {[
              { title: "Saaras v4 (Baseline STT)", data: result.saaras, isDictate: false as const },
              { title: "Sarvam Dictate (Vocab-Biased)", data: result.dictate, isDictate: true as const },
            ].map(({ title, data, isDictate }) => (
              <article
                key={title}
                className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">{title}</h3>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-orange-300">
                      WER {data.wer.toFixed(3)}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-sky-300">
                      CER {data.cer.toFixed(3)}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                      {data.latency_ms} ms
                    </span>
                  </div>
                </div>

                <p className="rounded-lg bg-slate-950 p-3 text-sm text-slate-100">
                  {data.heard || "(empty transcript)"}
                </p>

                {isDictate && result.dictate.raw_transcript && result.dictate.raw_transcript !== result.dictate.heard && (
                  <div className="text-xs text-slate-400">
                    <span className="font-medium text-slate-300">Raw ASR:</span>{" "}
                    {result.dictate.raw_transcript}
                  </div>
                )}

                {isDictate && result.dictate.degraded && (
                  <div className="rounded border border-amber-500/30 bg-amber-950/20 px-2.5 py-1.5 text-[11px] text-amber-200">
                    Finishing step degraded: <code>{result.dictate.degraded}</code>
                  </div>
                )}

                {isDictate && result.dictate.corrections.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <div className="font-medium text-slate-300">
                      Vocabulary / Reference Corrections Applied
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {result.dictate.corrections.map((c, idx) => (
                        <span
                          key={idx}
                          className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-200"
                        >
                          {c.heard} &rarr; {c.wrote} ({c.source})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {data.errors.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {data.errors.map((err, idx) => (
                      <span
                        key={idx}
                        className={`rounded-md border px-2 py-0.5 text-[11px] ${
                          err.is_harmless_candidate
                            ? "border-sky-500/40 bg-sky-500/10 text-sky-200"
                            : err.severity === "critical"
                              ? "border-red-500/50 bg-red-500/15 text-red-200"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        {err.is_harmless_candidate ? "[formatting] " : ""}
                        {err.category || err.type}: {err.expected || "\u2205"} &rarr;{" "}
                        {err.heard || "\u2205"}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-emerald-300">Exact match (0 diffs).</div>
                )}

                <div className="font-mono text-[10px] text-slate-500">
                  {data.model} &middot; req: {data.request_id || "n/a"}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

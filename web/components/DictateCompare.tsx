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
    if (winner === "dictate") return "bg-[#059669] text-white";
    if (winner === "saaras") return "bg-[#0F0F12] text-white";
    return "bg-[#F0ECE1] text-[#0F0F12]";
  };

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-extrabold tracking-[-0.02em] text-[#0F0F12]">
              Sarvam Dictate vs. Saaras v4 (STT A/B)
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#52525B]">
              One shared Bulbul WAV transcribed by both{" "}
              <span className="font-mono font-bold text-[#0F0F12]">saaras:v4</span> and{" "}
              <span className="font-mono font-bold text-[#0F0F12]">dictate-v1</span>{" "}
              with custom domain vocabulary biasing.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {result && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F0F12] px-3 py-1 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#0F0F12] ${
                  result.cached ? "bg-[#FFFFFF] text-[#0F0F12]" : "bg-[#F0ECE1] text-[#0F0F12]"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${result.cached ? "bg-[#059669]" : "bg-[#71717A]"}`}
                  aria-hidden="true"
                />
                {result.cached ? "CACHE HIT · 0 CREDITS" : "LIVE API"}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={loading || !text.trim()}
              className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-4 py-2 text-xs font-extrabold text-[#0F0F12] shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Comparing STT..." : "Run Dictate A/B →"}
            </button>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-bold text-[#52525B]">
            <label htmlFor="dictate-vocab">
              CUSTOM VOCABULARY (<span className="font-mono">{parsedVocab.length}</span> TERMS)
            </label>
            <button
              type="button"
              onClick={handleSeed}
              className="rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-0.5 text-[11px] font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#FFFFFF]"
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
            className="w-full rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-2.5 font-mono text-xs font-semibold text-[#0F0F12] placeholder-[#71717A] shadow-[2px_2px_0px_#0F0F12] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F0F12]"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border-2 border-[#0F0F12] bg-[#D4143D] px-4 py-3 text-xs font-bold text-white shadow-[3px_3px_0px_#0F0F12]"
        >
          {error}
        </div>
      )}

      {!result ? (
        <div className="rounded-2xl border-2 border-dashed border-[#0F0F12]/40 bg-[#F0ECE1] p-8 text-center text-xs font-semibold text-[#52525B]">
          Review custom vocabulary above, then click{" "}
          <strong className="text-[#0F0F12]">Run Dictate A/B</strong> to compare
          Saaras v4 vs. Sarvam Dictate on the same synthesized audio.
        </div>
      ) : (
        <>
          <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border-2 border-[#0F0F12] px-3 py-1 font-mono text-xs font-extrabold uppercase shadow-[2px_2px_0px_#0F0F12] ${winnerBadge(
                    result.winner
                  )}`}
                >
                  WINNER:{" "}
                  {result.winner === "dictate"
                    ? "SARVAM DICTATE"
                    : result.winner === "saaras"
                      ? "SAARAS V4"
                      : "TIE"}
                </span>
                <span className="text-xs font-semibold text-[#0F0F12]">
                  {result.winner_reason}
                </span>
              </div>
              <span className="font-mono text-[11px] font-bold text-[#52525B]">
                WAV &middot; {result.tts_latency_ms} ms
                {result.tts_cached ? " (cached)" : ""}
              </span>
            </div>
            {result.audio && (
              <audio
                controls
                src={`data:audio/wav;base64,${result.audio}`}
                className="h-10 w-full"
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {[
              { title: "Saaras v4 (Baseline STT)", data: result.saaras, isDictate: false as const },
              { title: "Sarvam Dictate (Vocab-Biased)", data: result.dictate, isDictate: true as const },
            ].map(({ title, data, isDictate }) => (
              <article
                key={title}
                className="space-y-3 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#0F0F12]">{title}</h3>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[11px] font-bold">
                    <span className="rounded-full border-2 border-[#0F0F12] bg-[#0F0F12] px-2 py-0.5 text-white">
                      WER {data.wer.toFixed(3)}
                    </span>
                    <span className="rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2 py-0.5">
                      CER {data.cer.toFixed(3)}
                    </span>
                    <span className="rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 text-[#52525B]">
                      {data.latency_ms} ms
                    </span>
                  </div>
                </div>

                <p className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 text-sm font-semibold leading-relaxed text-[#0F0F12]">
                  {data.heard || "(empty transcript)"}
                </p>

                {isDictate &&
                  result.dictate.raw_transcript &&
                  result.dictate.raw_transcript !== result.dictate.heard && (
                    <div className="text-xs font-medium text-[#52525B]">
                      <span className="font-bold text-[#0F0F12]">Raw ASR:</span>{" "}
                      {result.dictate.raw_transcript}
                    </div>
                  )}

                {isDictate && result.dictate.degraded && (
                  <div className="rounded-xl border-2 border-[#0F0F12] bg-[#FEF3C7] px-2.5 py-1.5 text-[11px] font-bold text-[#92400E]">
                    Finishing step degraded:{" "}
                    <code className="font-mono">{result.dictate.degraded}</code>
                  </div>
                )}

                {isDictate && result.dictate.corrections.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-[#0F0F12]">
                      Vocabulary / Reference Corrections
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {result.dictate.corrections.map((c, idx) => (
                        <span
                          key={idx}
                          className="rounded-full border-[1.5px] border-[#059669] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#065F46]"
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
                        className={`rounded-full border-[1.5px] border-[#0F0F12] px-2.5 py-0.5 text-[10px] font-bold ${
                          err.is_harmless_candidate
                            ? "bg-[#FEF3C7] text-[#92400E]"
                            : "bg-[#D4143D] text-white"
                        }`}
                      >
                        {err.is_harmless_candidate ? "[formatting] " : ""}
                        {err.category || err.type}:{" "}
                        <span className="font-mono">{err.expected || "\u2205"}</span> &rarr;{" "}
                        <span className="font-mono">{err.heard || "\u2205"}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs font-extrabold text-[#065F46]">
                    Exact match (0 diffs).
                  </div>
                )}

                <div className="truncate font-mono text-[10px] font-semibold text-[#52525B]">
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

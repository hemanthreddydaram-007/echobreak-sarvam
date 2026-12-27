"use client";

import type { RoundResult } from "@/lib/api";

interface RoundTimelineProps {
  rounds: RoundResult[];
  lastTestId: string;
  onExport: (id: string, fmt: "json" | "csv" | "markdown") => void;
  onSeekAndPlay: (audioKey: string, seconds: number | null) => void;
  registerAudioRef: (audioKey: string, el: HTMLAudioElement | null) => void;
}

function chipTag(err: { category?: string; type?: string; is_harmless_candidate?: boolean }) {
  const cat = (err.category || err.type || "").toLowerCase();
  if (cat.includes("time")) return "TIME LOSS";
  if (cat.includes("script")) return "SCRIPT NORM";
  if (cat.includes("pronoun")) return "PRONOUN FLIP";
  if (cat.includes("currency")) return "CURRENCY";
  if (cat.includes("number") || cat.includes("date")) return "ENTITY DROP";
  if (err.is_harmless_candidate) return "FORMAT";
  return (err.category || err.type || "DIFF").toUpperCase();
}

function chipStyle(err: { severity?: string; is_harmless_candidate?: boolean }) {
  if (err.is_harmless_candidate) {
    return "border-[1.5px] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]";
  }
  if (err.severity === "critical" || err.severity === "high") {
    return "border-2 bg-[#D4143D] text-white hover:bg-[#B81034]";
  }
  return "border-[1.5px] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]";
}

export function RoundTimeline({
  rounds,
  lastTestId,
  onExport,
  onSeekAndPlay,
  registerAudioRef,
}: RoundTimelineProps) {
  return (
    <section className="space-y-3" aria-label="Round-by-Round Audio Timeline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
          Round-by-Round Audio Timeline
        </h2>
        {lastTestId && (
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="font-mono font-bold text-[#52525B]">
              id:{lastTestId.slice(0, 8)}
            </span>
            {(["json", "csv", "markdown"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => onExport(lastTestId, fmt)}
                className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
              >
                {fmt === "markdown" ? "MD" : fmt.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3.5">
        {rounds.map((r) => (
          <article
            key={r.round}
            className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#0F0F12] bg-[#0F0F12] font-mono text-xs font-extrabold text-[#CCFF00] shadow-[2px_2px_0px_#0F0F12]">
                  R{r.round}
                </span>
                <span className="text-xs font-bold text-[#0F0F12]">
                  {r.model}{" "}
                  <span className="font-mono text-[10px] font-semibold text-[#52525B]">
                    [{r.model_tier || "production"}]
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 font-mono text-[11px] font-bold">
                <span className="rounded-full border-2 border-[#0F0F12] bg-[#0F0F12] px-2.5 py-0.5 text-white">
                  WER {r.wer.toFixed(3)}
                </span>
                <span className="rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-0.5 text-[#0F0F12]">
                  CER {r.cer.toFixed(3)}
                </span>
                <span className="rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-0.5 text-[#0F0F12]">
                  {r.latency_ms} ms
                </span>
                {r.audio_metadata?.duration_seconds != null && (
                  <span className="rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-0.5 text-[#52525B]">
                    {r.audio_metadata.duration_seconds}s WAV
                  </span>
                )}
              </div>
            </div>

            <p className="mb-3 rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 text-sm font-semibold leading-relaxed text-[#0F0F12]">
              {r.heard}
            </p>

            {r.audio && (
              <audio
                ref={(el) => registerAudioRef(`run-${r.round}`, el)}
                controls
                src={`data:audio/wav;base64,${r.audio}`}
                className="mb-3 h-10 w-full"
              />
            )}

            {r.errors.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {r.errors.map((err, idx) => (
                  <button
                    key={`${r.round}-${idx}`}
                    type="button"
                    onClick={() => onSeekAndPlay(`run-${r.round}`, err.at_seconds)}
                    className={`rounded-full border-[#0F0F12] px-3 py-1 text-[11px] font-bold shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none ${chipStyle(
                      err
                    )}`}
                    title={err.explanation || "Click to jump audio to this timestamp"}
                  >
                    <span className="mr-1.5 font-mono text-[10px] font-extrabold underline decoration-2">
                      {chipTag(err)}
                    </span>
                    <span className="font-mono">{err.expected || "∅"}</span> &rarr;{" "}
                    <span className="font-mono">{err.heard || "∅"}</span>
                    {err.at_seconds !== null ? (
                      <span className="ml-1.5 font-mono font-extrabold">
                        @ {err.at_seconds}s
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}

            <div className="mt-2.5 truncate font-mono text-[10px] font-semibold text-[#52525B]">
              TTS: {r.tts_request_id || "n/a"} &middot; STT:{" "}
              {r.stt_request_id || "n/a"}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

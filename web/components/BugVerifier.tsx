"use client";

import { useRef, useState } from "react";
import { runBugCheck, type BugCheckResponse } from "@/lib/api";

interface BugVerifierProps {
  text: string;
  language: string;
  model: string;
  speaker: string;
  pace: number;
  enablePreprocessing: boolean;
  useCache: boolean;
  caseId?: string;
  adminToken?: string;
  onCompleted?: (res: BugCheckResponse) => void;
}

export function BugVerifier({
  text,
  language,
  model,
  speaker,
  pace,
  enablePreprocessing,
  useCache,
  caseId,
  adminToken,
  onCompleted,
}: BugVerifierProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BugCheckResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const audioRefs = useRef<Record<number, HTMLAudioElement | null>>({});

  const handleRun = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await runBugCheck(
        {
          text,
          language,
          model,
          speaker,
          pace,
          enable_preprocessing: enablePreprocessing,
          runs: 3,
          use_cache: useCache,
          case_id: caseId,
        },
        adminToken
      );
      setResult(res);
      onCompleted?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Flakiness check failed");
    } finally {
      setLoading(false);
    }
  };

  const seekAndPlay = (runNum: number, seconds: number | null) => {
    const el = audioRefs.current[runNum];
    if (!el) return;
    if (typeof seconds === "number" && Number.isFinite(seconds)) {
      el.currentTime = Math.max(0, seconds);
    }
    void el.play();
  };

  const handleCopy = async () => {
    if (!result?.report) return;
    try {
      await navigator.clipboard.writeText(result.report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard copy failed; use Download .md instead.");
    }
  };

  const handleDownload = () => {
    if (!result?.report) return;
    const blob = new Blob([result.report], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `echobreak-bug-report-${result.language}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
        <div>
          <h2 className="text-base font-extrabold tracking-[-0.02em] text-[#0F0F12]">
            3-Run Flakiness Verifier
          </h2>
          <p className="mt-0.5 text-xs font-medium text-[#52525B]">
            Executes 3 independent Bulbul TTS &rarr; Saaras v4 STT passes on the
            current prompt to separate deterministic bugs from one-off flakes.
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
            onClick={handleRun}
            disabled={loading || !text.trim()}
            className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-4 py-2 text-xs font-extrabold text-[#0F0F12] shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Running 3 passes..." : "Run 3-Run Verifier →"}
          </button>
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
          No flakiness check yet. Click{" "}
          <strong className="text-[#0F0F12]">Run 3-Run Verifier</strong> to test
          reproducibility and export a Markdown bug report.
        </div>
      ) : (
        <>
          {result.warnings && result.warnings.length > 0 && (
            <div className="rounded-xl border-2 border-[#0F0F12] bg-[#FEF3C7] px-4 py-2.5 text-xs font-semibold text-[#92400E]">
              {result.warnings.map((w, i) => (
                <div key={i}>&bull; {w}</div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`rounded-full border-2 border-[#0F0F12] px-3 py-1 font-mono text-xs font-extrabold uppercase shadow-[2px_2px_0px_#0F0F12] ${
                  result.voice_suspect
                    ? "bg-[#D4143D] text-white"
                    : "bg-[#059669] text-white"
                }`}
              >
                {result.voice_suspect
                  ? "VOICE_SUSPECT — RECURRING FAILURE"
                  : "NO CONSISTENT FAILURE"}
              </span>
              <span className="font-mono text-[11px] font-bold text-[#52525B]">
                {result.model} &middot; {result.speaker} &middot;{" "}
                {result.language} &middot; {result.pace.toFixed(2)}x
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
              >
                {copied ? "Copied!" : "Copy Markdown"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
              >
                Download .md
              </button>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
            <h3 className="mb-3 font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
              Recurring Failures
            </h3>
            {result.bugs.length === 0 ? (
              <p className="text-xs font-bold text-[#065F46]">
                All 3 runs matched the normalized input text with zero diffs.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b-2 border-[#0F0F12] font-mono text-[11px] uppercase text-[#52525B]">
                    <tr>
                      <th className="py-2 pr-3 font-bold">Consistency</th>
                      <th className="py-2 pr-3 font-bold">Category</th>
                      <th className="py-2 pr-3 font-bold">Expected &rarr; Heard</th>
                      <th className="py-2 pr-3 font-bold">Time</th>
                      <th className="py-2 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-[#F0ECE1] font-medium text-[#0F0F12]">
                    {result.bugs.map((bug, idx) => (
                      <tr key={`${bug.type}-${bug.expected}-${bug.heard}-${idx}`}>
                        <td className="py-2.5 pr-3 font-mono font-extrabold text-[#0F0F12]">
                          {bug.consistency}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] font-bold">
                          {bug.category || bug.type}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-mono">{bug.expected || "\u2205"}</span>{" "}
                          &rarr;{" "}
                          <span className="rounded bg-[#FEF3C7] px-1 font-mono font-bold text-[#92400E]">
                            {bug.heard || "\u2205"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#52525B]">
                          {bug.at_seconds !== null ? `${bug.at_seconds}s` : "n/a"}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-full border-[1.5px] border-[#0F0F12] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                              bug.is_harmless_candidate
                                ? "bg-[#FEF3C7] text-[#92400E]"
                                : bug.voice_suspect
                                  ? "bg-[#D4143D] text-white"
                                  : "bg-[#F0ECE1] text-[#0F0F12]"
                            }`}
                          >
                            {bug.is_harmless_candidate
                              ? "harmless?"
                              : bug.voice_suspect
                                ? "suspect"
                                : "flaky"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {result.runs.map((run) => (
              <article
                key={run.run}
                className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]"
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-lg border-2 border-[#0F0F12] bg-[#0F0F12] px-2 py-0.5 font-mono text-xs font-extrabold text-[#CCFF00]">
                    Run {run.run}
                  </span>
                  <div className="flex flex-wrap gap-1 font-mono text-[10px] font-bold">
                    <span className="rounded-full border border-[#0F0F12] bg-[#0F0F12] px-2 py-0.5 text-white">
                      WER {run.wer.toFixed(3)}
                    </span>
                    <span className="rounded-full border border-[#0F0F12] bg-[#F0ECE1] px-2 py-0.5">
                      CER {run.cer.toFixed(3)}
                    </span>
                    <span className="rounded-full border border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 text-[#52525B]">
                      {run.latency_ms} ms
                    </span>
                  </div>
                </div>
                <p className="mb-3 rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-2.5 text-xs font-semibold leading-relaxed text-[#0F0F12]">
                  {run.heard}
                </p>
                {run.audio && (
                  <audio
                    ref={(el) => {
                      audioRefs.current[run.run] = el;
                    }}
                    controls
                    src={`data:audio/wav;base64,${run.audio}`}
                    className="mb-3 h-10 w-full"
                  />
                )}
                {run.errors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {run.errors.map((err, idx) => (
                      <button
                        key={`${run.run}-${idx}`}
                        type="button"
                        onClick={() => seekAndPlay(run.run, err.at_seconds)}
                        className={`rounded-full border-[1.5px] border-[#0F0F12] px-2.5 py-0.5 text-[10px] font-bold shadow-[2px_2px_0px_#0F0F12] transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none ${
                          err.is_harmless_candidate
                            ? "bg-[#FEF3C7] text-[#92400E]"
                            : "bg-[#D4143D] text-white"
                        }`}
                      >
                        {err.category || err.type}:{" "}
                        <span className="font-mono">{err.expected || "\u2205"}</span> &rarr;{" "}
                        <span className="font-mono">{err.heard || "\u2205"}</span>
                        {err.at_seconds !== null ? (
                          <span className="ml-1 font-mono">@ {err.at_seconds}s</span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                )}
                {(run.tts_request_id || run.stt_request_id) && (
                  <p className="mt-2 truncate font-mono text-[10px] font-semibold text-[#52525B]">
                    TTS: {run.tts_request_id || "n/a"} &middot; STT:{" "}
                    {run.stt_request_id || "n/a"}
                  </p>
                )}
              </article>
            ))}
          </div>

          <details className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
            <summary className="cursor-pointer font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
              Preview Generated Markdown Report ▾
            </summary>
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 font-mono text-[11px] text-[#0F0F12]">
              {result.report}
            </pre>
          </details>
        </>
      )}
    </section>
  );
}

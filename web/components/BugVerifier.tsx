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
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            3-Run Flakiness Verifier
          </h2>
          <p className="text-xs text-slate-400">
            Executes 3 independent Bulbul TTS &rarr; Saaras v4 STT passes on the
            current prompt &amp; controls to separate deterministic failures
            from one-off flakes.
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
            onClick={handleRun}
            disabled={loading || !text.trim()}
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Running 3 passes..." : "Run 3-Run Verifier"}
          </button>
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
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
          No flakiness check yet. Click <strong>Run 3-Run Verifier</strong> to
          test reproducibility and export a Markdown bug report.
        </div>
      ) : (
        <>
          {result.warnings && result.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
              {result.warnings.map((w, i) => (
                <div key={i}>&bull; {w}</div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  result.voice_suspect
                    ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/40"
                    : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                }`}
              >
                {result.voice_suspect
                  ? "voice_suspect — Recurring Failure"
                  : "No Consistent Failure"}
              </span>
              <span className="text-xs text-slate-400">
                {result.model} &middot; {result.speaker} &middot;{" "}
                {result.language} &middot; pace {result.pace.toFixed(2)}x
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700"
              >
                {copied ? "Copied!" : "Copy Markdown"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25"
              >
                Download .md
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recurring Failures
            </h3>
            {result.bugs.length === 0 ? (
              <p className="text-sm text-emerald-300">
                All 3 runs matched the normalized input text with zero diffs.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Consistency</th>
                      <th className="py-2 pr-3 font-medium">Category / Type</th>
                      <th className="py-2 pr-3 font-medium">
                        Expected &rarr; Heard
                      </th>
                      <th className="py-2 pr-3 font-medium">Timestamp</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {result.bugs.map((bug, idx) => (
                      <tr key={`${bug.type}-${bug.expected}-${bug.heard}-${idx}`}>
                        <td className="py-2 pr-3 font-mono text-orange-300">
                          {bug.consistency}
                        </td>
                        <td className="py-2 pr-3">{bug.category || bug.type}</td>
                        <td className="py-2 pr-3">
                          <span className="text-slate-300">
                            {bug.expected || "\u2205"}
                          </span>{" "}
                          &rarr;{" "}
                          <span className="text-amber-200">
                            {bug.heard || "\u2205"}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-400">
                          {bug.at_seconds !== null ? `${bug.at_seconds}s` : "n/a"}
                        </td>
                        <td className="py-2">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              bug.is_harmless_candidate
                                ? "bg-sky-500/15 text-sky-200"
                                : bug.voice_suspect
                                  ? "bg-rose-500/15 text-rose-200"
                                  : "bg-slate-800 text-slate-400"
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

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {result.runs.map((run) => (
              <article
                key={run.run}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">
                    Run {run.run}
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-orange-300">
                      WER {run.wer.toFixed(3)}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-sky-300">
                      CER {run.cer.toFixed(3)}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                      {run.latency_ms} ms
                    </span>
                  </div>
                </div>
                <p className="mb-3 text-sm text-slate-200">{run.heard}</p>
                {run.audio && (
                  <audio
                    ref={(el) => {
                      audioRefs.current[run.run] = el;
                    }}
                    controls
                    src={`data:audio/wav;base64,${run.audio}`}
                    className="mb-3 h-9 w-full"
                  />
                )}
                {run.errors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {run.errors.map((err, idx) => (
                      <button
                        key={`${run.run}-${idx}`}
                        type="button"
                        onClick={() => seekAndPlay(run.run, err.at_seconds)}
                        className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200 transition hover:bg-amber-500/20"
                      >
                        {err.category || err.type}: {err.expected || "\u2205"} &rarr;{" "}
                        {err.heard || "\u2205"}
                        {err.at_seconds !== null ? ` @ ${err.at_seconds}s` : ""}
                      </button>
                    ))}
                  </div>
                )}
                {(run.tts_request_id || run.stt_request_id) && (
                  <p className="mt-2 truncate font-mono text-[10px] text-slate-500">
                    TTS: {run.tts_request_id || "n/a"} &middot; STT:{" "}
                    {run.stt_request_id || "n/a"}
                  </p>
                )}
              </article>
            ))}
          </div>

          <details className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-400">
              Preview Generated Markdown Report
            </summary>
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-200">
              {result.report}
            </pre>
          </details>
        </>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import type { HistoryItem, HumanEvaluation } from "@/lib/api";

export function HistoryAndEval({
  accessMode,
  history,
  evaluations,
  selectedTestId,
  onSelectTestId,
  onDeleteRun,
  onExport,
  onRefresh,
  onSubmitEval,
  bugReportMarkdown,
}: {
  accessMode: "demo" | "reviewer";
  history: HistoryItem[];
  evaluations: HumanEvaluation[];
  selectedTestId: string;
  onSelectTestId: (id: string) => void;
  onDeleteRun: (id: string) => Promise<void>;
  onExport: (id: string, format: "json" | "csv" | "markdown") => Promise<void>;
  onRefresh: () => void;
  onSubmitEval: (payload: {
    test_id: string;
    round_or_run: number | null;
    error_ref: string | null;
    verdict: HumanEvaluation["verdict"];
    pronunciation_rating: number | null;
    intelligibility_rating: number | null;
    reviewer: string;
    comment: string;
  }) => Promise<void>;
  bugReportMarkdown: string;
}) {
  const [runTypeFilter, setRunTypeFilter] = useState<string>("all");
  const [verdict, setVerdict] = useState<HumanEvaluation["verdict"]>("confirmed_real");
  const [roundNum, setRoundNum] = useState<string>("1");
  const [errorRef, setErrorRef] = useState<string>("");
  const [pronunciation, setPronunciation] = useState<number>(4);
  const [intelligibility, setIntelligibility] = useState<number>(4);
  const [reviewer, setReviewer] = useState<string>("human_tester");
  const [comment, setComment] = useState<string>("");
  const [savingEval, setSavingEval] = useState<boolean>(false);
  const [evalMessage, setEvalMessage] = useState<string | null>(null);
  const [evalIsError, setEvalIsError] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const filteredHistory = history.filter(
    (h) => runTypeFilter === "all" || h.run_type === runTypeFilter
  );

  const handleSaveEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTestId) {
      setEvalIsError(true);
      setEvalMessage("Select a recorded test run first.");
      return;
    }
    setSavingEval(true);
    setEvalMessage(null);
    setEvalIsError(false);
    try {
      await onSubmitEval({
        test_id: selectedTestId,
        round_or_run: roundNum ? Number(roundNum) : null,
        error_ref: errorRef.trim() || null,
        verdict,
        pronunciation_rating: pronunciation,
        intelligibility_rating: intelligibility,
        reviewer: reviewer.trim() || "human_tester",
        comment: comment.trim(),
      });
      setComment("");
      setErrorRef("");
      setEvalIsError(false);
      setEvalMessage("Human evaluation saved separately from automated findings.");
    } catch (err) {
      setEvalIsError(true);
      setEvalMessage(err instanceof Error ? err.message : "Failed to save evaluation.");
    } finally {
      setSavingEval(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!bugReportMarkdown) return;
    try {
      await navigator.clipboard.writeText(bugReportMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setEvalIsError(true);
      setEvalMessage("Clipboard copy failed; select and copy the Markdown manually.");
    }
  };

  const formatUtcTimestamp = (raw: string): string => {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return raw || "—";
    return dt.toISOString().replace("T", " ").slice(0, 19);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-[-0.02em] text-[#0F0F12]">
              Test History &amp; Exports
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#52525B]">
              Every run records UUID, UTC timestamp, config, request IDs, and WAV metadata.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={runTypeFilter}
              onChange={(e) => setRunTypeFilter(e.target.value)}
              aria-label="Filter history by type"
              className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-bold shadow-[2px_2px_0px_#0F0F12]"
            >
              <option value="all">All runs</option>
              <option value="telephone">telephone</option>
              <option value="compare">compare</option>
              <option value="bug_check">bug_check</option>
            </select>
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1]"
            >
              Refresh
            </button>
          </div>
        </div>

        {!filteredHistory.length ? (
          <div className="rounded-2xl border-2 border-dashed border-[#0F0F12]/40 bg-[#F0ECE1] p-6 text-center text-xs font-semibold text-[#52525B]">
            No recorded test runs yet. Run a drift loop, model comparison, or bug verification to populate history.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] shadow-[4px_4px_0px_#0F0F12]">
            <table className="w-full text-left text-xs">
              <thead className="border-b-2 border-[#0F0F12] bg-[#F0ECE1] font-mono text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3 font-extrabold">Test ID</th>
                  <th className="px-4 py-3 font-extrabold">Type</th>
                  <th className="px-4 py-3 font-extrabold">Locale</th>
                  <th className="px-4 py-3 font-extrabold">Model</th>
                  <th className="px-4 py-3 font-extrabold">UTC Time</th>
                  <th className="px-4 py-3 font-extrabold">Exports</th>
                  <th className="px-4 py-3 text-right font-extrabold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#F0ECE1] text-[#0F0F12]">
                {filteredHistory.map((item) => {
                  const active = item.test_id === selectedTestId;
                  return (
                    <tr
                      key={item.test_id}
                      className={active ? "bg-[#F0ECE1]" : "hover:bg-[#F6F4EC]"}
                    >
                      <td className="px-4 py-3 font-mono text-[11px] font-bold">
                        {item.test_id.slice(0, 8)}&hellip;
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold">
                        {item.run_type}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-extrabold text-[#0F0F12]">
                        {item.language}
                      </td>
                      <td className="px-4 py-3 font-semibold">{item.model}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#52525B]">
                        {formatUtcTimestamp(item.timestamp)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(["json", "csv", "markdown"] as const).map((fmt) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => void onExport(item.test_id, fmt)}
                              className="rounded border-2 border-[#0F0F12] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-bold hover:bg-[#F0ECE1]"
                            >
                              {fmt === "markdown" ? "MD" : fmt.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectTestId(item.test_id)}
                            className="rounded-lg border-2 border-[#0F0F12] bg-[#0F0F12] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#27272A]"
                          >
                            Evaluate
                          </button>
                          {accessMode === "reviewer" && (
                            <button
                              type="button"
                              onClick={() => void onDeleteRun(item.test_id)}
                              className="rounded-lg border-2 border-[#0F0F12] bg-[#D4143D] px-2 py-0.5 text-[10px] font-bold text-white"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleSaveEval}
          className="space-y-4 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-5 shadow-[4px_4px_0px_#0F0F12]"
        >
          <div>
            <h3 className="text-base font-extrabold tracking-[-0.02em] text-[#0F0F12]">
              Human Evaluation
            </h3>
            <p className="text-xs font-medium text-[#52525B]">
              Stored separately from automated model scores and LLM judgments.
            </p>
          </div>

          <label className="flex flex-col gap-1 text-[11px] font-bold uppercase text-[#52525B]">
            Test Run ID
            <select
              value={selectedTestId}
              onChange={(e) => onSelectTestId(e.target.value)}
              className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] px-3 py-2 font-mono text-xs font-bold text-[#0F0F12]"
            >
              <option value="">Select a test run...</option>
              {history.map((h) => (
                <option key={h.test_id} value={h.test_id}>
                  {h.test_id.slice(0, 8)} — {h.language} — {h.model} ({h.run_type})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[11px] font-bold uppercase text-[#52525B]">
              Human Verdict
              <select
                value={verdict}
                onChange={(e) => setVerdict(e.target.value as HumanEvaluation["verdict"])}
                className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-2 text-xs font-bold text-[#0F0F12]"
              >
                <option value="confirmed_real">Confirmed Real Error</option>
                <option value="harmless">Harmless Formatting / Script</option>
                <option value="false_positive">False Positive</option>
                <option value="needs_review">Needs Further Review</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px] font-bold uppercase text-[#52525B]">
              Round / Run #
              <input
                type="number"
                min={1}
                max={5}
                value={roundNum}
                onChange={(e) => setRoundNum(e.target.value)}
                className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-2 font-mono text-xs font-bold text-[#0F0F12]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-[11px] font-bold uppercase text-[#52525B]">
              <span>
                Pronunciation:{" "}
                <span className="font-mono text-[#0F0F12]">{pronunciation}/5</span>
              </span>
              <input
                type="range"
                min={1}
                max={5}
                value={pronunciation}
                onChange={(e) => setPronunciation(Number(e.target.value))}
                className="eb-slider"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[11px] font-bold uppercase text-[#52525B]">
              <span>
                Intelligibility:{" "}
                <span className="font-mono text-[#0F0F12]">{intelligibility}/5</span>
              </span>
              <input
                type="range"
                min={1}
                max={5}
                value={intelligibility}
                onChange={(e) => setIntelligibility(Number(e.target.value))}
                className="eb-slider"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[11px] font-bold uppercase text-[#52525B]">
              Reviewer Name
              <input
                type="text"
                value={reviewer}
                onChange={(e) => setReviewer(e.target.value)}
                className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#0F0F12]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-bold uppercase text-[#52525B]">
              Error Ref (optional)
              <input
                type="text"
                placeholder="AM dropped @ 9.57s"
                value={errorRef}
                onChange={(e) => setErrorRef(e.target.value)}
                className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#0F0F12] placeholder-[#71717A]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[11px] font-bold uppercase text-[#52525B]">
            Comments
            <textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What did you actually hear in the audio?"
              className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-2.5 text-xs font-medium text-[#0F0F12] placeholder-[#71717A]"
            />
          </label>

          <button
            type="submit"
            disabled={savingEval || !selectedTestId}
            className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-4 py-2 text-xs font-extrabold text-[#0F0F12] shadow-[3px_3px_0px_#0F0F12] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
          >
            {savingEval ? "Saving..." : "Save Human Evaluation →"}
          </button>

          {evalMessage && (
            <p
              role={evalIsError ? "alert" : "status"}
              className={`text-xs font-bold ${
                evalIsError ? "text-[#9F1239]" : "text-[#065F46]"
              }`}
            >
              {evalMessage}
            </p>
          )}
        </form>

        <div className="space-y-4 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-5 shadow-[4px_4px_0px_#0F0F12]">
          <h3 className="text-base font-extrabold tracking-[-0.02em] text-[#0F0F12]">
            Recorded Human Judgments ({evaluations.length})
          </h3>
          {!evaluations.length ? (
            <p className="text-xs font-medium text-[#52525B]">
              No human judgments recorded yet. Human ratings never overwrite automated metrics.
            </p>
          ) : (
            <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {evaluations.map((ev) => (
                <article
                  key={ev.evaluation_id}
                  className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full border border-[#0F0F12] bg-[#0F0F12] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        {ev.verdict}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border border-[#0F0F12] px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          ev.access_authenticated
                            ? "bg-[#FFFFFF] text-[#0F0F12]"
                            : "bg-[#FEF3C7] text-[#92400E]"
                        }`}
                      >
                        {ev.access_authenticated && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
                        )}
                        {ev.access_authenticated
                          ? "token auth"
                          : "public demo"}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-[#52525B]">
                      {ev.test_id.slice(0, 8)} &middot; {ev.reviewer}
                    </span>
                  </div>
                  <div className="mt-1.5 font-semibold text-[#0F0F12]">
                    Pronunciation:{" "}
                    <strong className="font-mono">{ev.pronunciation_rating ?? "—"}/5</strong>{" "}
                    &middot; Intelligibility:{" "}
                    <strong className="font-mono">{ev.intelligibility_rating ?? "—"}/5</strong>
                    {ev.round_or_run ? ` · Round ${ev.round_or_run}` : ""}
                  </div>
                  {ev.error_ref && (
                    <div className="mt-1 font-mono text-[11px] font-bold text-[#9F1239]">
                      Ref: {ev.error_ref}
                    </div>
                  )}
                  {ev.comment && <p className="mt-1 text-[#52525B]">{ev.comment}</p>}
                </article>
              ))}
            </div>
          )}

          {bugReportMarkdown && (
            <div className="border-t-2 border-[#0F0F12] pt-4">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-mono text-[11px] font-extrabold uppercase tracking-widest text-[#0F0F12]">
                  Latest Bug Report (Markdown)
                </h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyMarkdown()}
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-1 text-[11px] font-bold hover:bg-[#F0ECE1]"
                  >
                    {copied ? "Copied!" : "Copy MD"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-1 text-[11px] font-bold hover:bg-[#F0ECE1]"
                  >
                    Print / PDF
                  </button>
                </div>
              </div>
              <pre className="max-h-48 overflow-auto rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 font-mono text-[11px] text-[#0F0F12]">
                {bugReportMarkdown}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

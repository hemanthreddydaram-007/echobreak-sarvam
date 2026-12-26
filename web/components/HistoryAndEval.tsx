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
    <div className="space-y-8">
      {/* Test History */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Test History &amp; Exports</h2>
            <p className="text-xs text-slate-400">
              Every executed test records a UUID, UTC timestamp, config, request IDs, and WAV metadata.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={runTypeFilter}
              onChange={(e) => setRunTypeFilter(e.target.value)}
              aria-label="Filter history by type"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">All runs</option>
              <option value="telephone">telephone</option>
              <option value="compare">compare</option>
              <option value="bug_check">bug_check</option>
            </select>
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              Refresh
            </button>
          </div>
        </div>

        {!filteredHistory.length ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
            No recorded test runs yet. Run a drift loop, model comparison, or bug verification to populate history.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-4 py-3">Test ID</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Locale</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Timestamp (UTC)</th>
                  <th className="px-4 py-3">Exports</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-200">
                {filteredHistory.map((item) => {
                  const active = item.test_id === selectedTestId;
                  return (
                    <tr
                      key={item.test_id}
                      className={active ? "bg-orange-500/10" : "hover:bg-slate-800/30"}
                    >
                      <td className="px-4 py-3 font-mono text-[11px] text-white">
                        {item.test_id.slice(0, 8)}&hellip;
                      </td>
                      <td className="px-4 py-3">{item.run_type}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-sky-300">
                        {item.language}
                      </td>
                      <td className="px-4 py-3">{item.model}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                        {formatUtcTimestamp(item.timestamp)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(["json", "csv", "markdown"] as const).map((fmt) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => void onExport(item.test_id, fmt)}
                              className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800"
                            >
                              {fmt === "markdown" ? "MD" : fmt.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectTestId(item.test_id)}
                            className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-300 hover:bg-sky-500/25"
                          >
                            Evaluate
                          </button>
                          {accessMode === "reviewer" && (
                            <button
                              type="button"
                              onClick={() => void onDeleteRun(item.test_id)}
                              className="rounded bg-red-500/15 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-500/25"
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

      {/* Human Evaluation */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSaveEval}
          className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <div>
            <h3 className="text-base font-semibold text-white">Human Evaluation</h3>
            <p className="text-xs text-slate-400">
              Stored separately from automated model scores and LLM judgments.
            </p>
          </div>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            Test Run ID
            <select
              value={selectedTestId}
              onChange={(e) => onSelectTestId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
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
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Human Verdict
              <select
                value={verdict}
                onChange={(e) => setVerdict(e.target.value as HumanEvaluation["verdict"])}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="confirmed_real">Confirmed Real Error</option>
                <option value="harmless">Harmless Formatting / Script</option>
                <option value="false_positive">False Positive</option>
                <option value="needs_review">Needs Further Review</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Round / Run #
              <input
                type="number"
                min={1}
                max={5}
                value={roundNum}
                onChange={(e) => setRoundNum(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Pronunciation (1–5): {pronunciation}
              <input
                type="range"
                min={1}
                max={5}
                value={pronunciation}
                onChange={(e) => setPronunciation(Number(e.target.value))}
                className="accent-orange-500"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Intelligibility (1–5): {intelligibility}
              <input
                type="range"
                min={1}
                max={5}
                value={intelligibility}
                onChange={(e) => setIntelligibility(Number(e.target.value))}
                className="accent-sky-400"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Reviewer Name
              <input
                type="text"
                value={reviewer}
                onChange={(e) => setReviewer(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Error Ref (optional)
              <input
                type="text"
                placeholder="e.g. AM dropped @ 9.78s"
                value={errorRef}
                onChange={(e) => setErrorRef(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            Comments
            <textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What did you actually hear in the audio?"
              className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-white"
            />
          </label>

          <button
            type="submit"
            disabled={savingEval || !selectedTestId}
            className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
          >
            {savingEval ? "Saving..." : "Save Human Evaluation"}
          </button>

          {evalMessage && (
            <p
              role={evalIsError ? "alert" : "status"}
              className={`text-xs ${evalIsError ? "text-red-300" : "text-emerald-300"}`}
            >
              {evalMessage}
            </p>
          )}
        </form>

        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-base font-semibold text-white">
            Recorded Human Judgments ({evaluations.length})
          </h3>
          {!evaluations.length ? (
            <p className="text-xs text-slate-400">
              No human judgments recorded yet. Human ratings never overwrite automated metrics.
            </p>
          ) : (
            <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {evaluations.map((ev) => (
                <article
                  key={ev.evaluation_id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-violet-500/15 px-2 py-0.5 font-medium text-violet-300">
                        {ev.verdict}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          ev.access_authenticated
                            ? "bg-sky-500/15 text-sky-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {ev.access_authenticated
                          ? "token auth · identity unverified"
                          : "public demo · unverified"}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      test {ev.test_id.slice(0, 8)} &middot; {ev.reviewer}
                    </span>
                  </div>
                  <div className="mt-1.5 text-slate-300">
                    Pronunciation: <strong>{ev.pronunciation_rating ?? "—"}/5</strong> &middot;
                    Intelligibility: <strong>{ev.intelligibility_rating ?? "—"}/5</strong>
                    {ev.round_or_run ? ` · Round ${ev.round_or_run}` : ""}
                  </div>
                  {ev.error_ref && (
                    <div className="mt-1 text-[11px] text-amber-300">Ref: {ev.error_ref}</div>
                  )}
                  {ev.comment && <p className="mt-1 text-slate-400">{ev.comment}</p>}
                </article>
              ))}
            </div>
          )}

          {bugReportMarkdown && (
            <div className="border-t border-slate-800 pt-4">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Latest Bug Report (Markdown)
                </h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyMarkdown()}
                    className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
                  >
                    {copied ? "Copied!" : "Copy MD"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
                  >
                    Print / PDF
                  </button>
                </div>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-[11px] text-slate-300">
                {bugReportMarkdown}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

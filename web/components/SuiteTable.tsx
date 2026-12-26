"use client";

import { useMemo, useState } from "react";
import type { CoverageItem, TestCase } from "@/lib/api";

export function SuiteTable({
  cases,
  coverage,
  onLoadCase,
}: {
  cases: TestCase[];
  coverage: CoverageItem[];
  onLoadCase: (tc: TestCase) => void;
}) {
  const [langFilter, setLangFilter] = useState<string>("all");
  const [bucketFilter, setBucketFilter] = useState<string>("all");

  const languages = useMemo(
    () => Array.from(new Set(cases.map((c) => c.language))),
    [cases]
  );
  const buckets = useMemo(
    () => Array.from(new Set(cases.map((c) => c.bucket))),
    [cases]
  );

  const filtered = useMemo(
    () =>
      cases.filter(
        (c) =>
          (langFilter === "all" || c.language === langFilter) &&
          (bucketFilter === "all" || c.bucket === bucketFilter)
      ),
    [cases, langFilter, bucketFilter]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white">Multilingual Test Suite</h2>
        <p className="text-xs text-slate-400">
          19 curated presets across 11 locales. Coverage status reflects actual recorded test runs in history — unrun languages stay marked <code>NOT TESTED</code>.
        </p>
      </div>

      {coverage.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {coverage.map((c) => (
            <div
              key={c.language}
              className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono font-semibold text-white">{c.language}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    c.status === "TESTED"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {c.status}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">{c.label}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {c.preset_count} presets &middot; {c.recorded_runs} runs
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <select
          value={langFilter}
          onChange={(e) => setLangFilter(e.target.value)}
          aria-label="Filter by language"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
        >
          <option value="all">All languages</option>
          {languages.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <select
          value={bucketFilter}
          onChange={(e) => setBucketFilter(e.target.value)}
          aria-label="Filter by bucket"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
        >
          <option value="all">All buckets</option>
          {buckets.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <span className="text-xs text-slate-400">
          Showing {filtered.length} of {cases.length} presets
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="px-4 py-3">Preset ID</th>
              <th className="px-4 py-3">Locale</th>
              <th className="px-4 py-3">Bucket</th>
              <th className="px-4 py-3">Pace</th>
              <th className="px-4 py-3">History</th>
              <th className="px-4 py-3">Prompt Text</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-slate-200">
            {filtered.map((tc) => (
              <tr key={tc.id} className="hover:bg-slate-800/30">
                <td className="px-4 py-3 font-mono text-[11px] text-white">{tc.id}</td>
                <td className="px-4 py-3 font-mono text-[11px] text-sky-300">{tc.language}</td>
                <td className="px-4 py-3 text-slate-300">{tc.bucket}</td>
                <td className="px-4 py-3">{tc.pace}x</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      tc.tested_in_history
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {tc.tested_in_history ? "TESTED" : "NOT TESTED"}
                  </span>
                </td>
                <td className="max-w-md px-4 py-3 text-slate-300">{tc.text}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onLoadCase(tc)}
                    className="rounded-md bg-orange-500/15 px-2.5 py-1 text-[11px] font-medium text-orange-300 ring-1 ring-orange-500/30 hover:bg-orange-500/25"
                  >
                    Load
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

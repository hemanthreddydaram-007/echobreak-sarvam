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
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-[#0F0F12]">
          Multilingual Test Suite
        </h2>
        <p className="mt-0.5 text-xs font-medium text-[#52525B]">
          19 curated presets across 11 locales. Unrun languages stay honestly marked{" "}
          <code className="rounded border border-[#0F0F12] bg-[#F0ECE1] px-1 font-mono font-bold text-[#0F0F12]">
            NOT TESTED
          </code>
          .
        </p>
      </div>

      {coverage.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {coverage.map((c) => (
            <div
              key={c.language}
              className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-3 text-xs shadow-[3px_3px_0px_#0F0F12]"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono font-extrabold text-[#0F0F12]">
                  {c.language}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-extrabold ${
                    c.status === "TESTED"
                      ? "border-[#059669] bg-[#ECFDF5] text-[#065F46]"
                      : "border-[#0F0F12] bg-[#F0ECE1] text-[#52525B]"
                  }`}
                >
                  {c.status === "TESTED" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
                  )}
                  {c.status}
                </span>
              </div>
              <div className="mt-1 text-[11px] font-bold text-[#0F0F12]">{c.label}</div>
              <div className="mt-1 font-mono text-[10px] font-semibold text-[#52525B]">
                {c.preset_count} {c.preset_count === 1 ? "preset" : "presets"} &middot;{" "}
                {c.recorded_runs} {c.recorded_runs === 1 ? "run" : "runs"}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <select
          value={langFilter}
          onChange={(e) => setLangFilter(e.target.value)}
          aria-label="Filter by language"
          className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1.5 font-mono text-xs font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]"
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
          className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]"
        >
          <option value="all">All buckets</option>
          {buckets.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <span className="rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-1 font-mono text-[11px] font-bold text-[#0F0F12]">
          {filtered.length} / {cases.length} presets
        </span>
      </div>

      <div className="overflow-x-auto rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] shadow-[4px_4px_0px_#0F0F12]">
        <table className="w-full text-left text-xs">
          <thead className="border-b-2 border-[#0F0F12] bg-[#F0ECE1] font-mono text-[11px] uppercase text-[#0F0F12]">
            <tr>
              <th className="px-4 py-3 font-extrabold">Preset ID</th>
              <th className="px-4 py-3 font-extrabold">Locale</th>
              <th className="px-4 py-3 font-extrabold">Bucket</th>
              <th className="px-4 py-3 font-extrabold">Pace</th>
              <th className="px-4 py-3 font-extrabold">History</th>
              <th className="px-4 py-3 font-extrabold">Prompt Text</th>
              <th className="px-4 py-3 text-right font-extrabold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-[#F0ECE1] text-[#0F0F12]">
            {filtered.map((tc) => (
              <tr key={tc.id} className="transition hover:bg-[#F6F4EC]">
                <td className="px-4 py-3 font-mono text-[11px] font-bold">{tc.id}</td>
                <td className="px-4 py-3 font-mono text-[11px] font-extrabold text-[#0F0F12]">
                  {tc.language}
                </td>
                <td className="px-4 py-3 font-medium text-[#52525B]">{tc.bucket}</td>
                <td className="px-4 py-3 font-mono text-[11px] font-bold">{tc.pace}x</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                      tc.tested_in_history
                        ? "border-[#059669] bg-[#ECFDF5] text-[#065F46]"
                        : "border-[#0F0F12] bg-[#F0ECE1] text-[#52525B]"
                    }`}
                  >
                    {tc.tested_in_history && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
                    )}
                    {tc.tested_in_history ? "TESTED" : "NOT TESTED"}
                  </span>
                </td>
                <td className="max-w-md px-4 py-3 font-semibold">{tc.text}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onLoadCase(tc)}
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#CCFF00] px-2.5 py-1 text-[11px] font-extrabold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                  >
                    Load →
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

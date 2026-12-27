"use client";

import type { PrismResponse } from "@/lib/api";

interface PrismGateCardProps {
  prism: PrismResponse | null;
  loading: boolean;
  error: string | null;
}

export function PrismGateCard({ prism, loading, error }: PrismGateCardProps) {
  const factPct = prism ? Math.round(prism.critical_fact_loss * 100) : 0;
  const rolePct = prism ? Math.round(prism.pronoun_or_role_flip * 100) : 0;

  const headerBg = prism?.critical_risk
    ? "bg-[#D4143D] text-white"
    : prism
      ? "bg-[#00D084] text-[#0F0F12]"
      : "bg-[#F0ECE1] text-[#0F0F12]";

  return (
    <section
      aria-label="Sarvam Prism Severity Gate"
      className="overflow-hidden rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] shadow-[4px_4px_0px_#0F0F12]"
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0F0F12] px-4 py-2.5 ${headerBg}`}
      >
        <div>
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-widest">
            Sarvam Prism Severity Gate
          </h2>
          <p className="text-[11px] font-medium opacity-90">
            Calibrated System-1 risk gate (unmodified raw probabilities)
          </p>
        </div>
        {prism && (
          <span className="rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-0.5 font-mono text-[11px] font-extrabold uppercase text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
            {prism.critical_risk ? "CRITICAL RISK" : "LOW RISK"}
          </span>
        )}
      </div>

      <div className="p-4">
        {loading ? (
          <p className="font-mono text-xs font-semibold text-[#52525B]">
            Scoring calibrated risk via sarvam-prism...
          </p>
        ) : error ? (
          <p className="rounded-xl border-2 border-[#0F0F12] bg-[#FFB800]/25 px-3 py-2 text-xs font-bold text-[#0F0F12]">
            {error}
          </p>
        ) : prism ? (
          <div className="space-y-3 text-xs">
            {prism.critical_risk && prism.risk_reason && (
              <div className="rounded-xl border-2 border-[#0F0F12] bg-[#FF3B5C]/12 px-3 py-2 text-xs font-bold text-[#0F0F12]">
                <span className="uppercase tracking-wider text-[#C81E3E]">
                  Gate trigger:{" "}
                </span>
                <code className="font-mono">{prism.risk_reason}</code>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0F0F12]">Critical Fact Loss</span>
                  <span className="font-mono text-sm font-extrabold text-[#0F0F12]">
                    {factPct}%
                  </span>
                </div>
                <div className="h-4 w-full overflow-hidden rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF]">
                  <div
                    className={`h-full border-r-2 border-[#0F0F12] transition-all ${
                      prism.critical_fact_loss >= 0.5
                        ? "bg-[#FF3B5C]"
                        : "bg-[#00D084]"
                    }`}
                    style={{ width: `${Math.max(4, factPct)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0F0F12]">Pronoun / Role Flip</span>
                  <span className="font-mono text-sm font-extrabold text-[#0F0F12]">
                    {rolePct}%
                  </span>
                </div>
                <div className="h-4 w-full overflow-hidden rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF]">
                  <div
                    className={`h-full border-r-2 border-[#0F0F12] transition-all ${
                      prism.pronoun_or_role_flip >= 0.5
                        ? "bg-[#FFB800]"
                        : "bg-[#00D084]"
                    }`}
                    style={{ width: `${Math.max(4, rolePct)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#52525B]">Severity</span>
                <span className="rounded-md border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 font-mono font-extrabold uppercase text-[#0F0F12]">
                  {prism.severity.label}
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#52525B]">
                  {Math.round(prism.severity.confidence * 100)}% conf
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-bold text-[#52525B]">Category</span>
                <span className="rounded-md border-2 border-[#0F0F12] bg-[#7C3AED] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  {prism.failure_category.choice.replaceAll("_", " ")} (
                  {Math.round(prism.failure_category.confidence * 100)}%)
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#52525B]">
              <span>{prism.model}</span>
              <span>
                {prism.cached ? "CACHED · 0 CREDITS" : `${prism.latency_ms} ms`}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs font-medium text-[#52525B]">
            Calibrated fact-loss, pronoun-flip, and severity bars appear here after
            running a drift loop.
          </p>
        )}
      </div>
    </section>
  );
}

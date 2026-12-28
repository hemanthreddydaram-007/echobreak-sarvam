"use client";

import type { SystemStatusResponse } from "@/lib/api";

export function StatusPanel({
  status,
  loading,
  error,
  accessMode,
  onRefresh,
  onDismissError,
  onPruneCache,
}: {
  status: SystemStatusResponse | null;
  loading: boolean;
  error: string | null;
  accessMode: "demo" | "reviewer";
  onRefresh: () => void;
  onDismissError?: () => void;
  onPruneCache?: () => Promise<void>;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-[#0F0F12]">
            System &amp; API Status
          </h2>
          <p className="mt-0.5 text-xs font-medium text-[#52525B]">
            Live readiness reported directly by the EchoBreak backend (no secrets exposed).
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-3.5 py-1.5 text-xs font-extrabold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50"
        >
          {loading ? "Checking..." : "Refresh Status"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0F0F12] bg-[#D4143D] px-4 py-3 text-xs font-bold text-white shadow-[3px_3px_0px_#0F0F12]"
        >
          <span className="min-w-0 flex-1">{error}</span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1] disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? "Retrying..." : "Retry"}
            </button>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                title="Dismiss error"
                className="flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] font-mono text-sm font-extrabold leading-none text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1]"
              >
                &times;
              </button>
            )}
          </div>
        </div>
      )}

      {!status ? (
        <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-6 text-xs font-semibold text-[#52525B] shadow-[4px_4px_0px_#0F0F12]">
          Backend status not loaded yet. Note: if pointing to an older deployed backend, upgrade the backend to v0.3.0 to expose <code className="font-mono font-bold text-[#0F0F12]">/api/status</code>.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
              <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                API Version
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#0F0F12]">
                v{status.version}
              </div>
            </div>
            <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
              <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                Sarvam API Key
              </div>
              <div className="mt-1 flex items-center gap-2 text-lg font-extrabold text-[#0F0F12]">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    status.api_key_configured ? "bg-[#059669]" : "bg-[#D4143D]"
                  }`}
                  aria-hidden="true"
                />
                <span>{status.api_key_configured ? "Configured" : "BLOCKED (missing)"}</span>
              </div>
            </div>
            <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
              <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                Beta / Preview TTS
              </div>
              <div className="mt-1.5">
                <span
                  className={`inline-flex rounded-full border border-[#0F0F12] px-2.5 py-0.5 font-mono text-xs font-extrabold uppercase ${
                    status.preview_tts_configured
                      ? "bg-[#ECFDF5] text-[#065F46]"
                      : "bg-[#FEF3C7] text-[#92400E]"
                  }`}
                >
                  {status.preview_tts_status}
                </span>
              </div>
            </div>
            <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
              <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                Rate Limit
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#0F0F12]">
                {status.rate_limit.max_requests} / {status.rate_limit.window_seconds}s
              </div>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FEF3C7] px-4 py-3 text-xs font-bold text-[#92400E] shadow-[3px_3px_0px_#0F0F12]">
            <span className="font-mono uppercase">Preview Model Status:</span>{" "}
            {status.preview_tts_note}
          </div>

          <div className="overflow-x-auto rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] shadow-[4px_4px_0px_#0F0F12]">
            <table className="w-full text-left text-xs">
              <thead className="border-b-2 border-[#0F0F12] bg-[#F0ECE1] font-mono text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3 font-extrabold">Product</th>
                  <th className="px-4 py-3 font-extrabold">Models</th>
                  <th className="px-4 py-3 font-extrabold">Tier</th>
                  <th className="px-4 py-3 font-extrabold">Status</th>
                  <th className="px-4 py-3 font-extrabold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#F0ECE1] text-[#0F0F12]">
                {status.products.map((p) => (
                  <tr key={p.name}>
                    <td className="px-4 py-3 font-bold">{p.name}</td>
                    <td className="px-4 py-3 font-mono text-[11px] font-extrabold text-[#0F0F12]">
                      {p.models.join(", ")}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#52525B]">{p.tier}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                          p.status.startsWith("ready")
                            ? "border-[#059669] bg-[#ECFDF5] text-[#065F46]"
                            : "border-[#0F0F12] bg-[#FEF3C7] text-[#92400E]"
                        }`}
                      >
                        {p.status.startsWith("ready") && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
                        )}
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#52525B]">{p.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 text-xs shadow-[4px_4px_0px_#0F0F12]">
            <div className="mb-1 font-extrabold text-[#0F0F12]">Allowed CORS Origins</div>
            <div className="font-mono text-[11px] font-semibold text-[#52525B]">
              {status.allowed_origins.join(", ")}
            </div>
          </div>

          {status.access_control && (
            <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 text-xs shadow-[4px_4px_0px_#0F0F12]">
              <div className="mb-1 font-extrabold text-[#0F0F12]">
                Access Control &amp; Evaluation Trust
              </div>
              <div className="font-medium">
                Admin auth:{" "}
                <strong className={status.access_control.admin_auth_configured ? "text-[#065F46]" : "text-[#92400E]"}>
                  {status.access_control.admin_auth_configured ? "Configured" : "Not configured"}
                </strong>{" "}
                &middot; Demo mode:{" "}
                <strong className="font-mono">
                  {status.access_control.demo_mode ? "ON" : "OFF"}
                </strong>{" "}
                &middot; Trusted proxy hops:{" "}
                <strong className="font-mono">
                  {status.rate_limit.trusted_proxy_count ?? 0}
                </strong>
              </div>
              <div className="mt-1 text-[#52525B]">
                {status.access_control.eval_trust_note}
              </div>
            </div>
          )}

          {status.cache && (
            <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 text-xs shadow-[4px_4px_0px_#0F0F12]">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-extrabold text-[#0F0F12]">
                  Audio Cache Retention
                </span>
                {accessMode === "reviewer" && onPruneCache && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onPruneCache()}
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-0.5 text-[11px] font-bold hover:bg-[#FFFFFF] disabled:opacity-50"
                  >
                    {loading ? "Working..." : "Prune Expired Cache"}
                  </button>
                )}
              </div>
              <div className="font-mono text-[11px] font-bold">
                Entries: {status.cache.entry_count} / {status.cache.max_entries} &middot;
                TTL: {status.cache.ttl_seconds}s &middot; Size:{" "}
                {(status.cache.total_bytes / 1024).toFixed(1)} KB
              </div>
              <div className="mt-1 text-[#52525B]">{status.cache.retention_note}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

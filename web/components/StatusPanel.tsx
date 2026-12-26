"use client";

import type { SystemStatusResponse } from "@/lib/api";

export function StatusPanel({
  status,
  loading,
  error,
  accessMode,
  onRefresh,
  onPruneCache,
}: {
  status: SystemStatusResponse | null;
  loading: boolean;
  error: string | null;
  accessMode: "demo" | "reviewer";
  onRefresh: () => void;
  onPruneCache?: () => Promise<void>;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">System &amp; API Status</h2>
          <p className="text-xs text-slate-400">
            Live readiness reported directly by the EchoBreak backend (no secrets exposed).
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? "Checking..." : "Refresh Status"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {!status ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-400">
          Backend status not loaded yet. Note: if pointing to an older deployed backend, upgrade the backend to v0.3.0 to expose <code>/api/status</code>.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs text-slate-400">API Version</div>
              <div className="mt-1 text-lg font-semibold text-white">v{status.version}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs text-slate-400">Sarvam API Key</div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  status.api_key_configured ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {status.api_key_configured ? "Configured" : "BLOCKED (missing)"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs text-slate-400">Beta / Preview TTS</div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  status.preview_tts_configured ? "text-sky-300" : "text-amber-300"
                }`}
              >
                {status.preview_tts_status}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs text-slate-400">Rate Limit</div>
              <div className="mt-1 text-sm font-semibold text-white">
                {status.rate_limit.max_requests} req / {status.rate_limit.window_seconds}s
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
            <strong>Preview Model Status:</strong> {status.preview_tts_note}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Models</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-200">
                {status.products.map((p) => (
                  <tr key={p.name}>
                    <td className="px-4 py-3 font-medium text-white">{p.name}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-sky-300">
                      {p.models.join(", ")}
                    </td>
                    <td className="px-4 py-3">{p.tier}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          p.status.startsWith("ready")
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-400">{p.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
            <div className="mb-1 font-medium text-white">Allowed CORS Origins</div>
            <div className="font-mono text-[11px] text-slate-400">
              {status.allowed_origins.join(", ")}
            </div>
          </div>

          {status.access_control && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
              <div className="mb-1 font-medium text-white">Access Control &amp; Evaluation Trust</div>
              <div>
                Admin auth:{" "}
                <strong className={status.access_control.admin_auth_configured ? "text-emerald-300" : "text-amber-300"}>
                  {status.access_control.admin_auth_configured ? "Configured" : "Not configured"}
                </strong>{" "}
                &middot; Demo mode: <strong>{status.access_control.demo_mode ? "ON" : "OFF"}</strong>{" "}
                &middot; Trusted proxy hops:{" "}
                <strong>{status.rate_limit.trusted_proxy_count ?? 0}</strong>
              </div>
              <div className="mt-1 text-slate-400">{status.access_control.eval_trust_note}</div>
            </div>
          )}

          {status.cache && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-medium text-white">Audio Cache Retention</span>
                {accessMode === "reviewer" && onPruneCache && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onPruneCache()}
                    className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                  >
                    {loading ? "Working..." : "Prune Expired Cache"}
                  </button>
                )}
              </div>
              <div>
                Entries: <strong>{status.cache.entry_count}</strong> / {status.cache.max_entries}{" "}
                &middot; TTL: <strong>{status.cache.ttl_seconds}s</strong> &middot; Size:{" "}
                <strong>{(status.cache.total_bytes / 1024).toFixed(1)} KB</strong>
              </div>
              <div className="mt-1 text-slate-400">{status.cache.retention_note}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

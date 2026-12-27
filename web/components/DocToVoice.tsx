"use client";

import { useState } from "react";
import { runDocExtract, type DocExtractResponse } from "@/lib/api";

const SUPPORTED_LANGS = [
  "en-IN",
  "hi-IN",
  "te-IN",
  "ta-IN",
  "bn-IN",
  "mr-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "pa-IN",
  "od-IN",
];
const MAX_DOC_BYTES = 5 * 1024 * 1024;

interface DocToVoiceProps {
  defaultLanguage: string;
  useCache: boolean;
  onLoadIntoLoop: (extractedText: string, language: string) => void;
}

export function DocToVoice({
  defaultLanguage,
  useCache,
  onLoadIntoLoop,
}: DocToVoiceProps) {
  const [selectedLanguage, setSelectedLanguage] = useState<string | null>(null);
  const language = selectedLanguage ?? defaultLanguage;
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocExtractResponse | null>(null);

  const handleFileChange = (selected: File | null) => {
    setError(null);
    if (!selected) {
      setFile(null);
      return;
    }
    if (selected.size > MAX_DOC_BYTES) {
      setFile(null);
      setError("File exceeds the 5 MB limit for Sarvam Document AI.");
      return;
    }
    setFile(selected);
  };

  const handleExtract = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runDocExtract(file, language, useCache);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Document AI extraction failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Sarvam Document AI &mdash; Scan-to-Voice Drift Tester
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Upload a PDF, PNG, or JPEG Indian ticket, invoice, or notice (max 5 MB).
              Sarvam Vision parses the layout and extracts text ready for the Bulbul
              TTS &rarr; Saaras STT drift loop.
            </p>
          </div>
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
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs text-slate-300 sm:col-span-2">
            Document File (PDF, PNG, JPG &le; 5 MB)
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 file:mr-3 file:rounded file:border-0 file:bg-slate-800 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-slate-700"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            Document Language
            <select
              value={language}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {SUPPORTED_LANGS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            {file
              ? `Selected: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`
              : "No file selected."}
          </span>
          <button
            type="button"
            onClick={() => void handleExtract()}
            disabled={loading || !file}
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Parsing with Document AI..." : "Extract Text"}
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
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
          Upload a ticket, invoice, or notice above and click{" "}
          <strong>Extract Text</strong> to inspect OCR output and load it into the
          Telephone Loop.
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span className="rounded bg-slate-800 px-2 py-0.5 text-emerald-300">
                {result.status}
              </span>
              <span>
                {result.page_count} page{result.page_count === 1 ? "" : "s"} &middot;{" "}
                {result.block_count} block{result.block_count === 1 ? "" : "s"} &middot;{" "}
                {result.latency_ms} ms
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                job: {result.job_id}
              </span>
            </div>
            <button
              type="button"
              disabled={!result.preview_text.trim()}
              onClick={() => onLoadIntoLoop(result.preview_text, result.language)}
              className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
            >
              Load Extracted Text into Telephone Loop
            </button>
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
              TTS Prompt Preview {result.truncated ? "(capped to 500 chars)" : ""}
            </div>
            <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm text-white">
              {result.preview_text || "(No text blocks returned.)"}
            </p>
          </div>

          {result.full_text && result.truncated && (
            <details className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <summary className="cursor-pointer text-xs font-medium text-slate-300">
                View Full Extracted Text ({result.full_text.length} chars)
              </summary>
              <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap text-xs text-slate-200">
                {result.full_text}
              </pre>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

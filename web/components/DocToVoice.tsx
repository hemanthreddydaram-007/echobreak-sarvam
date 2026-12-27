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
    <section className="space-y-5">
      <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-5 shadow-[4px_4px_0px_#0F0F12]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-extrabold tracking-[-0.02em] text-[#0F0F12]">
              Sarvam Document AI &mdash; Scan-to-Voice Drift Tester
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#52525B]">
              Upload a PDF, PNG, or JPEG Indian ticket, invoice, or notice (max 5 MB).
              Sarvam Vision extracts text ready for the Bulbul TTS &rarr; Saaras STT drift loop.
            </p>
          </div>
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
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-[#52525B] sm:col-span-2">
            Document File (PDF, PNG, JPG &le; 5 MB)
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] px-3 py-2 text-xs font-semibold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] file:mr-3 file:rounded-lg file:border-2 file:border-[#0F0F12] file:bg-[#FFFFFF] file:px-3 file:py-1 file:text-xs file:font-extrabold file:text-[#0F0F12] hover:file:bg-[#F0ECE1]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-[#52525B]">
            Document Language
            <select
              value={language}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-2.5 font-mono text-xs font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] focus:outline-none"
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
          <span className="font-mono text-[11px] font-bold text-[#52525B]">
            {file
              ? `${file.name} (${(file.size / 1024).toFixed(1)} KB)`
              : "No file selected."}
          </span>
          <button
            type="button"
            onClick={() => void handleExtract()}
            disabled={loading || !file}
            className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-4 py-2 text-xs font-extrabold text-[#0F0F12] shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:bg-[#F0ECE1] disabled:text-[#64748B] disabled:shadow-none"
          >
            {loading ? "Parsing with Document AI..." : "Extract Text →"}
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
          Upload a ticket, invoice, or notice above and click{" "}
          <strong className="text-[#0F0F12]">Extract Text</strong> to inspect OCR
          output and load it into the Telephone Loop.
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-5 shadow-[4px_4px_0px_#0F0F12]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F0F12] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-extrabold uppercase text-[#065F46]">
                <span className="h-2 w-2 rounded-full bg-[#059669]" aria-hidden="true" />
                {result.status}
              </span>
              <span className="font-mono text-[11px] font-bold text-[#0F0F12]">
                {result.page_count}p &middot; {result.block_count} blocks &middot;{" "}
                {result.latency_ms} ms
              </span>
              <span className="font-mono text-[10px] font-semibold text-[#52525B]">
                job:{result.job_id}
              </span>
            </div>
            <button
              type="button"
              disabled={!result.preview_text.trim()}
              onClick={() => onLoadIntoLoop(result.preview_text, result.language)}
              className="rounded-xl border-2 border-[#0F0F12] bg-[#0F0F12] px-4 py-2 text-xs font-extrabold text-[#CCFF00] shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] hover:bg-[#1F1F24] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
            >
              Load Extracted Text into Telephone Loop →
            </button>
          </div>

          <div>
            <div className="mb-1.5 font-mono text-[10px] font-extrabold uppercase tracking-widest text-[#52525B]">
              TTS Prompt Preview {result.truncated ? "(capped to 500 chars)" : ""}
            </div>
            <p className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 text-sm font-semibold leading-relaxed text-[#0F0F12]">
              {result.preview_text || "(No text blocks returned.)"}
            </p>
          </div>

          {result.full_text && result.truncated && (
            <details className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3">
              <summary className="cursor-pointer text-xs font-bold text-[#0F0F12]">
                View Full Extracted Text ({result.full_text.length} chars) ▾
              </summary>
              <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-[#0F0F12]">
                {result.full_text}
              </pre>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

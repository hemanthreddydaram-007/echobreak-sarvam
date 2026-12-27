"use client";

import { useState } from "react";
import type { ModelOption, TestCase } from "@/lib/api";
import type { TabId } from "@/components/SidebarNav";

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

const PACE_PRESETS = [0.85, 1.0, 1.25];

interface RunnerControlsProps {
  activeTab: TabId;
  cases: TestCase[];
  models: ModelOption[];
  availableSpeakers: string[];
  selectedCaseId: string;
  onSelectCase: (id: string) => void;
  language: string;
  onLanguageChange: (val: string) => void;
  model: string;
  onModelChange: (val: string) => void;
  baselineModel: string;
  onBaselineModelChange: (val: string) => void;
  speaker: string;
  onSpeakerChange: (val: string) => void;
  roundsCount: number;
  onRoundsCountChange: (val: number) => void;
  pace: number;
  onPaceChange: (val: number) => void;
  enablePreprocessing: boolean;
  onEnablePreprocessingChange: (val: boolean) => void;
  useCache: boolean;
  onUseCacheChange: (val: boolean) => void;
  translateMode: string;
  onTranslateModeChange: (val: string) => void;
  translateScript: string;
  onTranslateScriptChange: (val: string) => void;
  translating: boolean;
  onTranslatePrompt: () => void;
  text: string;
  onTextChange: (val: string) => void;
  loading: boolean;
  comparing: boolean;
  verifyingBug: boolean;
  highlightCta: boolean;
  onRunLoop: () => void;
  onVerifyBug: () => void;
  onCompare: () => void;
  onBackToRunner: () => void;
}

const inputCls =
  "w-full rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-1.5 text-xs font-semibold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]";

function shortModelLabel(m: ModelOption): string {
  if (m.id === "bulbul:v4-flash") return "Bulbul v4 Flash";
  if (m.id === "bulbul:v3") return "Bulbul v3";
  if (m.tier === "beta_preview") return "Preview TTS";
  return m.label.replace(/\s*\([^)]*\)\s*/g, "").trim() || m.id;
}

function TactileSwitch({
  label,
  title,
  ariaLabel,
  checked,
  onChange,
  onColor,
}: {
  label: string;
  title?: string;
  ariaLabel?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  onColor: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-1.5 rounded-full border-2 border-[#0F0F12] px-2.5 py-1 text-left text-[10px] font-bold shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none ${
        checked ? onColor : "bg-[#FFFFFF] text-[#52525B]"
      }`}
    >
      <span className="truncate">{label}</span>
      <span className="shrink-0 rounded-full border border-[#0F0F12] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[9px] font-extrabold leading-none text-[#0F0F12]">
        {checked ? "ON" : "OFF"}
      </span>
    </button>
  );
}

export function RunnerControls({
  activeTab,
  cases,
  models,
  availableSpeakers,
  selectedCaseId,
  onSelectCase,
  language,
  onLanguageChange,
  model,
  onModelChange,
  baselineModel,
  onBaselineModelChange,
  speaker,
  onSpeakerChange,
  roundsCount,
  onRoundsCountChange,
  pace,
  onPaceChange,
  enablePreprocessing,
  onEnablePreprocessingChange,
  useCache,
  onUseCacheChange,
  translateMode,
  onTranslateModeChange,
  translateScript,
  onTranslateScriptChange,
  translating,
  onTranslatePrompt,
  text,
  onTextChange,
  loading,
  comparing,
  verifyingBug,
  highlightCta,
  onRunLoop,
  onVerifyBug,
  onCompare,
  onBackToRunner,
}: RunnerControlsProps) {
  const [mayuraOpen, setMayuraOpen] = useState(false);
  const isStacked = activeTab === "runner";

  return (
    <section
      aria-label="Test configuration controls"
      className={`rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-3.5 shadow-[4px_4px_0px_#0F0F12] ${
        isStacked ? "xl:sticky xl:top-[72px] xl:w-[310px] xl:shrink-0 xl:self-start" : ""
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b-2 border-[#0F0F12] pb-2">
        <span className="font-mono text-[10px] font-extrabold uppercase tracking-widest text-[#0F0F12]">
          Control Deck
        </span>
        <span className="rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2 py-0.5 font-mono text-[10px] font-bold">
          {language} &middot; {pace.toFixed(2)}x
        </span>
      </div>

      <div
        className={
          isStacked
            ? "space-y-2.5"
            : "grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        }
      >
        <label className="flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wide text-[#52525B]">
          Preset Case
          <select
            value={selectedCaseId}
            onChange={(e) => onSelectCase(e.target.value)}
            className={inputCls}
          >
            {!selectedCaseId && <option value="">Custom prompt</option>}
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} ({c.language})
              </option>
            ))}
          </select>
        </label>

        <div className={isStacked ? "grid grid-cols-2 gap-2" : "contents"}>
          <label className="flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wide text-[#52525B]">
            Language
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className={`${inputCls} font-mono`}
            >
              {SUPPORTED_LANGS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wide text-[#52525B]">
            {activeTab === "compare" ? "Candidate" : "Model"}
            <select
              value={model}
              onChange={(e) => onModelChange(e.target.value)}
              className={inputCls}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {shortModelLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {activeTab === "compare" ? (
          <label className="flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wide text-[#52525B]">
            Baseline Model
            <select
              value={baselineModel}
              onChange={(e) => onBaselineModelChange(e.target.value)}
              className={inputCls}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {shortModelLabel(m)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wide text-[#52525B]">
            Speaker
            <select
              value={speaker}
              onChange={(e) => onSpeakerChange(e.target.value)}
              className={`${inputCls} font-mono`}
            >
              {availableSpeakers.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Rounds segmented 5-button strip / Mode badge */}
      <div className="mt-2.5">
        {activeTab === "verifier" ? (
          <div className="flex items-center justify-between rounded-lg border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-1.5 text-[11px] font-bold">
            <span className="uppercase tracking-wide text-[#52525B]">Passes</span>
            <span className="font-mono text-[#0F0F12]">3&times; single-pass</span>
          </div>
        ) : activeTab === "dictate" ? (
          <div className="flex items-center justify-between rounded-lg border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-1.5 text-[11px] font-bold">
            <span className="uppercase tracking-wide text-[#52525B]">Mode</span>
            <span className="font-mono text-[#0F0F12]">1&times; A/B (codemix)</span>
          </div>
        ) : (
          <div>
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#52525B]">
              Rounds
            </div>
            <div
              role="radiogroup"
              aria-label="Telephone loop rounds"
              className="grid grid-cols-5 gap-1.5"
            >
              {[1, 2, 3, 4, 5].map((n) => {
                const active = roundsCount === n;
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onRoundsCountChange(n)}
                    className={`rounded-lg border-2 border-[#0F0F12] py-1 font-mono text-xs font-extrabold transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none ${
                      active
                        ? "bg-[#CCFF00] text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]"
                        : "bg-[#F0ECE1] text-[#0F0F12] hover:bg-[#FFFFFF]"
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Compact Pace slider + speed pills + side-by-side tactile toggle switches */}
      <div
        className={`mt-2.5 rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-2.5 ${
          isStacked ? "space-y-2" : "flex flex-wrap items-center gap-4"
        }`}
      >
        <div className={isStacked ? "space-y-1.5" : "min-w-[220px] flex-1 space-y-1.5"}>
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
            <span className="uppercase tracking-wide text-[#52525B]">
              Pace{" "}
              <span className="ml-1 rounded border border-[#0F0F12] bg-[#FFFFFF] px-1 py-0.5 font-mono text-[10px] font-extrabold text-[#0F0F12]">
                {pace.toFixed(2)}x
              </span>
            </span>
            <div className="flex gap-1">
              {PACE_PRESETS.map((p) => {
                const active = Math.abs(pace - p) < 0.01;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onPaceChange(p)}
                    className={`rounded-full border border-[#0F0F12] px-1.5 py-0.5 font-mono text-[9px] font-extrabold transition ${
                      active
                        ? "bg-[#0F0F12] text-[#CCFF00]"
                        : "bg-[#FFFFFF] text-[#0F0F12] hover:bg-[#CCFF00]/40"
                    }`}
                  >
                    {p === 1.0 ? "1.0x" : `${p}x`}
                  </button>
                );
              })}
            </div>
          </div>
          <input
            type="range"
            aria-label="Speech pace"
            min={0.5}
            max={2.0}
            step={0.05}
            value={pace}
            onChange={(e) => onPaceChange(Number(e.target.value))}
            className="eb-slider"
          />
        </div>

        <div className={isStacked ? "grid grid-cols-2 gap-1.5" : "flex flex-wrap gap-2"}>
          <div className={isStacked ? "" : "min-w-[165px]"}>
            <TactileSwitch
              label="Preproc"
              checked={enablePreprocessing}
              onChange={onEnablePreprocessingChange}
              onColor="bg-[#CCFF00] text-[#0F0F12]"
            />
          </div>
          <div className={isStacked ? "" : "min-w-[165px]"}>
            <TactileSwitch
              label="Cache"
              title="Use disk cache (0 credits on cache hit)"
              ariaLabel="Use disk cache (0 credits on cache hit)"
              checked={useCache}
              onChange={onUseCacheChange}
              onColor="bg-[#00D084] text-[#0F0F12]"
            />
          </div>
        </div>
      </div>

      {/* Prompt textarea (compact 3 rows, vertically resizable, 500-char limit) */}
      <div className="mt-2.5">
        <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold">
          <span className="uppercase tracking-wide text-[#52525B]">Prompt Text</span>
          <span
            className={`font-mono text-[10px] ${
              text.length > 500 ? "font-extrabold text-[#D4143D]" : "text-[#52525B]"
            }`}
          >
            {text.length}/500
          </span>
        </div>
        <textarea
          rows={isStacked ? 3 : 2}
          maxLength={500}
          aria-label="Prompt text to stress-test"
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          placeholder="Enter text to stress-test (or open Mayura Prompt Translator below)..."
          className="w-full resize-y rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium leading-relaxed text-[#0F0F12] placeholder-[#71717A] shadow-[2px_2px_0px_#0F0F12] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
        />
        {text.length > 500 && (
          <p role="alert" className="mt-1 text-[10px] font-bold text-[#D4143D]">
            Prompt exceeds 500 characters. Shorten it to run.
          </p>
        )}
      </div>

      {/* Slim collapsible Mayura Prompt Translator trigger */}
      <div className="mt-2">
        <button
          type="button"
          aria-expanded={mayuraOpen}
          onClick={() => setMayuraOpen((o) => !o)}
          className="flex w-full items-center justify-between rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-3 py-1 text-[10px] font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#FFFFFF]"
        >
          <span>Mayura Prompt Translator</span>
          <span className="font-mono text-xs leading-none">{mayuraOpen ? "▴" : "▾"}</span>
        </button>

        {mayuraOpen && (
          <div className="mt-2 space-y-2 rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-2.5">
            <div className="flex flex-wrap gap-1.5">
              <select
                aria-label="Mayura translation mode"
                value={translateMode}
                onChange={(e) => onTranslateModeChange(e.target.value)}
                className="flex-1 rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#0F0F12]"
              >
                <option value="code-mixed">code-mixed</option>
                <option value="modern-colloquial">modern-colloquial</option>
                <option value="formal">formal</option>
              </select>
              {language !== "en-IN" && (
                <select
                  aria-label="Mayura output script"
                  value={translateScript}
                  onChange={(e) => onTranslateScriptChange(e.target.value)}
                  className="flex-1 rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#0F0F12]"
                >
                  <option value="fully-native">Native script</option>
                  <option value="roman">Romanised</option>
                </select>
              )}
            </div>
            <button
              type="button"
              onClick={onTranslatePrompt}
              disabled={translating || loading || verifyingBug || comparing || !text.trim()}
              className="w-full rounded-lg border-2 border-[#0F0F12] bg-[#7C3AED] px-3 py-1.5 text-[11px] font-bold text-white shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
            >
              {translating ? "Translating..." : `Translate to ${language} →`}
            </button>
          </div>
        )}
      </div>

      {/* Primary actions tightly docked at bottom */}
      <div className={`mt-2.5 flex gap-1.5 ${isStacked ? "flex-col" : "flex-wrap"}`}>
        {activeTab === "verifier" || activeTab === "dictate" ? (
          <button
            type="button"
            onClick={onBackToRunner}
            className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-4 py-2 text-xs font-extrabold text-[#0F0F12] shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            &larr; Back to Run a Test
          </button>
        ) : activeTab === "compare" ? (
          <button
            type="button"
            onClick={onCompare}
            disabled={comparing || !text.trim() || text.length > 500}
            className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-5 py-2 text-sm font-extrabold tracking-[-0.01em] text-[#0F0F12] shadow-[4px_4px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
          >
            {comparing ? "Comparing..." : "Compare Models →"}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onRunLoop}
              disabled={loading || verifyingBug || translating || !text.trim() || text.length > 500}
              className={`w-full rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-4 py-2 text-sm font-extrabold tracking-[-0.02em] text-[#0F0F12] shadow-[4px_4px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50 ${
                highlightCta ? "eb-cta-highlight" : ""
              }`}
            >
              {loading ? "Running Drift Loop..." : "Run Drift Loop →"}
            </button>
            <button
              type="button"
              onClick={onVerifyBug}
              disabled={verifyingBug || loading || translating || !text.trim() || text.length > 500}
              className="w-full rounded-xl border-2 border-[#0F0F12] bg-[#7C3AED] px-4 py-1.5 text-xs font-extrabold text-white shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
            >
              {verifyingBug ? "Verifying 3×..." : "Verify Flakiness (3×)"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

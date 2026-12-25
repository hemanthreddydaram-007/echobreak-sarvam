"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DriftChart } from "@/components/DriftChart";
import {
  fetchCases,
  runAnalyze,
  runTelephone,
  runTranslate,
  type ModelOption,
  type RoundResult,
  type TestCase,
} from "@/lib/api";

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

export default function HomePage() {
  const [cases, setCases] = useState<TestCase[]>([]);
  const [models, setModels] = useState<ModelOption[]>([
    { id: "bulbul:v4-flash", label: "Bulbul v4 Flash" },
    { id: "bulbul:v3", label: "Bulbul v3 (Baseline)" },
  ]);
  const [speakersByModel, setSpeakersByModel] = useState<Record<string, string[]>>({});

  const [selectedCaseId, setSelectedCaseId] = useState<string>("");
  const [language, setLanguage] = useState<string>("te-IN");
  const [model, setModel] = useState<string>("bulbul:v4-flash");
  const [speaker, setSpeaker] = useState<string>("simran_en_customer");
  const [pace, setPace] = useState<number>(1.0);
  const [enablePreprocessing, setEnablePreprocessing] = useState<boolean>(true);
  const [roundsCount, setRoundsCount] = useState<number>(3);
  const [useCache, setUseCache] = useState<boolean>(true);
  const [text, setText] = useState<string>(
    "Mee train ticket PNR 651209 confirm ayindi, platform number 4 daggara 7:15 AM ki reach avvandi."
  );

  // Mayura Translate controls & semantic back-translation state
  const [translateMode, setTranslateMode] = useState<string>("code-mixed");
  const [translateScript, setTranslateScript] = useState<string>("fully-native");
  const [translating, setTranslating] = useState<boolean>(false);
  const [backTranslating, setBackTranslating] = useState<boolean>(false);
  const [backTranslation, setBackTranslation] = useState<{
    text: string;
    latencyMs: number;
    cached: boolean;
  } | null>(null);
  const [backTranslateError, setBackTranslateError] = useState<string | null>(null);

  const [wakingBackend, setWakingBackend] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [cachedHit, setCachedHit] = useState<boolean | null>(null);
  const [rounds, setRounds] = useState<RoundResult[]>([]);
  const [diagnosis, setDiagnosis] = useState<string>("");

  const audioRefs = useRef<Record<number, HTMLAudioElement | null>>({});

  useEffect(() => {
    fetchCases()
      .then((data) => {
        setCases(data.cases || []);
        if (data.models?.length) setModels(data.models);
        setSpeakersByModel(data.speakers || {});
        const hero =
          data.cases?.find((c) => c.id === "te_codemix_roman") || data.cases?.[0];
        if (hero) {
          setSelectedCaseId(hero.id);
          setLanguage(hero.language);
          setPace(hero.pace);
          setEnablePreprocessing(hero.enable_preprocessing);
          setText(hero.text);
        }
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setWakingBackend(false));
  }, []);

  const availableSpeakers = useMemo(() => {
    return speakersByModel[model] || ["simran_en_customer"];
  }, [speakersByModel, model]);

  const handleSelectCase = (id: string) => {
    setSelectedCaseId(id);
    const found = cases.find((c) => c.id === id);
    if (!found) return;
    setLanguage(found.language);
    setPace(found.pace);
    setEnablePreprocessing(found.enable_preprocessing);
    setText(found.text);
    const modelSpeakers = speakersByModel[model] || [];
    if (found.speaker && modelSpeakers.includes(found.speaker)) {
      setSpeaker(found.speaker);
    }
  };

  const seekAndPlay = (roundNum: number, seconds: number | null) => {
    const el = audioRefs.current[roundNum];
    if (!el) return;
    if (typeof seconds === "number" && Number.isFinite(seconds)) {
      el.currentTime = Math.max(0, seconds);
    }
    void el.play();
  };

  const handleTranslatePrompt = async () => {
    if (!text.trim()) return;
    setError(null);
    setTranslating(true);
    try {
      const res = await runTranslate({
        text,
        source_language_code: "auto",
        target_language_code: language,
        mode: translateMode,
        output_script: language === "en-IN" ? null : translateScript,
        use_cache: useCache,
      });
      if (res.translated_text) {
        setText(res.translated_text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mayura translation failed");
    } finally {
      setTranslating(false);
    }
  };

  const handleRunLoop = async () => {
    setError(null);
    setDiagnosis("");
    setBackTranslation(null);
    setBackTranslateError(null);
    setLoading(true);
    try {
      const res = await runTelephone({
        text,
        language,
        model,
        speaker,
        pace,
        enable_preprocessing: enablePreprocessing,
        rounds: roundsCount,
        use_cache: useCache,
      });
      setRounds(res.rounds);
      setCachedHit(res.cached);

      const heardList = res.rounds.map((r) => r.heard);
      const finalHeard = heardList[heardList.length - 1] || "";
      const shouldBackTranslate =
        language !== "en-IN" && Boolean(finalHeard.trim());

      setAnalyzing(true);
      if (shouldBackTranslate) setBackTranslating(true);

      const [analysisRes, backTransRes] = await Promise.allSettled([
        runAnalyze(res.original, heardList, useCache),
        shouldBackTranslate
          ? runTranslate({
              text: finalHeard,
              source_language_code: language,
              target_language_code: "en-IN",
              mode: "formal",
              output_script: null,
              use_cache: useCache,
            })
          : Promise.resolve(null),
      ]);

      if (analysisRes.status === "fulfilled") {
        setDiagnosis(analysisRes.value.text);
      } else {
        setError(
          analysisRes.reason instanceof Error
            ? analysisRes.reason.message
            : "Sarvam 105B diagnosis failed"
        );
      }

      if (backTransRes.status === "fulfilled" && backTransRes.value) {
        setBackTranslation({
          text: backTransRes.value.translated_text,
          latencyMs: backTransRes.value.latency_ms,
          cached: backTransRes.value.cached,
        });
      } else if (backTransRes.status === "rejected") {
        setBackTranslateError(
          backTransRes.reason instanceof Error
            ? backTransRes.reason.message
            : "Mayura back-translation failed"
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
      setAnalyzing(false);
      setBackTranslating(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              EchoBreak
            </h1>
            <p className="text-sm text-slate-400">
              Bulbul TTS &rarr; Saaras v4 STT telephone loop, Mayura Translate &amp; Sarvam 105B drift lab
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full bg-orange-500/15 px-3 py-1 font-medium text-orange-300 ring-1 ring-orange-500/30">
              4 Sarvam Products &middot; 11 Locales
            </span>
            {cachedHit !== null && (
              <span
                className={`rounded-full px-3 py-1 font-medium ${
                  cachedHit
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                {cachedHit ? "Cache Hit (0 credits)" : "Live API"}
              </span>
            )}
          </div>
        </header>

        {wakingBackend && !error && (
          <div className="mb-6 rounded-lg border border-sky-500/30 bg-sky-950/40 px-4 py-3 text-sm text-sky-200">
            Connecting to Render backend (free tier may take ~20-30s on first cold load)...
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <section className="mb-8 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Preset Case
              <select
                value={selectedCaseId}
                onChange={(e) => handleSelectCase(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} ({c.language})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Language
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {SUPPORTED_LANGS.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Model
              <select
                value={model}
                onChange={(e) => {
                  const nextModel = e.target.value;
                  setModel(nextModel);
                  const nextSpeakers = speakersByModel[nextModel] || [];
                  if (nextSpeakers.length && !nextSpeakers.includes(speaker)) {
                    setSpeaker(nextSpeakers[0]);
                  }
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Speaker
              <select
                value={speaker}
                onChange={(e) => setSpeaker(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {availableSpeakers.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Rounds
              <select
                value={roundsCount}
                onChange={(e) => setRoundsCount(Number(e.target.value))}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} rounds
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-6 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <span>Pace: {pace.toFixed(2)}x</span>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={pace}
                onChange={(e) => setPace(Number(e.target.value))}
                className="accent-orange-500"
              />
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={enablePreprocessing}
                onChange={(e) => setEnablePreprocessing(e.target.checked)}
                className="accent-orange-500"
              />
              <span>Preprocessing</span>
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useCache}
                onChange={(e) => setUseCache(e.target.checked)}
                className="accent-orange-500"
              />
              <span>Use disk cache</span>
            </label>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-slate-400">Mayura:</span>
              <select
                value={translateMode}
                onChange={(e) => setTranslateMode(e.target.value)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              >
                <option value="code-mixed">code-mixed</option>
                <option value="modern-colloquial">modern-colloquial</option>
                <option value="formal">formal</option>
              </select>
              {language !== "en-IN" && (
                <select
                  value={translateScript}
                  onChange={(e) => setTranslateScript(e.target.value)}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                >
                  <option value="fully-native">Native script</option>
                  <option value="roman">Romanised</option>
                </select>
              )}
              <button
                type="button"
                onClick={handleTranslatePrompt}
                disabled={translating || !text.trim()}
                className="rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {translating ? "Translating..." : `Translate to ${language}`}
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Enter text to stress-test (or translate from English using Mayura)..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white focus:border-orange-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleRunLoop}
              disabled={loading || !text.trim()}
              className="rounded-lg bg-orange-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Running..." : "Run Drift Loop"}
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="space-y-4 lg:col-span-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Round-by-Round Drift
            </h2>
            {!rounds.length ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
                No rounds yet. Click <strong>Run Drift Loop</strong> to test.
              </div>
            ) : (
              rounds.map((r) => (
                <article
                  key={r.round}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      Round {r.round}
                    </span>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-orange-300">
                        WER {r.wer.toFixed(3)}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-sky-300">
                        CER {r.cer.toFixed(3)}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                        TTS {r.latency_ms} ms
                      </span>
                    </div>
                  </div>

                  <p className="mb-3 text-sm text-slate-200">{r.heard}</p>

                  <audio
                    ref={(el) => {
                      audioRefs.current[r.round] = el;
                    }}
                    controls
                    src={`data:audio/wav;base64,${r.audio}`}
                    className="mb-3 h-9 w-full"
                  />

                  {r.errors.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {r.errors.map((err, idx) => (
                        <button
                          key={`${r.round}-${idx}`}
                          type="button"
                          onClick={() => seekAndPlay(r.round, err.at_seconds)}
                          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-200 transition hover:bg-amber-500/20"
                          title="Click to jump audio to this timestamp"
                        >
                          {err.type}: {err.expected || "\u2205"} &rarr; {err.heard || "\u2205"}
                          {err.at_seconds !== null ? ` @ ${err.at_seconds}s` : ""}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </section>

          <aside className="space-y-6">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
                WER / CER Drift
              </h2>
              <DriftChart rounds={rounds} />
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
                Sarvam 105B Diagnosis
              </h2>
              {analyzing ? (
                <p className="text-xs text-slate-400">Analyzing drift...</p>
              ) : diagnosis ? (
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                  {diagnosis}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Diagnosis appears automatically after a drift loop completes.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                  Mayura Meaning Check (EN)
                </h2>
                {backTranslation && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300">
                    {backTranslation.cached ? "cached" : `${backTranslation.latencyMs} ms`}
                  </span>
                )}
              </div>
              {backTranslating ? (
                <p className="text-xs text-slate-400">
                  Back-translating final round to English via mayura:v1...
                </p>
              ) : backTranslateError ? (
                <p className="text-xs text-amber-300">{backTranslateError}</p>
              ) : backTranslation ? (
                <p className="text-sm leading-relaxed text-slate-200">
                  {backTranslation.text}
                </p>
              ) : (
                <p className="text-xs text-slate-400">
                  {language === "en-IN"
                    ? "Select any Indian language to back-translate the final round to English."
                    : "Final round English back-translation appears automatically after a drift loop."}
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

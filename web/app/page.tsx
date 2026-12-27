"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BugVerifier } from "@/components/BugVerifier";
import { DictateCompare } from "@/components/DictateCompare";
import { DocToVoice } from "@/components/DocToVoice";
import { DriftChart } from "@/components/DriftChart";
import { HistoryAndEval } from "@/components/HistoryAndEval";
import { StatusPanel } from "@/components/StatusPanel";
import { SuiteTable } from "@/components/SuiteTable";
import {
  deleteHistoryItem,
  downloadExport,
  fetchCases,
  fetchEvaluations,
  fetchHistory,
  fetchSystemStatus,
  pruneCache,
  runAnalyze,
  runBugCheck,
  runCompare,
  runPrism,
  runTelephone,
  runTranslate,
  submitEvaluation,
  type BugCheckResponse,
  type CompareResponse,
  type CoverageItem,
  type HistoryItem,
  type HumanEvaluation,
  type ModelOption,
  type PrismResponse,
  type RoundResult,
  type SystemStatusResponse,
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

type TabId =
  | "dashboard"
  | "runner"
  | "verifier"
  | "compare"
  | "dictate"
  | "docai"
  | "suite"
  | "drift"
  | "history"
  | "status";

const TABS: { id: TabId; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "runner", label: "Run a Test" },
  { id: "verifier", label: "Flakiness Verifier" },
  { id: "compare", label: "Model Comparison" },
  { id: "dictate", label: "Dictate A/B" },
  { id: "docai", label: "Doc to Voice" },
  { id: "suite", label: "Multilingual Suite" },
  { id: "drift", label: "Drift & Audio Analysis" },
  { id: "history", label: "History, Eval & Reports" },
  { id: "status", label: "System / API Status" },
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("runner");

  const [cases, setCases] = useState<TestCase[]>([]);
  const [coverage, setCoverage] = useState<CoverageItem[]>([]);
  const [models, setModels] = useState<ModelOption[]>([
    { id: "bulbul:v4-flash", label: "Bulbul v4 Flash", tier: "production" },
    { id: "bulbul:v3", label: "Bulbul v3 (Baseline)", tier: "production" },
  ]);
  const [speakersByModel, setSpeakersByModel] = useState<Record<string, string[]>>({});
  const [statusData, setStatusData] = useState<SystemStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [evaluations, setEvaluations] = useState<HumanEvaluation[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<string>("");

  // Access mode: in-memory token only (never localStorage, URL params, or logs)
  const [accessMode, setAccessMode] = useState<"demo" | "reviewer">("demo");
  const [adminToken, setAdminToken] = useState<string>("");
  const [tokenInput, setTokenInput] = useState<string>("");
  const [authStatusMsg, setAuthStatusMsg] = useState<string | null>(null);
  const [authIsError, setAuthIsError] = useState<boolean>(false);
  const [unlocking, setUnlocking] = useState<boolean>(false);

  const [selectedCaseId, setSelectedCaseId] = useState<string>("");
  const [language, setLanguage] = useState<string>("te-IN");
  const [model, setModel] = useState<string>("bulbul:v4-flash");
  const [baselineModel, setBaselineModel] = useState<string>("bulbul:v3");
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
  const [comparing, setComparing] = useState<boolean>(false);
  const [verifyingBug, setVerifyingBug] = useState<boolean>(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [prismLoading, setPrismLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [prismError, setPrismError] = useState<string | null>(null);
  const [cachedHit, setCachedHit] = useState<boolean | null>(null);
  const [prism, setPrism] = useState<PrismResponse | null>(null);

  const [lastTestId, setLastTestId] = useState<string>("");
  const [rounds, setRounds] = useState<RoundResult[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [diagnosis, setDiagnosis] = useState<string>("");
  const [compareResult, setCompareResult] = useState<CompareResponse | null>(null);
  const [bugResult, setBugResult] = useState<BugCheckResponse | null>(null);

  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  const refreshCasesCoverage = async () => {
    try {
      const data = await fetchCases(1);
      if (data.cases?.length) setCases(data.cases);
      setCoverage(data.coverage || []);
    } catch {
      // Non-fatal: keep existing preset/coverage view if refresh fails.
    }
  };

  const refreshHistoryAndEvals = async (
    modeOverride?: "demo" | "reviewer",
    tokenOverride?: string
  ) => {
    const mode = modeOverride ?? accessMode;
    const tok = tokenOverride ?? adminToken;
    const [histRes, evalRes] = await Promise.allSettled([
      fetchHistory(50, mode, tok),
      fetchEvaluations(undefined, mode, tok),
    ]);
    if (histRes.status === "fulfilled") {
      setHistory(histRes.value);
      if (!selectedTestId && histRes.value.length > 0) {
        setSelectedTestId(histRes.value[0].test_id);
      }
    } else if (mode === "reviewer") {
      setError(
        histRes.reason instanceof Error
          ? histRes.reason.message
          : "Authentication failed."
      );
      setHistory([]);
    }
    if (evalRes.status === "fulfilled") {
      setEvaluations(evalRes.value);
    } else {
      setEvaluations([]);
      setError(
        evalRes.reason instanceof Error
          ? evalRes.reason.message
          : "Failed to load evaluations."
      );
    }
  };

  const clearSessionRunState = () => {
    setRounds([]);
    setWarnings([]);
    setDiagnosis("");
    setPrism(null);
    setPrismError(null);
    setBackTranslation(null);
    setBackTranslateError(null);
    setCompareResult(null);
    setBugResult(null);
    setLastTestId("");
    setCachedHit(null);
  };

  const handleUnlockReviewer = async () => {
    const candidate = tokenInput.trim();
    if (!candidate) {
      setAuthIsError(true);
      setAuthStatusMsg("Enter ADMIN_API_TOKEN to unlock reviewer mode.");
      return;
    }
    setUnlocking(true);
    setAuthStatusMsg(null);
    setAuthIsError(false);
    setError(null);
    try {
      const items = await fetchHistory(50, "reviewer", candidate);
      const evals = await fetchEvaluations(undefined, "reviewer", candidate);
      clearSessionRunState();
      setAdminToken(candidate);
      setTokenInput("");
      setAccessMode("reviewer");
      setHistory(items);
      setEvaluations(evals);
      setSelectedTestId(items[0]?.test_id || "");
      setAuthIsError(false);
      setAuthStatusMsg(
        "Reviewer access unlocked (in-memory only; refreshing clears token). Shared token proves access, not individual identity."
      );
      void refreshCasesCoverage();
    } catch (err) {
      setAdminToken("");
      setAccessMode("demo");
      setAuthIsError(true);
      setAuthStatusMsg(
        err instanceof Error ? err.message : "Authentication rejected (401/403)."
      );
    } finally {
      setUnlocking(false);
    }
  };

  const handleClearToken = () => {
    clearSessionRunState();
    setAdminToken("");
    setTokenInput("");
    setAccessMode("demo");
    setHistory([]);
    setEvaluations([]);
    setSelectedTestId("");
    setAuthIsError(false);
    setAuthStatusMsg("Token cleared. Switched back to PUBLIC DEMO — UNVERIFIED DATA.");
    void refreshHistoryAndEvals("demo", "");
    void refreshCasesCoverage();
  };

  const refreshStatus = async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const s = await fetchSystemStatus();
      setStatusData(s);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Failed to load status");
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    fetchCases()
      .then((data) => {
        setCases(data.cases || []);
        setCoverage(data.coverage || []);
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
          const defaultSpeakers = (data.speakers || {})["bulbul:v4-flash"] || [];
          if (hero.speaker && defaultSpeakers.includes(hero.speaker)) {
            setSpeaker(hero.speaker);
          }
        }
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setWakingBackend(false));

    fetchSystemStatus()
      .then((s) => setStatusData(s))
      .catch((err: unknown) =>
        setStatusError(err instanceof Error ? err.message : "Failed to load status")
      );
    Promise.allSettled([
      fetchHistory(50, "demo", ""),
      fetchEvaluations(undefined, "demo", ""),
    ]).then(([histRes, evalRes]) => {
      if (histRes.status === "fulfilled") {
        setHistory(histRes.value);
        if (histRes.value.length > 0) {
          setSelectedTestId((prev) => prev || histRes.value[0].test_id);
        }
      }
      if (evalRes.status === "fulfilled") {
        setEvaluations(evalRes.value);
      } else {
        setEvaluations([]);
        setError(
          evalRes.reason instanceof Error
            ? evalRes.reason.message
            : "Failed to load evaluations."
        );
      }
    });
  }, []);

  const availableSpeakers = useMemo(() => {
    return speakersByModel[model] || ["simran_en_customer"];
  }, [speakersByModel, model]);

  const testedLocalesCount = useMemo(
    () => coverage.filter((c) => c.status === "TESTED").length,
    [coverage]
  );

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

  const seekAndPlay = (audioKey: string, seconds: number | null) => {
    const el = audioRefs.current[audioKey];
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
    setWarnings([]);
    setDiagnosis("");
    setPrism(null);
    setPrismError(null);
    setBackTranslation(null);
    setBackTranslateError(null);
    setLoading(true);
    try {
      const res = await runTelephone(
        {
          text,
          language,
          model,
          speaker,
          pace,
          enable_preprocessing: enablePreprocessing,
          rounds: roundsCount,
          use_cache: useCache,
          case_id: selectedCaseId || undefined,
        },
        accessMode === "reviewer" ? adminToken : undefined
      );
      setRounds(res.rounds);
      setCachedHit(res.cached);
      setLastTestId(res.test_id || "");
      setSelectedTestId(res.test_id || "");
      setWarnings(res.warnings || []);

      const heardList = res.rounds.map((r) => r.heard);
      const finalHeard = heardList[heardList.length - 1] || "";
      const shouldBackTranslate =
        language !== "en-IN" && Boolean(finalHeard.trim());

      setAnalyzing(true);
      setPrismLoading(true);
      if (shouldBackTranslate) setBackTranslating(true);

      const [analysisRes, prismRes, backTransRes] = await Promise.allSettled([
        runAnalyze(res.original, heardList, useCache, language),
        runPrism(res.original, heardList, language, useCache),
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

      if (prismRes.status === "fulfilled") {
        setPrism(prismRes.value);
      } else {
        setPrismError(
          prismRes.reason instanceof Error
            ? prismRes.reason.message
            : "Sarvam Prism severity gate failed"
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
      await refreshHistoryAndEvals();
      void refreshCasesCoverage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
      setAnalyzing(false);
      setPrismLoading(false);
      setBackTranslating(false);
    }
  };

  const handleVerifyBug = async () => {
    setError(null);
    setVerifyingBug(true);
    try {
      const res = await runBugCheck(
        {
          text,
          language,
          model,
          speaker,
          pace,
          enable_preprocessing: enablePreprocessing,
          runs: 3,
          use_cache: useCache,
          case_id: selectedCaseId || undefined,
        },
        accessMode === "reviewer" ? adminToken : undefined
      );
      setBugResult(res);
      setLastTestId(res.test_id);
      setSelectedTestId(res.test_id);
      await refreshHistoryAndEvals();
      void refreshCasesCoverage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bug verification failed");
    } finally {
      setVerifyingBug(false);
    }
  };

  const handleCompare = async () => {
    setError(null);
    setComparing(true);
    try {
      const res = await runCompare(
        {
          text,
          language,
          baseline_model: baselineModel,
          candidate_model: model,
          pace,
          enable_preprocessing: enablePreprocessing,
          rounds: roundsCount,
          use_cache: useCache,
        },
        accessMode === "reviewer" ? adminToken : undefined
      );
      setCompareResult(res);
      setLastTestId(res.test_id);
      setSelectedTestId(res.test_id);
      await refreshHistoryAndEvals();
      void refreshCasesCoverage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Model comparison failed");
    } finally {
      setComparing(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    if (accessMode !== "reviewer" || !adminToken) {
      setError("Deletion requires Protected Reviewer Mode with a valid token.");
      return;
    }
    try {
      await deleteHistoryItem(id, adminToken);
      if (selectedTestId === id) setSelectedTestId("");
      await refreshHistoryAndEvals();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleExport = async (id: string, format: "json" | "csv" | "markdown") => {
    setError(null);
    try {
      await downloadExport(
        id,
        format,
        accessMode,
        accessMode === "reviewer" ? adminToken : undefined
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const handlePruneCache = async () => {
    if (accessMode !== "reviewer" || !adminToken) return;
    setError(null);
    try {
      await pruneCache(adminToken);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cache prune failed.");
    }
  };

  const handleSubmitEval = async (payload: {
    test_id: string;
    round_or_run: number | null;
    error_ref: string | null;
    verdict: HumanEvaluation["verdict"];
    pronunciation_rating: number | null;
    intelligibility_rating: number | null;
    reviewer: string;
    comment: string;
  }) => {
    await submitEvaluation(
      payload,
      accessMode,
      accessMode === "reviewer" ? adminToken : undefined
    );
    await refreshHistoryAndEvals();
  };

  const allErrors = useMemo(
    () =>
      rounds.flatMap((r) =>
        r.errors.map((e, idx) => ({ ...e, round: r.round, key: `${r.round}-${idx}` }))
      ),
    [rounds]
  );

  const severityBadge = (err: { severity?: string; is_harmless_candidate?: boolean }) => {
    if (err.is_harmless_candidate) {
      return "border-sky-500/40 bg-sky-500/10 text-sky-200";
    }
    if (err.severity === "critical") {
      return "border-red-500/50 bg-red-500/15 text-red-200";
    }
    if (err.severity === "high") {
      return "border-orange-500/50 bg-orange-500/15 text-orange-200";
    }
    return "border-amber-500/40 bg-amber-500/10 text-amber-200";
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">EchoBreak</h1>
            <p className="text-sm text-slate-400">
              Sarvam AI Beta Testing, Prism, Dictate, Document AI &amp; Acoustic Drift QA Lab
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-orange-500/15 px-3 py-1 font-medium text-orange-300 ring-1 ring-orange-500/30">
              {statusData?.products?.length || 7} Sarvam Products &middot; 11 Locales
            </span>
            <span
              className={`rounded-full px-3 py-1 font-medium ${
                statusData?.preview_tts_configured
                  ? "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30"
                  : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
              }`}
            >
              {statusData?.preview_tts_configured
                ? "Preview TTS: Configured"
                : "Preview TTS: BLOCKED"}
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

        {/* Access Mode Banner & In-Memory Reviewer Token Control */}
        <div
          className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            accessMode === "demo"
              ? "border-amber-500/40 bg-amber-950/30 text-amber-200"
              : "border-sky-500/40 bg-sky-950/30 text-sky-200"
          }`}
        >
          <div>
            <strong>
              {accessMode === "demo"
                ? "PUBLIC DEMO — UNVERIFIED DATA"
                : "PROTECTED REVIEWER MODE (Shared Token · Identity Not Individually Verified)"}
            </strong>
            <div className="mt-0.5 text-[11px] opacity-85">
              {accessMode === "demo"
                ? "Uses isolated demo storage only. Demo evaluations are unverified and cannot read, export, or delete reviewer records."
                : "Token is kept in memory only (cleared on page refresh). Never stored in localStorage or URLs."}
            </div>
            {authStatusMsg && (
              <div
                role={authIsError ? "alert" : "status"}
                className={`mt-1 text-[11px] ${authIsError ? "text-red-300" : "text-emerald-200"}`}
              >
                {authStatusMsg}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accessMode === "demo" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUnlockReviewer();
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="ADMIN_API_TOKEN"
                  aria-label="Reviewer admin token"
                  autoComplete="off"
                  className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={unlocking}
                  className="rounded-md bg-sky-500/20 px-2.5 py-1 text-xs font-medium text-sky-200 ring-1 ring-sky-500/40 hover:bg-sky-500/30 disabled:opacity-50"
                >
                  {unlocking ? "Checking..." : "Unlock Reviewer Mode"}
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={handleClearToken}
                className="rounded-md border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Clear Token / Lock
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="EchoBreak workspace sections"
          className="mb-6 flex flex-wrap gap-2 border-b border-slate-800 pb-3"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={activeTab === t.id ? "page" : undefined}
              onClick={() => setActiveTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === t.id
                  ? "bg-orange-500 text-slate-950"
                  : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {wakingBackend && !error && (
          <div className="mb-6 rounded-lg border border-sky-500/30 bg-sky-950/40 px-4 py-3 text-sm text-sky-200">
            Connecting to backend (free tier Render may take ~20-30s on first cold load)...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {/* DASHBOARD TAB */}
        {activeTab === "dashboard" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">Recorded Test Runs</div>
                <div className="mt-1 text-2xl font-bold text-white">{history.length}</div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Live from {accessMode === "reviewer" ? "/api/history" : "/api/demo/history"}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">Locale Coverage</div>
                <div className="mt-1 text-2xl font-bold text-white">
                  {testedLocalesCount} / {coverage.length || 11}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Locales with recorded runs
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">Human Evaluations</div>
                <div className="mt-1 text-2xl font-bold text-white">{evaluations.length}</div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Separated from automated scores
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">Beta Preview Model</div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    statusData?.preview_tts_configured ? "text-sky-300" : "text-amber-300"
                  }`}
                >
                  {statusData?.preview_tts_configured ? "CONFIGURED" : "BLOCKED"}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {statusData?.preview_tts_configured
                    ? "PREVIEW_TTS_MODEL set"
                    : "Awaiting Sarvam Early Preview ID"}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-sm text-slate-300">
              <h2 className="mb-2 text-base font-semibold text-white">
                Honest Evidence Policy
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-300">
                <li>No fake dashboard metrics, hardcoded pass rates, or fabricated API request IDs.</li>
                <li>
                  <strong>Bulbul v4 Flash</strong> and <strong>Bulbul v3</strong> are labeled as{" "}
                  <span className="text-emerald-300">production</span> models — not the unreleased beta model.
                </li>
                <li>
                  Script normalization (e.g. Romanised &rarr; native) and equivalent currency formatting
                  are flagged separately from critical factual errors (AM/PM loss, PNR/OTP/number changes, pronoun flips).
                </li>
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("runner")}
                  className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-orange-400"
                >
                  Open Test Runner
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("compare")}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Compare Models
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("suite")}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Browse 19 Presets
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SHARED TEST CONTROLS (shown on runner, verifier, compare & dictate) */}
        {(activeTab === "runner" ||
          activeTab === "compare" ||
          activeTab === "verifier" ||
          activeTab === "dictate") && (
          <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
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
                {activeTab === "compare" ? "Candidate Model" : "Model"}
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
                      {m.label} [{m.tier || "production"}]
                    </option>
                  ))}
                </select>
              </label>

              {activeTab === "compare" ? (
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  Baseline Model
                  <select
                    value={baselineModel}
                    onChange={(e) => setBaselineModel(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} [{m.tier || "production"}]
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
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
              )}

              {activeTab === "verifier" ? (
                <div className="flex flex-col gap-1 text-xs text-slate-300">
                  <span>Passes</span>
                  <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 px-3 py-2 text-sm text-slate-300">
                    3&times; single-pass
                  </div>
                </div>
              ) : activeTab === "dictate" ? (
                <div className="flex flex-col gap-1 text-xs text-slate-300">
                  <span>Mode</span>
                  <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 px-3 py-2 text-sm text-slate-300">
                    1&times; A/B (codemix)
                  </div>
                </div>
              ) : (
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  Rounds
                  <select
                    value={roundsCount}
                    onChange={(e) => setRoundsCount(Number(e.target.value))}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? "round" : "rounds"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
                  aria-label="Mayura translation mode"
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
                    aria-label="Mayura output script"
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
                  className="rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {translating ? "Translating..." : `Translate to ${language}`}
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <textarea
                rows={2}
                aria-label="Prompt text to stress-test"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setSelectedCaseId("");
                }}
                placeholder="Enter text to stress-test (or translate from English using Mayura)..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white focus:border-orange-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
              />
              {activeTab === "verifier" || activeTab === "dictate" ? (
                <button
                  type="button"
                  onClick={() => setActiveTab("runner")}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  Back to Drift Loop
                </button>
              ) : activeTab === "compare" ? (
                <button
                  type="button"
                  onClick={handleCompare}
                  disabled={comparing || !text.trim()}
                  className="rounded-lg bg-orange-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
                >
                  {comparing ? "Comparing..." : "Compare Models"}
                </button>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleRunLoop}
                    disabled={loading || verifyingBug || translating || !text.trim()}
                    className="rounded-lg bg-orange-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
                  >
                    {loading ? "Running..." : "Run Drift Loop"}
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyBug}
                    disabled={verifyingBug || loading || translating || !text.trim()}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    {verifyingBug ? "Verifying 3x..." : "Verify Flakiness (3x)"}
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* RUN A TEST TAB */}
        {activeTab === "runner" && (
          <div className="space-y-6">
            {warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
                {warnings.map((w, i) => (
                  <div key={i}>&bull; {w}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <section className="space-y-4 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                    Round-by-Round Drift &amp; Audio
                  </h2>
                  {lastTestId && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="font-mono text-slate-500">
                        id: {lastTestId.slice(0, 8)}
                      </span>
                      {(["json", "csv", "markdown"] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => void handleExport(lastTestId, fmt)}
                          className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
                        >
                          {fmt === "markdown" ? "MD" : fmt.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {!rounds.length ? (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
                    No rounds yet. Click <strong>Run Drift Loop</strong> to execute a real Sarvam TTS &rarr; STT test.
                  </div>
                ) : (
                  rounds.map((r) => (
                    <article
                      key={r.round}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          Round {r.round}{" "}
                          <span className="ml-1 text-[11px] font-normal text-slate-400">
                            {r.model} [{r.model_tier || "production"}]
                          </span>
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
                          {r.audio_metadata?.duration_seconds != null && (
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-400">
                              {r.audio_metadata.duration_seconds}s WAV
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="mb-3 text-sm text-slate-200">{r.heard}</p>

                      {r.audio && (
                        <audio
                          ref={(el) => {
                            audioRefs.current[`run-${r.round}`] = el;
                          }}
                          controls
                          src={`data:audio/wav;base64,${r.audio}`}
                          className="mb-3 h-9 w-full"
                        />
                      )}

                      {r.errors.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {r.errors.map((err, idx) => (
                            <button
                              key={`${r.round}-${idx}`}
                              type="button"
                              onClick={() => seekAndPlay(`run-${r.round}`, err.at_seconds)}
                              className={`rounded-md border px-2 py-1 text-xs transition hover:brightness-125 ${severityBadge(err)}`}
                              title={err.explanation || "Click to jump audio to this timestamp"}
                            >
                              {err.is_harmless_candidate ? "[formatting] " : ""}
                              {err.category || err.type}: {err.expected || "\u2205"} &rarr;{" "}
                              {err.heard || "\u2205"}
                              {err.at_seconds !== null ? ` @ ${err.at_seconds}s` : ""}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 font-mono text-[10px] text-slate-500">
                        TTS req: {r.tts_request_id || "n/a"} &middot; STT req:{" "}
                        {r.stt_request_id || "n/a"}
                      </div>
                    </article>
                  ))
                )}

                {bugResult && (
                  <article className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-amber-200">
                        3-Run Flakiness Verification:{" "}
                        {bugResult.voice_suspect ? "voice_suspect" : "no consistent failure"}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab("history")}
                        className="rounded border border-amber-500/40 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-500/20"
                      >
                        View Markdown Report
                      </button>
                    </div>
                    <div className="space-y-1 text-xs text-slate-200">
                      {bugResult.bugs.map((b, i) => (
                        <div key={i}>
                          [{b.consistency}] <strong>{b.category || b.type}</strong>:{" "}
                          <code>{b.expected || "∅"}</code> &rarr; <code>{b.heard || "∅"}</code>
                          {b.is_harmless_candidate ? " (harmless candidate)" : ""}
                        </div>
                      ))}
                    </div>
                  </article>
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
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                      Sarvam Prism Severity Gate
                    </h2>
                    {prism && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          prism.critical_risk
                            ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/40"
                            : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                        }`}
                      >
                        {prism.critical_risk ? "Critical Risk" : "Low Risk"}
                      </span>
                    )}
                  </div>
                  {prismLoading ? (
                    <p className="text-xs text-slate-400">
                      Scoring calibrated risk via sarvam-prism...
                    </p>
                  ) : prismError ? (
                    <p className="text-xs text-amber-300">{prismError}</p>
                  ) : prism ? (
                    <div className="space-y-3 text-xs">
                      {prism.critical_risk && prism.risk_reason && (
                        <div className="rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-[11px] text-rose-200">
                          Gate trigger: <code>{prism.risk_reason}</code>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Severity</span>
                        <span className="font-semibold uppercase text-white">
                          {prism.severity.label}{" "}
                          <span className="font-normal text-slate-400">
                            ({Math.round(prism.severity.confidence * 100)}% conf)
                          </span>
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-300">Critical Fact Loss</span>
                          <span className="font-mono text-white">
                            {Math.round(prism.critical_fact_loss * 100)}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              prism.critical_fact_loss >= 0.5
                                ? "bg-rose-500"
                                : "bg-emerald-400"
                            }`}
                            style={{
                              width: `${Math.max(2, Math.round(prism.critical_fact_loss * 100))}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-300">Pronoun / Role Flip</span>
                          <span className="font-mono text-white">
                            {Math.round(prism.pronoun_or_role_flip * 100)}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              prism.pronoun_or_role_flip >= 0.5
                                ? "bg-amber-400"
                                : "bg-emerald-400"
                            }`}
                            style={{
                              width: `${Math.max(2, Math.round(prism.pronoun_or_role_flip * 100))}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
                        <span className="text-slate-400">Top Category</span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-medium text-sky-300">
                          {prism.failure_category.choice.replaceAll("_", " ")} (
                          {Math.round(prism.failure_category.confidence * 100)}%)
                        </span>
                      </div>

                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>{prism.model}</span>
                        <span>
                          {prism.cached ? "cached" : `${prism.latency_ms} ms`}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Calibrated fact-loss &amp; severity scores appear automatically
                      after a drift loop completes.
                    </p>
                  )}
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
        )}

        {/* 3-RUN FLAKINESS VERIFIER TAB (kept mounted to preserve completed audio/reports) */}
        <div className={activeTab === "verifier" ? "" : "hidden"}>
          <BugVerifier
            text={text}
            language={language}
            model={model}
            speaker={speaker}
            pace={pace}
            enablePreprocessing={enablePreprocessing}
            useCache={useCache}
            caseId={selectedCaseId || undefined}
            adminToken={accessMode === "reviewer" ? adminToken : undefined}
            onCompleted={(res) => {
              setBugResult(res);
              setLastTestId(res.test_id);
              setSelectedTestId(res.test_id);
              void refreshHistoryAndEvals();
              void refreshCasesCoverage();
            }}
          />
        </div>

        {/* DICTATE A/B TAB (kept mounted to preserve completed comparison) */}
        <div className={activeTab === "dictate" ? "" : "hidden"}>
          <DictateCompare
            text={text}
            language={language}
            model={model}
            speaker={speaker}
            pace={pace}
            enablePreprocessing={enablePreprocessing}
            useCache={useCache}
          />
        </div>

        {/* DOCUMENT AI SCAN-TO-VOICE TAB (kept mounted to preserve extraction) */}
        <div className={activeTab === "docai" ? "" : "hidden"}>
          <DocToVoice
            defaultLanguage={language}
            useCache={useCache}
            onLoadIntoLoop={(extractedText, docLang) => {
              setSelectedCaseId("");
              setLanguage(docLang);
              setText(extractedText);
              setActiveTab("runner");
            }}
          />
        </div>

        {/* MODEL COMPARISON TAB */}
        {activeTab === "compare" && (
          <div className="space-y-6">
            {!compareResult ? (
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
                Select a <strong>Baseline Model</strong> and <strong>Candidate Model</strong> above, then click{" "}
                <strong>Compare Models</strong> to measure latency, WER, CER, and drift deltas side-by-side.
              </div>
            ) : (
              <>
                {compareResult.warnings && compareResult.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
                    {compareResult.warnings.map((w, i) => (
                      <div key={i}>&bull; {w}</div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                    <div className="text-xs text-slate-400">WER Delta (Cand &minus; Base)</div>
                    <div className="mt-1 text-xl font-bold text-white">
                      {compareResult.deltas.wer_delta_candidate_minus_baseline >= 0 ? "+" : ""}
                      {compareResult.deltas.wer_delta_candidate_minus_baseline}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                    <div className="text-xs text-slate-400">CER Delta (Cand &minus; Base)</div>
                    <div className="mt-1 text-xl font-bold text-white">
                      {compareResult.deltas.cer_delta_candidate_minus_baseline >= 0 ? "+" : ""}
                      {compareResult.deltas.cer_delta_candidate_minus_baseline}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                    <div className="text-xs text-slate-400">TTS Latency Delta</div>
                    <div className="mt-1 text-xl font-bold text-white">
                      {compareResult.deltas.tts_latency_delta_ms >= 0 ? "+" : ""}
                      {compareResult.deltas.tts_latency_delta_ms} ms
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                    <div className="text-xs text-slate-400">Drift Delta (R1&rarr;Rn)</div>
                    <div className="mt-1 text-xl font-bold text-white">
                      {compareResult.deltas.drift_delta >= 0 ? "+" : ""}
                      {compareResult.deltas.drift_delta}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <DriftChart
                    rounds={compareResult.candidate.rounds}
                    baselineRounds={compareResult.baseline.rounds}
                    candidateLabel={`${compareResult.candidate.model} WER`}
                    baselineLabel={`${compareResult.baseline.model} WER`}
                  />
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {[
                    { title: "Baseline", data: compareResult.baseline },
                    { title: "Candidate", data: compareResult.candidate },
                  ].map(({ title, data }) => (
                    <section
                      key={title}
                      className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-white">
                          {title}: {data.model}{" "}
                          <span className="text-xs font-normal text-slate-400">
                            [{data.model_tier}]
                          </span>
                        </h3>
                        <span className="text-xs text-slate-400">
                          avg WER {data.summary.avg_wer} &middot; avg{" "}
                          {data.summary.avg_tts_latency_ms} ms
                        </span>
                      </div>
                      {data.rounds.map((r) => (
                        <div
                          key={`${title}-${r.round}`}
                          className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
                        >
                          <div className="mb-1 flex justify-between text-slate-400">
                            <span>Round {r.round}</span>
                            <span>
                              WER {r.wer.toFixed(3)} &middot; {r.latency_ms} ms
                            </span>
                          </div>
                          <p className="mb-2 text-slate-200">{r.heard}</p>
                          {r.audio && (
                            <audio
                              controls
                              src={`data:audio/wav;base64,${r.audio}`}
                              className="h-8 w-full"
                            />
                          )}
                        </div>
                      ))}
                    </section>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* MULTILINGUAL TEST SUITE TAB */}
        {activeTab === "suite" && (
          <SuiteTable
            cases={cases}
            coverage={coverage}
            onLoadCase={(tc) => {
              handleSelectCase(tc.id);
              setActiveTab("runner");
            }}
          />
        )}

        {/* DRIFT & AUDIO ANALYSIS TAB */}
        {activeTab === "drift" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Drift Taxonomy &amp; Audio Comparison
              </h2>
              <p className="text-xs text-slate-400">
                Distinguishes critical factual errors (time markers, numbers, pronouns) from harmless formatting or script conversion.
              </p>
            </div>
            {!allErrors.length ? (
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
                Run a test first to inspect categorized drift findings and jump to error timestamps.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Round</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">Expected &rarr; Heard</th>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {allErrors.map((e) => (
                      <tr key={e.key}>
                        <td className="px-4 py-3">R{e.round}</td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {e.category || e.type}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded border px-2 py-0.5 text-[10px] ${severityBadge(e)}`}
                          >
                            {e.is_harmless_candidate ? "harmless?" : e.severity || "warning"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {e.expected || "∅"} &rarr; {e.heard || "∅"}
                        </td>
                        <td className="px-4 py-3">
                          {e.at_seconds !== null ? `${e.at_seconds}s` : "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-400">{e.explanation || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* HISTORY, EVAL & REPORTS TAB */}
        {activeTab === "history" && (
          <HistoryAndEval
            accessMode={accessMode}
            history={history}
            evaluations={evaluations}
            selectedTestId={selectedTestId}
            onSelectTestId={setSelectedTestId}
            onDeleteRun={handleDeleteRun}
            onExport={handleExport}
            onRefresh={() => void refreshHistoryAndEvals()}
            onSubmitEval={handleSubmitEval}
            bugReportMarkdown={bugResult?.report || ""}
          />
        )}

        {/* SYSTEM / API STATUS TAB */}
        {activeTab === "status" && (
          <StatusPanel
            status={statusData}
            loading={statusLoading}
            error={statusError}
            accessMode={accessMode}
            onRefresh={() => void refreshStatus()}
            onPruneCache={handlePruneCache}
          />
        )}
      </div>
    </main>
  );
}

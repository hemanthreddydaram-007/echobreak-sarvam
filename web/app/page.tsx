"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BugVerifier } from "@/components/BugVerifier";
import { DictateCompare } from "@/components/DictateCompare";
import { DocToVoice } from "@/components/DocToVoice";
import { DriftChart } from "@/components/DriftChart";
import { HistoryAndEval } from "@/components/HistoryAndEval";
import { PrismGateCard } from "@/components/PrismGateCard";
import { RoundTimeline } from "@/components/RoundTimeline";
import { RunnerControls } from "@/components/RunnerControls";
import { SidebarNav, type TabId } from "@/components/SidebarNav";
import { StatusPanel } from "@/components/StatusPanel";
import { SuiteTable } from "@/components/SuiteTable";
import { TopStatusBar } from "@/components/TopStatusBar";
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

const WORKSPACE_TITLES: Record<TabId, string> = {
  dashboard: "Dashboard",
  runner: "Run a Test",
  verifier: "Flakiness Verifier (3×)",
  compare: "Model Comparison",
  dictate: "Dictate A/B Benchmark",
  docai: "Document AI — Scan to Voice",
  suite: "Multilingual Suite",
  drift: "Drift & Audio Analysis",
  history: "History & Evals",
  status: "API Status",
};

const QUICK_START_CARDS = [
  {
    caseId: "te_codemix_roman",
    badge: "TIME-MARKER DROP",
    dot: "bg-[#D4143D]",
    cardBg: "bg-[#FFFFFF]",
    title: "Telugu 7:15 AM Drop",
    locale: "te-IN",
    detail:
      "Romanised code-mix where AM silently vanishes and Mayura flips meaning to 7:15 PM.",
  },
  {
    caseId: "od_codemix_native",
    badge: "FALSE WER DEMO",
    dot: "bg-[#D97706]",
    cardBg: "bg-[#FFFFFF]",
    title: "Odia False WER",
    locale: "od-IN",
    detail:
      "Native Odia script where Rs 400 → ₹400 inflates raw WER with zero factual error.",
  },
  {
    caseId: "hi_codemix_native",
    badge: "CODE-MIX BASELINE",
    dot: "bg-[#059669]",
    cardBg: "bg-[#FFFFFF]",
    title: "अ Hindi Code-Mix",
    locale: "hi-IN",
    detail:
      "Native Devanagari + English order alert routed through aparna_hi_customer.",
  },
];

const NETWORK_ERROR_MSG =
  "Could not reach the backend (Render may be waking up from sleep). Click Retry in a few seconds.";

function formatError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (
      /failed to fetch|networkerror|load failed/i.test(err.message) ||
      (err.name === "TypeError" && /fetch/i.test(err.message))
    ) {
      return NETWORK_ERROR_MSG;
    }
    return err.message;
  }
  return fallback;
}

const PIPELINE_STEPS = [
  "Bulbul TTS",
  "Saaras / Dictate",
  "Mayura EN",
  "Prism + 105B",
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("runner");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [highlightCta, setHighlightCta] = useState<boolean>(false);
  const ctaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  const [retryingBackend, setRetryingBackend] = useState<boolean>(false);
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
  const pendingSeekRef = useRef<{ key: string; seconds: number } | null>(null);

  const pulseRunCta = () => {
    setHighlightCta(false);
    if (ctaTimerRef.current) clearTimeout(ctaTimerRef.current);
    requestAnimationFrame(() => {
      setHighlightCta(true);
      ctaTimerRef.current = setTimeout(() => setHighlightCta(false), 2000);
    });
  };

  useEffect(() => {
    return () => {
      if (ctaTimerRef.current) clearTimeout(ctaTimerRef.current);
    };
  }, []);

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
      setError(formatError(histRes.reason, "Authentication failed."));
      setHistory([]);
    }
    if (evalRes.status === "fulfilled") {
      setEvaluations(evalRes.value);
    } else {
      setEvaluations([]);
      setError(formatError(evalRes.reason, "Failed to load evaluations."));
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
        "Reviewer access unlocked (in-memory only; refreshing clears token)."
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
    setAuthStatusMsg("Switched back to PUBLIC DEMO — UNVERIFIED DATA.");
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
      setStatusError(formatError(err, "Failed to load status"));
    } finally {
      setStatusLoading(false);
    }
  };

  const applyInitialCases = (data: Awaited<ReturnType<typeof fetchCases>>) => {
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
  };

  const handleRetryBackend = async () => {
    setRetryingBackend(true);
    setStatusLoading(true);
    setStatusError(null);
    try {
      const [statusRes, casesRes] = await Promise.all([
        fetchSystemStatus(),
        fetchCases(1),
      ]);
      setStatusData(statusRes);
      if (cases.length === 0) {
        applyInitialCases(casesRes);
      } else {
        if (casesRes.cases?.length) setCases(casesRes.cases);
        setCoverage(casesRes.coverage || []);
        if (casesRes.models?.length) setModels(casesRes.models);
        if (casesRes.speakers) setSpeakersByModel(casesRes.speakers);
      }
      setError(null);
      await refreshHistoryAndEvals();
    } catch (err) {
      const msg = formatError(err, "Failed to load status");
      setStatusError(msg);
      setError(msg);
    } finally {
      setStatusLoading(false);
      setRetryingBackend(false);
    }
  };

  const switchTab = (tab: TabId) => {
    setError(null);
    setStatusError(null);
    setActiveTab(tab);
  };

  useEffect(() => {
    fetchCases()
      .then((data) => {
        applyInitialCases(data);
      })
      .catch((err: unknown) => setError(formatError(err, "Failed to load cases")))
      .finally(() => setWakingBackend(false));

    fetchSystemStatus()
      .then((s) => setStatusData(s))
      .catch((err: unknown) =>
        setStatusError(formatError(err, "Failed to load status"))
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
        setError(formatError(evalRes.reason, "Failed to load evaluations."));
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
    setCachedHit(null);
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

  const handleQuickLoadPreset = (caseId: string) => {
    handleSelectCase(caseId);
    switchTab("runner");
    pulseRunCta();
  };

  const handleModelChange = (nextModel: string) => {
    setModel(nextModel);
    const nextSpeakers = speakersByModel[nextModel] || [];
    if (nextSpeakers.length && !nextSpeakers.includes(speaker)) {
      setSpeaker(nextSpeakers[0]);
    }
  };

  const seekAndPlay = (audioKey: string, seconds: number | null) => {
    const el = audioRefs.current[audioKey];
    if (!el) return;
    const apply = () => {
      if (typeof seconds === "number" && Number.isFinite(seconds)) {
        el.currentTime = Math.max(0, seconds);
      }
      void el.play().catch(() => {});
    };
    if (el.readyState >= 1) {
      apply();
    } else {
      el.addEventListener("loadedmetadata", apply, { once: true });
    }
  };

  useEffect(() => {
    if (activeTab !== "runner" || !pendingSeekRef.current) return;
    const { key, seconds } = pendingSeekRef.current;
    pendingSeekRef.current = null;
    seekAndPlay(key, seconds);
  }, [activeTab]);

  const handleJumpToAudio = (round: number, seconds: number) => {
    pendingSeekRef.current = { key: `run-${round}`, seconds };
    switchTab("runner");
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
      setError(formatError(err, "Mayura translation failed"));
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
        setError(formatError(analysisRes.reason, "Sarvam 105B diagnosis failed"));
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
      setError(formatError(err, "Unknown error"));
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
      setError(formatError(err, "Bug verification failed"));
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
      setError(formatError(err, "Model comparison failed"));
    } finally {
      setComparing(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    if (accessMode !== "reviewer" || !adminToken) {
      setError("Deletion requires Protected Reviewer Mode with a valid token.");
      return;
    }
    setError(null);
    try {
      await deleteHistoryItem(id, adminToken);
      if (selectedTestId === id) setSelectedTestId("");
      await refreshHistoryAndEvals();
    } catch (err) {
      setError(formatError(err, "Delete failed."));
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
      setError(formatError(err, "Export failed."));
    }
  };

  const handlePruneCache = async () => {
    if (accessMode !== "reviewer" || !adminToken) return;
    setError(null);
    try {
      await pruneCache(adminToken);
      await refreshStatus();
    } catch (err) {
      setError(formatError(err, "Cache prune failed."));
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
    setError(null);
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

  const lastRound = rounds.length ? rounds[rounds.length - 1] : null;
  const criticalDiffCount = allErrors.filter((e) => !e.is_harmless_candidate).length;
  const harmlessDiffCount = allErrors.filter((e) => e.is_harmless_candidate).length;

  const showSharedControls =
    activeTab === "runner" ||
    activeTab === "compare" ||
    activeTab === "verifier" ||
    activeTab === "dictate";

  const sharedControls = (
    <RunnerControls
      activeTab={activeTab}
      cases={cases}
      models={models}
      availableSpeakers={availableSpeakers}
      selectedCaseId={selectedCaseId}
      onSelectCase={handleSelectCase}
      language={language}
      onLanguageChange={(val) => {
        setLanguage(val);
        setSelectedCaseId("");
      }}
      model={model}
      onModelChange={handleModelChange}
      baselineModel={baselineModel}
      onBaselineModelChange={setBaselineModel}
      speaker={speaker}
      onSpeakerChange={setSpeaker}
      roundsCount={roundsCount}
      onRoundsCountChange={setRoundsCount}
      pace={pace}
      onPaceChange={setPace}
      enablePreprocessing={enablePreprocessing}
      onEnablePreprocessingChange={setEnablePreprocessing}
      useCache={useCache}
      onUseCacheChange={setUseCache}
      translateMode={translateMode}
      onTranslateModeChange={setTranslateMode}
      translateScript={translateScript}
      onTranslateScriptChange={setTranslateScript}
      translating={translating}
      onTranslatePrompt={() => void handleTranslatePrompt()}
      text={text}
      onTextChange={(val) => {
        setText(val);
        setSelectedCaseId("");
      }}
      loading={loading}
      comparing={comparing}
      verifyingBug={verifyingBug}
      highlightCta={highlightCta}
      onRunLoop={() => void handleRunLoop()}
      onVerifyBug={() => void handleVerifyBug()}
      onCompare={() => void handleCompare()}
      onBackToRunner={() => switchTab("runner")}
    />
  );

  return (
    <div className="min-h-screen text-[#0F0F12]">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={switchTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        accessMode={accessMode}
        testedLocalesCount={testedLocalesCount}
        totalLocales={coverage.length || 11}
      />

      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ${
          sidebarCollapsed ? "lg:pl-16" : "lg:pl-[220px]"
        }`}
      >
        <TopStatusBar
          workspaceTitle={WORKSPACE_TITLES[activeTab]}
          statusData={statusData}
          statusError={statusError}
          cachedHit={activeTab === "runner" ? cachedHit : null}
          accessMode={accessMode}
          tokenInput={tokenInput}
          onTokenInputChange={setTokenInput}
          unlocking={unlocking}
          authStatusMsg={authStatusMsg}
          authIsError={authIsError}
          onUnlockReviewer={() => void handleUnlockReviewer()}
          onClearToken={handleClearToken}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSelectFeaturedPreset={handleQuickLoadPreset}
          activeCaseId={selectedCaseId}
          hideFeaturedPresets={activeTab === "runner" && rounds.length === 0}
        />

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-5">
          {wakingBackend && !error && (
            <div className="mb-4 rounded-xl border-2 border-[#0F0F12] bg-[#FEF3C7] px-4 py-2.5 text-xs font-bold text-[#92400E] shadow-[3px_3px_0px_#0F0F12]">
              Connecting to backend (Render free tier may take ~20–30s on first cold load)...
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0F0F12] bg-[#D4143D] px-4 py-3 text-xs font-bold text-white shadow-[3px_3px_0px_#0F0F12]"
            >
              <span className="min-w-0 flex-1">{error}</span>
              <div className="flex shrink-0 items-center gap-2">
                {error === NETWORK_ERROR_MSG && (
                  <button
                    type="button"
                    disabled={retryingBackend}
                    onClick={() => void handleRetryBackend()}
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1] disabled:cursor-wait disabled:opacity-70"
                  >
                    {retryingBackend ? "Retrying..." : "Retry"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label="Dismiss error"
                  title="Dismiss error"
                  className="flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] font-mono text-sm font-extrabold leading-none text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#F0ECE1]"
                >
                  ×
                </button>
              </div>
            </div>
          )}

          {/* DASHBOARD */}
          {activeTab === "dashboard" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                    Recorded Test Runs
                  </div>
                  <div className="mt-1 font-mono text-3xl font-extrabold text-[#0F0F12]">
                    {history.length}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-semibold text-[#52525B]">
                    {accessMode === "reviewer" ? "/api/history" : "/api/demo/history"}
                  </div>
                </div>
                <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                    Locale Coverage
                  </div>
                  <div className="mt-1 font-mono text-3xl font-extrabold text-[#0F0F12]">
                    {testedLocalesCount} / {coverage.length || 11}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-[#52525B]">
                    <span className="h-2 w-2 rounded-full bg-[#059669]" aria-hidden="true" />
                    <span>Locales with recorded runs</span>
                  </div>
                </div>
                <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                    Human Evaluations
                  </div>
                  <div className="mt-1 font-mono text-3xl font-extrabold text-[#0F0F12]">
                    {evaluations.length}
                  </div>
                  <div className="mt-1 text-[11px] font-semibold text-[#52525B]">
                    Separated from auto scores
                  </div>
                </div>
                <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                    Beta Preview Model
                  </div>
                  <div className="mt-1.5">
                    <span
                      className={`inline-flex rounded-full border border-[#0F0F12] px-2.5 py-0.5 font-mono text-xs font-extrabold uppercase ${
                        statusData?.preview_tts_configured
                          ? "bg-[#ECFDF5] text-[#065F46]"
                          : "bg-[#FEF3C7] text-[#92400E]"
                      }`}
                    >
                      {statusData?.preview_tts_configured ? "CONFIGURED" : "BLOCKED"}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] font-semibold text-[#52525B]">
                    {statusData?.preview_tts_configured
                      ? "PREVIEW_TTS_MODEL set"
                      : "Awaiting Early Preview ID"}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-5 shadow-[4px_4px_0px_#0F0F12]">
                <h2 className="mb-2 text-base font-extrabold tracking-[-0.02em] text-[#0F0F12]">
                  Honest Evidence Policy
                </h2>
                <ul className="list-disc space-y-1.5 pl-5 text-xs font-medium leading-relaxed text-[#0F0F12]">
                  <li>
                    Zero fake dashboard metrics, hardcoded pass rates, or fabricated API request IDs.
                  </li>
                  <li>
                    <strong>Bulbul v4 Flash</strong> and <strong>Bulbul v3</strong> are labeled{" "}
                    <span className="inline-flex items-center gap-1 rounded border border-[#0F0F12] bg-[#ECFDF5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#065F46]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
                      production
                    </span>{" "}
                    models — not an unreleased beta model.
                  </li>
                  <li>
                    Script normalization (Romanised &rarr; native) and equivalent currency formatting are separated from critical factual errors (AM/PM loss, PNR/OTP mutations, pronoun flips).
                  </li>
                </ul>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => switchTab("runner")}
                    className="rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] px-4 py-2 text-xs font-extrabold shadow-[3px_3px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                  >
                    Open Test Runner →
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab("compare")}
                    className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-4 py-2 text-xs font-bold text-[#0F0F12] shadow-[3px_3px_0px_#0F0F12] transition hover:bg-[#F0ECE1]"
                  >
                    Compare Models
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab("suite")}
                    className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] px-4 py-2 text-xs font-bold shadow-[3px_3px_0px_#0F0F12]"
                  >
                    Browse 19 Presets
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* HERO WORKBENCH: RUN A TEST */}
          {activeTab === "runner" && (
            <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
              {sharedControls}

              <div className="min-w-0 flex-1 space-y-5">
                {warnings.length > 0 && (
                  <div className="rounded-xl border-2 border-[#0F0F12] bg-[#FEF3C7] px-4 py-2.5 text-xs font-bold text-[#92400E] shadow-[3px_3px_0px_#0F0F12]">
                    {warnings.map((w, i) => (
                      <div key={i}>&bull; {w}</div>
                    ))}
                  </div>
                )}

                {!rounds.length ? (
                  /* Bento Showcase Empty State */
                  <div className="space-y-5">
                    <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-5 shadow-[4px_4px_0px_#0F0F12] sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <span className="inline-block rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
                            7-Product Audio QA Studio
                          </span>
                          <h2 className="mt-3 text-balance text-2xl font-extrabold leading-tight tracking-[-0.03em] text-[#0F0F12] xl:text-[26px]">
                            Break Indian voice pipelines before users do.
                          </h2>
                          <p className="mt-2 max-w-2xl text-xs font-medium leading-relaxed text-[#52525B] sm:text-sm">
                            Run multi-round TTS &rarr; STT telephone loops, score calibrated factual risk with Sarvam Prism, and catch silent AM/PM drops masked by misleading WER.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1 font-mono text-[10px] font-extrabold uppercase text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
                          <span className="h-2 w-2 rounded-full bg-[#059669]" aria-hidden="true" />
                          DISK CACHE ON
                        </span>
                      </div>

                      {/* 4-chip live pipeline flow */}
                      <div className="mt-5 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3">
                        {PIPELINE_STEPS.map((label, idx) => (
                          <div key={label} className="flex items-center gap-2">
                            <span className="rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1 font-mono text-[11px] font-extrabold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
                              {label}
                            </span>
                            {idx < PIPELINE_STEPS.length - 1 && (
                              <span className="font-mono text-sm font-extrabold text-[#52525B]">
                                &rarr;
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* 3 monochrome quick-load Bento cards */}
                      <div className="mt-5 grid grid-cols-1 gap-3.5 md:grid-cols-3">
                        {QUICK_START_CARDS.map((card) => {
                          const active = selectedCaseId === card.caseId;
                          return (
                            <button
                              key={card.caseId}
                              type="button"
                              onClick={() => handleQuickLoadPreset(card.caseId)}
                              className={`group flex flex-col overflow-hidden rounded-2xl border-2 border-[#0F0F12] text-left shadow-[4px_4px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${
                                active
                                  ? "bg-[#FCFDFA] ring-2 ring-[#0F0F12] ring-offset-2 ring-offset-[#F6F4EC]"
                                  : card.cardBg
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-2 border-b-2 border-[#0F0F12] bg-[#F0ECE1] px-3 py-1.5 font-mono text-[10px] font-extrabold text-[#0F0F12]">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className={`h-2 w-2 shrink-0 rounded-full ${card.dot}`}
                                    aria-hidden="true"
                                  />
                                  <span>{card.badge}</span>
                                </span>
                                {active ? (
                                  <span className="rounded border border-[#0F0F12] bg-[#CCFF00] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0F0F12]">
                                    SELECTED
                                  </span>
                                ) : (
                                  <span className="text-[#52525B]">{card.locale}</span>
                                )}
                              </div>
                              <div className="p-3.5">
                                <div className="text-sm font-extrabold tracking-[-0.01em] text-[#0F0F12]">
                                  {card.title}
                                </div>
                                <p className="mt-1 text-xs font-medium leading-relaxed text-[#52525B]">
                                  {card.detail}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <PrismGateCard prism={null} loading={false} error={null} />
                      <section className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                        <h2 className="mb-3 font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
                          WER / CER Drift
                        </h2>
                        <DriftChart rounds={[]} />
                      </section>
                    </div>
                  </div>
                ) : (
                  /* Populated Bento Results Canvas */
                  <>
                    {/* Executive Verdict Banner */}
                    <section
                      aria-label="Executive run verdict"
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#0F0F12] p-4 shadow-[4px_4px_0px_#0F0F12] ${
                        prism?.critical_risk
                          ? "bg-[#D4143D] text-white"
                          : "bg-[#0F0F12] text-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1 font-mono text-xs font-extrabold uppercase text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
                          {prism?.critical_risk
                            ? "CRITICAL FACTUAL RISK"
                            : prism
                              ? criticalDiffCount === 0 && harmlessDiffCount > 0
                                ? "HARMLESS FORMATTING DRIFT"
                                : "LOW RISK / VERIFIED"
                              : prismLoading
                                ? "SCORING PRISM..."
                                : "LOOP COMPLETE"}
                        </span>
                        {cachedHit !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0F0F12]">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                cachedHit ? "bg-[#059669]" : "bg-[#71717A]"
                              }`}
                              aria-hidden="true"
                            />
                            {cachedHit ? "CACHE HIT · 0 CREDITS" : "LIVE API"}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 font-mono text-xs font-extrabold">
                        <span className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 text-[#0F0F12]">
                          WER {lastRound ? lastRound.wer.toFixed(3) : "—"}
                        </span>
                        <span className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 text-[#0F0F12]">
                          CER {lastRound ? lastRound.cer.toFixed(3) : "—"}
                        </span>
                        <span className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 text-[#9F1239]">
                          CRIT {criticalDiffCount}
                        </span>
                        <span className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2 py-0.5 text-[#92400E]">
                          FMT {harmlessDiffCount}
                        </span>
                      </div>
                    </section>

                    <PrismGateCard
                      prism={prism}
                      loading={prismLoading}
                      error={prismError}
                    />

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <section className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                        <h2 className="mb-2.5 font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
                          Sarvam 105B Diagnosis
                        </h2>
                        {analyzing ? (
                          <p className="font-mono text-xs font-semibold text-[#52525B]">
                            Analyzing drift...
                          </p>
                        ) : diagnosis ? (
                          <div className="whitespace-pre-wrap text-xs font-medium leading-relaxed text-[#0F0F12]">
                            {diagnosis}
                          </div>
                        ) : (
                          <p className="text-xs text-[#52525B]">
                            Diagnosis appears automatically after a drift loop completes.
                          </p>
                        )}
                      </section>

                      <section className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <h2 className="font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
                            Mayura EN Meaning Check
                          </h2>
                          {backTranslation && (
                            <span className="rounded-full border-2 border-[#0F0F12] bg-[#F0ECE1] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#0F0F12]">
                              {backTranslation.cached
                                ? "CACHED"
                                : `${backTranslation.latencyMs} ms`}
                            </span>
                          )}
                        </div>
                        {backTranslating ? (
                          <p className="font-mono text-xs font-semibold text-[#52525B]">
                            Back-translating final round via mayura:v1...
                          </p>
                        ) : backTranslateError ? (
                          <p className="text-xs font-bold text-[#9F1239]">
                            {backTranslateError}
                          </p>
                        ) : backTranslation ? (
                          <p className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 text-sm font-semibold leading-relaxed text-[#0F0F12]">
                            {backTranslation.text}
                          </p>
                        ) : (
                          <p className="text-xs text-[#52525B]">
                            {language === "en-IN"
                              ? "Select any Indian language to back-translate the final round to English."
                              : "Final round English back-translation appears automatically after a drift loop."}
                          </p>
                        )}
                      </section>
                    </div>

                    <section className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                      <h2 className="mb-3 font-mono text-xs font-extrabold uppercase tracking-widest text-[#0F0F12]">
                        WER / CER Drift Curve
                      </h2>
                      <DriftChart rounds={rounds} />
                    </section>

                    <RoundTimeline
                      rounds={rounds}
                      lastTestId={lastTestId}
                      onExport={(id, fmt) => void handleExport(id, fmt)}
                      onSeekAndPlay={seekAndPlay}
                      registerAudioRef={(key, el) => {
                        audioRefs.current[key] = el;
                      }}
                    />

                    {bugResult && (
                      <article
                        className={`rounded-2xl border-2 border-[#0F0F12] p-4 shadow-[4px_4px_0px_#0F0F12] ${
                          bugResult.voice_suspect
                            ? "bg-[#FEF3C7] text-[#92400E]"
                            : "bg-[#FFFFFF] text-[#0F0F12]"
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-extrabold">
                            3-Run Flakiness Verification:{" "}
                            <span className="font-mono uppercase">
                              {bugResult.voice_suspect
                                ? "voice_suspect"
                                : "no consistent failure"}
                            </span>
                          </h3>
                          <button
                            type="button"
                            onClick={() => switchTab("history")}
                            className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-0.5 text-[11px] font-bold text-[#0F0F12] hover:bg-[#F0ECE1]"
                          >
                            View Markdown Report
                          </button>
                        </div>
                        <div className="space-y-1 font-mono text-[11px] font-semibold text-[#0F0F12]">
                          {bugResult.bugs.map((b, i) => (
                            <div key={i}>
                              [{b.consistency}] <strong>{b.category || b.type}</strong>:{" "}
                              {b.expected || "∅"} &rarr; {b.heard || "∅"}
                              {b.is_harmless_candidate ? " (harmless?)" : ""}
                            </div>
                          ))}
                        </div>
                      </article>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {showSharedControls && activeTab !== "runner" && (
            <div className="mb-5">{sharedControls}</div>
          )}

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
                setError(null);
                setBugResult(res);
                setLastTestId(res.test_id);
                setSelectedTestId(res.test_id);
                void refreshHistoryAndEvals();
                void refreshCasesCoverage();
              }}
            />
          </div>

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

          <div className={activeTab === "docai" ? "" : "hidden"}>
            <DocToVoice
              defaultLanguage={language}
              useCache={useCache}
              onLoadIntoLoop={(extractedText, docLang) => {
                clearSessionRunState();
                setSelectedCaseId("");
                setLanguage(docLang);
                setText(extractedText);
                switchTab("runner");
                pulseRunCta();
              }}
            />
          </div>

          {activeTab === "compare" && (
            <div className="space-y-5">
              {!compareResult ? (
                <div className="rounded-2xl border-2 border-dashed border-[#0F0F12]/40 bg-[#F0ECE1] p-8 text-center text-xs font-semibold text-[#52525B]">
                  Select a <strong className="text-[#0F0F12]">Baseline Model</strong> and{" "}
                  <strong className="text-[#0F0F12]">Candidate Model</strong> above, then click{" "}
                  <strong className="text-[#0F0F12]">Compare Models →</strong>.
                </div>
              ) : (
                <>
                  {compareResult.warnings && compareResult.warnings.length > 0 && (
                    <div className="rounded-xl border-2 border-[#0F0F12] bg-[#FEF3C7] px-4 py-2.5 text-xs font-bold text-[#92400E]">
                      {compareResult.warnings.map((w, i) => (
                        <div key={i}>&bull; {w}</div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                      <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                        WER Delta
                      </div>
                      <div className="mt-1 font-mono text-2xl font-extrabold">
                        {compareResult.deltas.wer_delta_candidate_minus_baseline >= 0 ? "+" : ""}
                        {compareResult.deltas.wer_delta_candidate_minus_baseline}
                      </div>
                    </div>
                    <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                      <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                        CER Delta
                      </div>
                      <div className="mt-1 font-mono text-2xl font-extrabold">
                        {compareResult.deltas.cer_delta_candidate_minus_baseline >= 0 ? "+" : ""}
                        {compareResult.deltas.cer_delta_candidate_minus_baseline}
                      </div>
                    </div>
                    <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                      <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                        Latency Delta
                      </div>
                      <div className="mt-1 font-mono text-2xl font-extrabold">
                        {compareResult.deltas.tts_latency_delta_ms >= 0 ? "+" : ""}
                        {compareResult.deltas.tts_latency_delta_ms} ms
                      </div>
                    </div>
                    <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                      <div className="font-mono text-[10px] font-bold uppercase text-[#52525B]">
                        Drift Delta
                      </div>
                      <div className="mt-1 font-mono text-2xl font-extrabold">
                        {compareResult.deltas.drift_delta >= 0 ? "+" : ""}
                        {compareResult.deltas.drift_delta}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]">
                    <DriftChart
                      rounds={compareResult.candidate.rounds}
                      baselineRounds={compareResult.baseline.rounds}
                      candidateLabel={`${compareResult.candidate.model} WER`}
                      baselineLabel={`${compareResult.baseline.model} WER`}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {[
                      { title: "Baseline", data: compareResult.baseline },
                      { title: "Candidate", data: compareResult.candidate },
                    ].map(({ title, data }) => (
                      <section
                        key={title}
                        className="space-y-3 rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#0F0F12]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-extrabold">
                            {title}: {data.model}{" "}
                            <span className="font-mono text-[10px] font-semibold text-[#52525B]">
                              [{data.model_tier}]
                            </span>
                          </h3>
                          <span className="font-mono text-[11px] font-bold text-[#52525B]">
                            WER {data.summary.avg_wer} &middot;{" "}
                            {data.summary.avg_tts_latency_ms} ms
                          </span>
                        </div>
                        {data.rounds.map((r) => (
                          <div
                            key={`${title}-${r.round}`}
                            className="rounded-xl border-2 border-[#0F0F12] bg-[#F0ECE1] p-3 text-xs"
                          >
                            <div className="mb-1 flex justify-between font-mono text-[11px] font-bold text-[#52525B]">
                              <span>Round {r.round}</span>
                              <span>
                                WER {r.wer.toFixed(3)} &middot; {r.latency_ms} ms
                              </span>
                            </div>
                            <p className="mb-2 font-semibold text-[#0F0F12]">{r.heard}</p>
                            {r.audio && (
                              <audio
                                controls
                                src={`data:audio/wav;base64,${r.audio}`}
                                className="h-9 w-full"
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

          {activeTab === "suite" && (
            <SuiteTable
              cases={cases}
              coverage={coverage}
              onLoadCase={(tc) => handleQuickLoadPreset(tc.id)}
            />
          )}

          {activeTab === "drift" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-[#0F0F12]">
                  Drift Taxonomy &amp; Audio Comparison
                </h2>
                <p className="mt-0.5 text-xs font-medium text-[#52525B]">
                  Distinguishes critical factual errors (time markers, numbers, pronouns) from harmless formatting or script conversion.
                </p>
              </div>
              {!allErrors.length ? (
                <div className="rounded-2xl border-2 border-dashed border-[#0F0F12]/40 bg-[#F0ECE1] p-8 text-center text-xs font-semibold text-[#52525B]">
                  Run a test first to inspect categorized drift findings and jump to error timestamps.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border-2 border-[#0F0F12] bg-[#FFFFFF] shadow-[4px_4px_0px_#0F0F12]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b-2 border-[#0F0F12] bg-[#F0ECE1] font-mono text-[11px] uppercase">
                      <tr>
                        <th className="px-4 py-3 font-extrabold">Round</th>
                        <th className="px-4 py-3 font-extrabold">Category</th>
                        <th className="px-4 py-3 font-extrabold">Severity</th>
                        <th className="px-4 py-3 font-extrabold">Expected &rarr; Heard</th>
                        <th className="px-4 py-3 font-extrabold">Time</th>
                        <th className="px-4 py-3 font-extrabold">Explanation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-2 divide-[#F0ECE1] text-[#0F0F12]">
                      {allErrors.map((e) => (
                        <tr key={e.key} className="hover:bg-[#F6F4EC]">
                          <td className="px-4 py-3 font-mono font-bold">R{e.round}</td>
                          <td className="px-4 py-3 font-mono text-[11px] font-bold">
                            {e.category || e.type}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border border-[#0F0F12] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                                e.is_harmless_candidate
                                  ? "bg-[#FEF3C7] text-[#92400E]"
                                  : "bg-[#D4143D] text-white"
                              }`}
                            >
                              {e.is_harmless_candidate ? "harmless?" : e.severity || "warning"}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] font-semibold">
                            {e.expected || "∅"} &rarr; {e.heard || "∅"}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px]">
                            {typeof e.at_seconds === "number" && Number.isFinite(e.at_seconds) ? (
                              <button
                                type="button"
                                onClick={() => handleJumpToAudio(e.round, e.at_seconds as number)}
                                className="whitespace-nowrap rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#CCFF00] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                                title="Jump to Round audio at this timestamp"
                              >
                                @ {e.at_seconds}s &rarr;
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-4 py-3 text-[#52525B]">
                            {e.explanation || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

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

          {activeTab === "status" && (
            <StatusPanel
              status={statusData}
              loading={statusLoading}
              error={statusError}
              accessMode={accessMode}
              onRefresh={() => void refreshStatus()}
              onDismissError={() => setStatusError(null)}
              onPruneCache={handlePruneCache}
            />
          )}
        </main>
      </div>
    </div>
  );
}

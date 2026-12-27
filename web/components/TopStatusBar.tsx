"use client";

import { useState } from "react";
import type { SystemStatusResponse } from "@/lib/api";

export const FEATURED_PRESETS = [
  {
    caseId: "te_codemix_roman",
    label: "Telugu 7:15 AM Drop",
    dot: "bg-[#D4143D]",
  },
  {
    caseId: "od_codemix_native",
    label: "Odia False WER",
    dot: "bg-[#D97706]",
  },
  {
    caseId: "hi_codemix_native",
    label: "अ Hindi Code-Mix",
    dot: "bg-[#059669]",
  },
];

interface TopStatusBarProps {
  workspaceTitle: string;
  statusData: SystemStatusResponse | null;
  statusError: string | null;
  cachedHit: boolean | null;
  accessMode: "demo" | "reviewer";
  tokenInput: string;
  onTokenInputChange: (val: string) => void;
  unlocking: boolean;
  authStatusMsg: string | null;
  authIsError: boolean;
  onUnlockReviewer: () => void;
  onClearToken: () => void;
  onOpenMobileMenu: () => void;
  onSelectFeaturedPreset: (caseId: string) => void;
  activeCaseId: string;
  hideFeaturedPresets?: boolean;
}

export function TopStatusBar({
  workspaceTitle,
  statusData,
  statusError,
  cachedHit,
  accessMode,
  tokenInput,
  onTokenInputChange,
  unlocking,
  authStatusMsg,
  authIsError,
  onUnlockReviewer,
  onClearToken,
  onOpenMobileMenu,
  onSelectFeaturedPreset,
  activeCaseId,
  hideFeaturedPresets = false,
}: TopStatusBarProps) {
  const [authOpen, setAuthOpen] = useState(false);

  const backendHealthy = statusData?.status === "ok";
  const productCount = statusData?.products?.length || 7;

  return (
    <header className="sticky top-0 z-20 border-b-2 border-[#0F0F12] bg-[#F6F4EC]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
        {/* Left: menu button + workspace title + chunky live status badge */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] p-1.5 text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none lg:hidden"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              className="h-4 w-4"
              aria-hidden="true"
            >
              <line x1="4" x2="20" y1="6" y2="6" />
              <line x1="4" x2="20" y1="12" y2="12" />
              <line x1="4" x2="20" y1="18" y2="18" />
            </svg>
          </button>

          <h1 className="truncate text-sm font-extrabold tracking-[-0.02em] text-[#0F0F12] sm:text-base">
            {workspaceTitle}
          </h1>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
            <span
              className={`h-2 w-2 rounded-full ${
                statusError
                  ? "bg-[#D4143D]"
                  : backendHealthy
                    ? "bg-[#059669]"
                    : "bg-[#D97706]"
              }`}
              aria-hidden="true"
            />
            <span>{productCount} SARVAM PRODUCTS &middot; 11 LOCALES</span>
          </span>

          {cachedHit !== null && (
            <span
              className={`hidden shrink-0 items-center gap-1.5 rounded-full border-2 border-[#0F0F12] px-2 py-0.5 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#0F0F12] sm:inline-flex ${
                cachedHit ? "bg-[#FFFFFF] text-[#0F0F12]" : "bg-[#F0ECE1] text-[#0F0F12]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${cachedHit ? "bg-[#059669]" : "bg-[#71717A]"}`}
                aria-hidden="true"
              />
              {cachedHit ? "CACHE HIT · 0 CREDITS" : "LIVE API"}
            </span>
          )}
        </div>

        {/* Right: Bento sticker preset pills + Public Demo button */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!hideFeaturedPresets && (
            <div className="hidden items-center gap-1 xl:flex">
              {FEATURED_PRESETS.map((p) => {
                const selected = activeCaseId === p.caseId;
                return (
                  <button
                    key={p.caseId}
                    type="button"
                    onClick={() => onSelectFeaturedPreset(p.caseId)}
                    className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F0F12] px-2.5 py-0.5 text-[10px] font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${
                      selected
                        ? "bg-[#F0ECE1] ring-2 ring-[#0F0F12] ring-offset-1 ring-offset-[#F6F4EC]"
                        : "bg-[#FFFFFF] hover:bg-[#F0ECE1]"
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${p.dot}`} aria-hidden="true" />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setAuthOpen((v) => !v)}
            aria-expanded={authOpen}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F0F12] px-2.5 py-0.5 text-[10px] font-bold shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${
              accessMode === "reviewer"
                ? "bg-[#0F0F12] text-white"
                : "bg-[#FFFFFF] text-[#0F0F12] hover:bg-[#F0ECE1]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                accessMode === "reviewer" ? "bg-[#CCFF00]" : "bg-[#71717A]"
              }`}
            />
            {accessMode === "reviewer" ? "Reviewer" : "Public Demo"}
          </button>
        </div>
      </div>

      {/* Expandable access control strip */}
      {(authOpen || authStatusMsg) && (
        <div
          className={`border-t-2 border-[#0F0F12] px-4 py-2.5 text-xs sm:px-5 ${
            accessMode === "demo" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#F0ECE1] text-[#0F0F12]"
          }`}
        >
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-extrabold">
                {accessMode === "demo"
                  ? "PUBLIC DEMO — UNVERIFIED DATA"
                  : "PROTECTED REVIEWER MODE (Shared Token · Identity Unverified)"}
              </strong>
              <span className="ml-2 text-[11px] text-[#52525B]">
                {accessMode === "demo"
                  ? "Isolated demo storage only; cannot read, export, or delete reviewer records."
                  : "Token kept in memory only (cleared on refresh)."}
              </span>
              {authStatusMsg && (
                <div
                  role={authIsError ? "alert" : "status"}
                  className={`mt-0.5 text-[11px] font-bold ${
                    authIsError ? "text-[#9F1239]" : "text-[#065F46]"
                  }`}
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
                    onUnlockReviewer();
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => onTokenInputChange(e.target.value)}
                    placeholder="ADMIN_API_TOKEN"
                    aria-label="Reviewer admin token"
                    autoComplete="off"
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-1 font-mono text-xs text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={unlocking}
                    className="rounded-lg border-2 border-[#0F0F12] bg-[#0F0F12] px-3 py-1 text-xs font-bold text-white shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#27272A] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50"
                  >
                    {unlocking ? "Checking..." : "Unlock"}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={onClearToken}
                  className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] px-3 py-1 text-xs font-bold text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]"
                >
                  Clear Token / Lock
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

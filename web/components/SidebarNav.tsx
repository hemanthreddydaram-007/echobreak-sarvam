"use client";

import { useEffect } from "react";

export type TabId =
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

interface NavItem {
  id: TabId;
  label: string;
  icon: React.ReactNode;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Core Lab",
    items: [
      {
        id: "runner",
        label: "Run a Test",
        icon: (
          <Icon>
            <polygon points="6 4 20 12 6 20 6 4" />
          </Icon>
        ),
      },
      {
        id: "suite",
        label: "Multilingual Suite",
        icon: (
          <Icon>
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18" />
            <path d="M12 3a14 14 0 0 1 0 18" />
            <path d="M12 3a14 14 0 0 0 0 18" />
          </Icon>
        ),
      },
    ],
  },
  {
    title: "Verification",
    items: [
      {
        id: "verifier",
        label: "Flakiness Verifier (3×)",
        icon: (
          <Icon>
            <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
            <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
            <path d="M16 16h5v5" />
          </Icon>
        ),
      },
      {
        id: "dictate",
        label: "Dictate A/B",
        icon: (
          <Icon>
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </Icon>
        ),
      },
      {
        id: "compare",
        label: "Model Comparison",
        icon: (
          <Icon>
            <line x1="6" x2="6" y1="20" y2="10" />
            <line x1="12" x2="12" y1="20" y2="4" />
            <line x1="18" x2="18" y1="20" y2="14" />
          </Icon>
        ),
      },
      {
        id: "drift",
        label: "Drift & Audio Analysis",
        icon: (
          <Icon>
            <path d="M2 12h3l2-6 4 12 3-9 2 3h6" />
          </Icon>
        ),
      },
    ],
  },
  {
    title: "Documents",
    items: [
      {
        id: "docai",
        label: "Doc to Voice",
        icon: (
          <Icon>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
            <path d="M14 2v6h6" />
            <path d="M8 13h8" />
            <path d="M8 17h5" />
          </Icon>
        ),
      },
    ],
  },
  {
    title: "System",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: (
          <Icon>
            <rect width="7" height="7" x="3" y="3" rx="1" />
            <rect width="7" height="7" x="14" y="3" rx="1" />
            <rect width="7" height="7" x="14" y="14" rx="1" />
            <rect width="7" height="7" x="3" y="14" rx="1" />
          </Icon>
        ),
      },
      {
        id: "history",
        label: "History & Evals",
        icon: (
          <Icon>
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l3 2" />
          </Icon>
        ),
      },
      {
        id: "status",
        label: "API Status",
        icon: (
          <Icon>
            <path d="M22 12h-4l-3 7-6-14-3 7H2" />
          </Icon>
        ),
      },
    ],
  },
];

interface SidebarNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  accessMode: "demo" | "reviewer";
  testedLocalesCount: number;
  totalLocales: number;
}

function SidebarContent({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  showCollapseControl,
  onAfterSelect,
  accessMode,
  testedLocalesCount,
  totalLocales,
}: {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  showCollapseControl: boolean;
  onAfterSelect?: () => void;
  accessMode: "demo" | "reviewer";
  testedLocalesCount: number;
  totalLocales: number;
}) {
  return (
    <div className="flex h-full flex-col bg-[#FFFFFF] text-[#0F0F12]">
      {/* Brand header */}
      <div
        className={`flex h-16 items-center border-b-2 border-[#0F0F12] bg-[#F0ECE1] ${
          collapsed ? "justify-center px-2" : "justify-between px-3.5"
        }`}
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-[#0F0F12] bg-[#CCFF00] text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M2 12h3l2-6 4 12 3-9 2 3h6" />
            </svg>
          </div>
          {!collapsed && (
            <div className="truncate">
              <div className="text-base font-extrabold leading-tight tracking-[-0.02em] text-[#0F0F12]">
                EchoBreak
              </div>
              <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[#52525B]">
                Audio QA Lab
              </div>
            </div>
          )}
        </div>
        {showCollapseControl && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] p-1 text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
        )}
      </div>

      {/* Groups */}
      <nav
        aria-label="EchoBreak workspace sections"
        className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="mb-1.5 px-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#52525B]">
                {group.title}
              </div>
            )}
            <div className="space-y-1.5">
              {group.items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={() => {
                      onSelectTab(item.id);
                      onAfterSelect?.();
                    }}
                    className={`flex w-full items-center rounded-xl text-xs font-bold tracking-[-0.01em] transition ${
                      collapsed
                        ? "justify-center px-0 py-2.5"
                        : "gap-2.5 px-2.5 py-2 text-left"
                    } ${
                      active
                        ? "border-2 border-[#0F0F12] bg-[#CCFF00] text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]"
                        : "border-2 border-transparent text-[#0F0F12] hover:border-[#0F0F12] hover:bg-[#F0ECE1]"
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer coverage card & expand button */}
      <div className="border-t-2 border-[#0F0F12] bg-[#F0ECE1] p-2.5">
        {showCollapseControl && collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="flex w-full items-center justify-center rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] py-2 text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12] transition hover:bg-[#CCFF00]"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        ) : (
          <div className="rounded-xl border-2 border-[#0F0F12] bg-[#FFFFFF] px-2.5 py-2 shadow-[2px_2px_0px_#0F0F12]">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
              <span>{accessMode === "reviewer" ? "Reviewer" : "Public Demo"}</span>
              <span
                className={`h-2.5 w-2.5 rounded-full border-2 border-[#0F0F12] ${
                  accessMode === "reviewer" ? "bg-[#7C3AED]" : "bg-[#FFB800]"
                }`}
              />
            </div>
            <div className="mt-1 font-mono text-[10px] font-semibold text-[#52525B]">
              {testedLocalesCount}/{totalLocales || 11} locales tested
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SidebarNav({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  accessMode,
  testedLocalesCount,
  totalLocales,
}: SidebarNavProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden border-r-2 border-[#0F0F12] transition-[width] duration-200 lg:block ${
          collapsed ? "w-16" : "w-[220px]"
        }`}
      >
        <SidebarContent
          activeTab={activeTab}
          onSelectTab={onSelectTab}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          showCollapseControl
          accessMode={accessMode}
          testedLocalesCount={testedLocalesCount}
          totalLocales={totalLocales}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[#0F0F12]/55"
          />
          <aside className="relative z-10 h-full w-[250px] max-w-[82vw] border-r-2 border-[#0F0F12] shadow-[6px_0px_0px_#0F0F12]">
            <div className="absolute right-2.5 top-3.5 z-20">
              <button
                type="button"
                aria-label="Close sidebar"
                onClick={onCloseMobile}
                className="rounded-lg border-2 border-[#0F0F12] bg-[#FFFFFF] p-1 text-[#0F0F12] shadow-[2px_2px_0px_#0F0F12]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <SidebarContent
              activeTab={activeTab}
              onSelectTab={onSelectTab}
              collapsed={false}
              onToggleCollapse={onToggleCollapse}
              showCollapseControl={false}
              onAfterSelect={onCloseMobile}
              accessMode={accessMode}
              testedLocalesCount={testedLocalesCount}
              totalLocales={totalLocales}
            />
          </aside>
        </div>
      )}
    </>
  );
}

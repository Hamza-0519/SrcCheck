import { useState, useRef, useEffect } from "react";
import {
  BarChart3,
  CheckCircle2,
  Download,
  Lock,
  Moon,
  Scale,
  Settings2,
  Sun,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { checkHealth } from "../api/client";
import {
  exportFeedbackCsv,
  summarizeFeedback,
  type FeedbackEntry,
} from "../utils/feedbackStore";

interface HeaderProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onResetHome: () => void;
  useMock: boolean;
  onUseMockChange: (next: boolean) => void;
  backendUrl: string;
  onBackendUrlChange: (next: string) => void;
  compareWithGemini: boolean;
  onCompareWithGeminiChange: (next: boolean) => void;
  feedbackEntries: FeedbackEntry[];
  onClearFeedback: () => void;
}

export function Header({
  darkMode,
  onToggleDarkMode,
  onResetHome,
  useMock,
  onUseMockChange,
  backendUrl,
  onBackendUrlChange,
  compareWithGemini,
  onCompareWithGeminiChange,
  feedbackEntries,
  onClearFeedback,
}: HeaderProps) {
  const [openMenu, setOpenMenu] = useState<"connection" | "feedback" | null>(null);
  const [health, setHealth] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const controlsRef = useRef<HTMLDivElement>(null);

  const stats = summarizeFeedback(feedbackEntries);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    if (openMenu) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [openMenu]);

  async function handleTestConnection() {
    setHealth("checking");
    const ok = await checkHealth(backendUrl);
    setHealth(ok ? "ok" : "error");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-stone-300/80 bg-white/95 backdrop-blur-md shadow-[0_1px_2px_rgba(23,22,20,0.04)] dark:border-stone-700/70 dark:bg-[#161412]/95">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3.5">
        {/* Clickable Editorial Wordmark (returns to main landing page) */}
        <button
          type="button"
          onClick={onResetHome}
          className="group flex items-baseline gap-3 text-left transition hover:opacity-85 cursor-pointer"
          title="Return to CiteCheck home"
        >
          <span className="font-serif text-[22px] font-semibold tracking-tight text-[#171614]">
            Cite
            <span className="underline decoration-amber-500 decoration-2 underline-offset-4 transition group-hover:decoration-amber-600">
              Check
            </span>
          </span>
          <span className="hidden text-xs text-stone-600 sm:inline">
            Does your source actually say that?
          </span>
        </button>

        {/* Right Controls: Dark Mode + Session Feedback + Connection Settings */}
        <div className="relative flex items-center gap-2" ref={controlsRef}>
          {/* Theme Toggle Button */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 hover:text-[#171614] cursor-pointer"
            title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {darkMode ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-stone-600" />
            )}
          </button>
          {/* Feedback & CSV Export Pill */}
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === "feedback" ? null : "feedback"))
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-stone-300 hover:bg-stone-50 cursor-pointer"
            title="View session feedback & export CSV"
          >
            <BarChart3 className="h-3.5 w-3.5 text-stone-500" />
            <span className="hidden sm:inline">Feedback</span>
            {stats.total > 0 && (
              <span className="rounded-full bg-[#171614] px-1.5 py-0.2 font-mono text-[10px] text-white">
                {stats.total}
              </span>
            )}
          </button>

          {/* Connection & Demo Settings Pill */}
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === "connection" ? null : "connection"))
            }
            className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-stone-300 hover:bg-stone-50 cursor-pointer"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                useMock
                  ? "bg-amber-500"
                  : health === "error"
                    ? "bg-red-500"
                    : "bg-emerald-600"
              }`}
            />
            <span>{useMock ? "Mock data" : "Private AI"}</span>
            {compareWithGemini && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                <Scale className="h-2.5 w-2.5" />
                Compare
              </span>
            )}
            <Settings2 className="h-3.5 w-3.5 text-stone-400" />
          </button>

          {/* Session Feedback Popover */}
          {openMenu === "feedback" && (
            <div className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-stone-200 bg-white p-4 shadow-lg shadow-stone-900/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  User Session Log
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu(null)}
                  className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
                  aria-label="Close feedback panel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500">
                Tracks 👍/👎 ratings and copied fixes locally so you can export
                real usage metrics for evaluation &amp; pitch.
              </p>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-2.5 text-center">
                  <div className="font-mono text-base font-semibold text-emerald-700">
                    {stats.thumbsUp}
                  </div>
                  <div className="text-[10px] text-stone-500">Helpful 👍</div>
                </div>
                <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-2.5 text-center">
                  <div className="font-mono text-base font-semibold text-red-700">
                    {stats.thumbsDown}
                  </div>
                  <div className="text-[10px] text-stone-500">Issues 👎</div>
                </div>
                <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-2.5 text-center">
                  <div className="font-mono text-base font-semibold text-[#171614]">
                    {stats.fixesUsed}
                  </div>
                  <div className="text-[10px] text-stone-500">Fixes used</div>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportFeedbackCsv(feedbackEntries)}
                  disabled={stats.total === 0}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#171614] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2E2C28] disabled:cursor-not-allowed disabled:bg-stone-300 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={onClearFeedback}
                  disabled={stats.total === 0}
                  className="inline-flex items-center justify-center rounded-lg border border-stone-200 bg-white p-2 text-stone-500 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  title="Clear session log"
                  aria-label="Clear session log"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Connection Settings Popover */}
          {openMenu === "connection" && (
            <div className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-stone-200 bg-white p-4 shadow-lg shadow-stone-900/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Settings &amp; Connection
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu(null)}
                  className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
                  aria-label="Close connection settings"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2.5">
                <div>
                  <p className="text-xs font-medium text-[#171614]">Use mock data</p>
                  <p className="text-[11px] text-stone-500">
                    Test UI without running FastAPI
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={useMock}
                  onClick={() => {
                    onUseMockChange(!useMock);
                    setHealth("idle");
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition cursor-pointer ${
                    useMock
                      ? "bg-[#171614] dark:bg-emerald-600"
                      : "bg-stone-300 dark:bg-stone-700"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white dark:bg-[#FAF9F6] transition ${
                      useMock ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {/* Hidden Demo Toggle: Compare Local AI vs Gemini */}
              <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#171614]">
                    {compareWithGemini ? (
                      <Scale className="h-3.5 w-3.5 text-amber-600" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-emerald-700" />
                    )}
                    Compare with Gemini
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Demo mode: benchmark our private AI side-by-side against Gemini
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={compareWithGemini}
                  onClick={() => onCompareWithGeminiChange(!compareWithGemini)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition cursor-pointer ${
                    compareWithGemini
                      ? "bg-amber-600"
                      : "bg-stone-300 dark:bg-stone-700"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white dark:bg-[#FAF9F6] transition ${
                      compareWithGemini ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {!useMock && (
                <div className="mt-3 space-y-2.5">
                  <label className="block">
                    <span className="text-[11px] font-medium text-stone-600">
                      FastAPI base URL
                    </span>
                    <input
                      type="url"
                      value={backendUrl}
                      onChange={(e) => {
                        onBackendUrlChange(e.target.value);
                        setHealth("idle");
                      }}
                      placeholder="http://localhost:8000"
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#171614] focus:border-[#171614] focus:outline-none"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={health === "checking"}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-[#171614] hover:bg-stone-50 disabled:opacity-60 cursor-pointer"
                    >
                      {health === "checking" ? "Checking…" : "Ping /health"}
                    </button>

                    {health === "ok" && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                      </span>
                    )}
                    {health === "error" && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                        <WifiOff className="h-3.5 w-3.5" /> Unreachable
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

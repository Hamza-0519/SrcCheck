import { useState, useRef, useEffect } from "react";
import { CheckCircle2, Settings2, WifiOff, X } from "lucide-react";
import { checkHealth } from "../api/client";

interface HeaderProps {
  useMock: boolean;
  onUseMockChange: (next: boolean) => void;
  backendUrl: string;
  onBackendUrlChange: (next: string) => void;
}

export function Header({
  useMock,
  onUseMockChange,
  backendUrl,
  onBackendUrlChange,
}: HeaderProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [health, setHealth] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    }
    if (popoverOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [popoverOpen]);

  async function handleTestConnection() {
    setHealth("checking");
    const ok = await checkHealth(backendUrl);
    setHealth(ok ? "ok" : "error");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-[#FAF9F6]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        {/* Editorial Wordmark */}
        <div className="flex items-baseline gap-3">
          <span className="font-serif text-[22px] font-semibold tracking-tight text-[#171614]">
            Cite<span className="underline decoration-amber-500/80 decoration-2 underline-offset-4">Check</span>
          </span>
          <span className="hidden text-xs text-stone-500 sm:inline">
            Does your source actually say that?
          </span>
        </div>

        {/* Quiet Connection Pill + Popover */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setPopoverOpen((prev) => !prev)}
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
            <span>{useMock ? "Mock data" : "Live API"}</span>
            <Settings2 className="h-3.5 w-3.5 text-stone-400" />
          </button>

          {popoverOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-xl border border-stone-200 bg-white p-4 shadow-lg shadow-stone-900/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Backend Connection
                </span>
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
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
                    useMock ? "bg-[#171614]" : "bg-stone-300"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                      useMock ? "translate-x-4.5" : "translate-x-1"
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

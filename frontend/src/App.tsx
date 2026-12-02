import { useState } from "react";
import { BookOpenCheck, CheckCircle2, Play, Server, WifiOff } from "lucide-react";
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_USE_MOCK,
  checkHealth,
  checkText,
} from "./api/client";
import { SAMPLE_INPUT_TEXT } from "./data/mockData";
import type { CheckResponse } from "./types/api";

export default function App() {
  const [useMock, setUseMock] = useState(DEFAULT_USE_MOCK);
  const [backendUrl, setBackendUrl] = useState(DEFAULT_BACKEND_URL);
  const [healthStatus, setHealthStatus] = useState<"idle" | "ok" | "error">("idle");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<CheckResponse | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>("");

  async function handleHealthCheck() {
    const ok = await checkHealth(backendUrl);
    setHealthStatus(ok ? "ok" : "error");
  }

  async function handleSmokeTest() {
    setLoading(true);
    setError(null);
    try {
      const result = await checkText(
        { text: SAMPLE_INPUT_TEXT, judge: "llm", find_fixes: true },
        { useMock, backendUrl }
      );
      setResponse(result.data);
      setSourceLabel(result.source);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error occurred.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <BookOpenCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                Does Your Source Actually Say That?
              </h1>
              <p className="text-xs text-slate-500">
                Verify citations against real papers &amp; get honest fixes
              </p>
            </div>
          </div>

          {/* Connection Controls */}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useMock}
                onChange={(e) => {
                  setUseMock(e.target.checked);
                  setHealthStatus("idle");
                }}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="font-medium text-slate-700">Mock Mode</span>
            </label>

            {!useMock && (
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={backendUrl}
                  onChange={(e) => {
                    setBackendUrl(e.target.value);
                    setHealthStatus("idle");
                  }}
                  placeholder="http://localhost:8000"
                  className="w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleHealthCheck}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Server className="h-3.5 w-3.5" />
                  Test
                </button>
                {healthStatus === "ok" && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> OK
                  </span>
                )}
                {healthStatus === "error" && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                    <WifiOff className="h-3.5 w-3.5" /> Offline
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content (Part 1 Skeleton) */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                Part 1 — App Skeleton
              </span>
              <h2 className="mt-2 text-xl font-semibold text-slate-900">
                Frontend &amp; API Contract Smoke Test
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Click below to verify that the TypeScript client loads the Section 5.6
                citation check payload cleanly ({useMock ? "Mock Mode" : backendUrl}).
              </p>
            </div>

            <button
              type="button"
              onClick={handleSmokeTest}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
            >
              <Play className="h-4 w-4" />
              {loading ? "Checking..." : "Run Sample Check"}
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          )}

          {response && (
            <div className="mt-6 space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                Loaded <strong>{response.summary.total}</strong> cited sentences from{" "}
                <code className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs">
                  {sourceLabel}
                </code>{" "}
                (Document ID:{" "}
                <code className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs">
                  {response.document_id}
                </code>
                , Fixes found: <strong>{response.summary.fixes_found}</strong>).
              </div>

              <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <summary className="cursor-pointer text-sm font-medium text-slate-700">
                  Preview raw response JSON (debug)
                </summary>
                <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-slate-900 p-4 text-xs text-slate-100">
                  {JSON.stringify(response, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </div>
      </main>

      {/* Footer Disclaimer */}
      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="mx-auto max-w-6xl px-6 text-center text-xs text-slate-500">
          This tool helps you check citations. It can make mistakes; always read the
          source yourself before citing it.
        </div>
      </footer>
    </div>
  );
}

import { useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_USE_MOCK,
  checkFile,
  checkText,
} from "./api/client";
import { Header } from "./components/Header";
import { InputPanel, type InputTab } from "./components/InputPanel";
import { SummaryBar, type VerdictFilter } from "./components/SummaryBar";
import { VERDICT_META } from "./utils/verdictMeta";
import type { CheckResponse, JudgeMode } from "./types/api";

const LOADING_STEPS = [
  "Extracting cited sentences…",
  "Looking up papers…",
  "Judging claims against evidence…",
  "Searching for better sources…",
];

export default function App() {
  const [useMock, setUseMock] = useState(DEFAULT_USE_MOCK);
  const [backendUrl, setBackendUrl] = useState(DEFAULT_BACKEND_URL);

  // Input state
  const [activeTab, setActiveTab] = useState<InputTab>("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [judge, setJudge] = useState<JudgeMode>("llm");
  const [findFixes, setFindFixes] = useState(true);
  const [inputCollapsed, setInputCollapsed] = useState(false);

  // Result state
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<CheckResponse | null>(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [activeFilter, setActiveFilter] = useState<VerdictFilter>("ALL");

  async function handleRunCheck() {
    setLoading(true);
    setError(null);
    setActiveFilter("ALL");

    let stepIndex = 0;
    setLoadingStep(LOADING_STEPS[0]);
    const timer = window.setInterval(() => {
      stepIndex = Math.min(stepIndex + 1, LOADING_STEPS.length - 1);
      setLoadingStep(LOADING_STEPS[stepIndex]);
    }, 1200);

    try {
      const config = { useMock, backendUrl };
      const outcome =
        activeTab === "upload" && file
          ? await checkFile(file, judge, findFixes, config)
          : await checkText({ text, judge, find_fixes: findFixes }, config);

      setResponse(outcome.data);
      setSourceLabel(outcome.source);
      setInputCollapsed(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while checking citations. Please try again."
      );
    } finally {
      window.clearInterval(timer);
      setLoading(false);
      setLoadingStep("");
    }
  }

  const filteredResults =
    response?.results.filter((item) =>
      activeFilter === "ALL" ? true : item.verdict.label === activeFilter
    ) ?? [];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#171614]">
      <Header
        useMock={useMock}
        onUseMockChange={setUseMock}
        backendUrl={backendUrl}
        onBackendUrlChange={setBackendUrl}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 space-y-6">
        {/* Editorial Intro (shown before results so workspace stays uncluttered) */}
        {!response && (
          <div className="max-w-2xl pt-2 pb-1">
            <h1 className="font-serif text-3xl font-medium tracking-tight text-[#171614] sm:text-4xl">
              Check if your cited sources actually back your claims.
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-stone-600 sm:text-base">
              Paste your draft or upload a document. We match each citation to the real
              paper, quote the relevant evidence, explain mismatches, and suggest honest
              rewords or verified supporting papers.
            </p>
          </div>
        )}

        {/* Input Section (collapsible once results exist) */}
        {response && inputCollapsed ? (
          <div className="flex items-center justify-between rounded-xl border border-stone-200/90 bg-white px-5 py-3">
            <div className="text-xs text-stone-600">
              Checking{" "}
              <span className="font-medium text-[#171614]">
                {activeTab === "upload" && file ? file.name : "pasted assignment"}
              </span>{" "}
              · Judge:{" "}
              <span className="font-mono font-medium uppercase text-[#171614]">
                {judge}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInputCollapsed(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#171614] hover:bg-stone-100 cursor-pointer"
            >
              <span>Edit input</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {response && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setInputCollapsed(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-[#171614] cursor-pointer"
                >
                  <span>Collapse editor</span>
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <InputPanel
              text={text}
              onTextChange={setText}
              file={file}
              onFileChange={setFile}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              judge={judge}
              onJudgeChange={setJudge}
              findFixes={findFixes}
              onFindFixesChange={setFindFixes}
              loading={loading}
              loadingStep={loadingStep}
              onSubmit={handleRunCheck}
            />
          </div>
        )}

        {/* Friendly Error Banner */}
        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/90 px-4 py-3.5 text-sm text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-medium">Could not complete citation check</p>
              <p className="mt-0.5 text-xs text-red-800/90">{error}</p>
            </div>
          </div>
        )}

        {/* Results: Summary Bar + Compact Preview List (Part 3 expands this into Document View + Detail Panel) */}
        {response && (
          <div className="space-y-4">
            <SummaryBar
              summary={response.summary}
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              sourceLabel={sourceLabel}
            />

            <section className="rounded-xl border border-stone-200/90 bg-white">
              <div className="flex items-center justify-between border-b border-stone-200/80 px-5 py-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Cited sentences ({filteredResults.length})
                </h3>
                <span className="text-[11px] text-stone-400">
                  Document view &amp; detail panel coming in Part 3
                </span>
              </div>

              {filteredResults.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-stone-500">
                  No citations match this verdict filter.
                </div>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {filteredResults.map((item) => {
                    const meta = VERDICT_META[item.verdict.label];
                    return (
                      <li
                        key={item.cited_sentence.sentence_id}
                        className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="space-y-1">
                          <p className="text-sm leading-relaxed text-[#171614]">
                            {item.cited_sentence.sentence}
                          </p>
                          <p className="text-xs text-stone-500">
                            {item.paper_match.paper?.title ?? "Source not matched"}
                            {item.paper_match.paper?.year
                              ? ` (${item.paper_match.paper.year})`
                              : ""}
                          </p>
                        </div>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border px-2.5 py-1 text-[11px] font-medium ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotColor}`} />
                          {meta.shortTitle}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Ethics & Accuracy Disclaimer */}
      <footer className="border-t border-stone-200/80 bg-[#FAF9F6] py-5">
        <div className="mx-auto max-w-6xl px-6 text-center text-xs text-stone-500">
          This tool helps you check citations. It can make mistakes; always read the
          source yourself before citing it.
        </div>
      </footer>
    </div>
  );
}

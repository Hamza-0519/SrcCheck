import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_USE_MOCK,
  checkFile,
  checkText,
  requestFix,
} from "./api/client";
import { REAL_SAMPLE_INPUT_TEXT, SAMPLE_INPUT_TEXT } from "./data/mockData";
import { DetailPanel } from "./components/DetailPanel";
import { DocumentView } from "./components/DocumentView";
import { Header } from "./components/Header";
import { InputPanel, type InputTab } from "./components/InputPanel";
import {
  MascotChat,
  type ExternalAskTrigger,
} from "./components/MascotChat";
import { SummaryBar, type VerdictFilter } from "./components/SummaryBar";
import {
  buildRevisedDocumentText,
  createSourceSwapFix,
  type AppliedFix,
} from "./utils/applyFixes";
import {
  getVoteForTarget,
  loadFeedbackEntries,
  recordFeedback,
  saveFeedbackEntries,
  type FeedbackEntry,
  type FeedbackTargetType,
  type FeedbackVote,
} from "./utils/feedbackStore";
import type { ReferenceStyle } from "./utils/formatReference";
import { isFlaggedResult } from "./utils/verdictMeta";
import type {
  CheckResponse,
  CheckResultItem,
  JudgeMode,
  Paper,
} from "./types/api";

const LOADING_STEPS = [
  "Extracting citations & references…",
  "Reading abstracts & full-text PDFs…",
  "Verifying claims with Private AI…",
  "Finding verified alternative sources…",
];

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      const saved = window.localStorage.getItem("citecheck_theme");
      if (saved === "dark") return true;
      if (saved === "light") return false;
      return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    try {
      window.localStorage.setItem("citecheck_theme", darkMode ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const [useMock, setUseMock] = useState(DEFAULT_USE_MOCK);
  const [backendUrl, setBackendUrl] = useState(DEFAULT_BACKEND_URL);

  // Input state
  const [activeTab, setActiveTab] = useState<InputTab>("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [compareWithGemini, setCompareWithGemini] = useState(false);
  const [findFixes, setFindFixes] = useState(true);
  const [inputCollapsed, setInputCollapsed] = useState(false);

  const judge: JudgeMode = compareWithGemini ? "both" : "nli";

  // Result state
  const [loading, setLoading] = useState(false);
  const [loadingStepIndex, setLoadingStepIndex] = useState(0);
  const [loadingStep, setLoadingStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<CheckResponse | null>(null);
  const [checkedJudge, setCheckedJudge] = useState<JudgeMode>("nli");
  const [checkedText, setCheckedText] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [activeFilter, setActiveFilter] = useState<VerdictFilter>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [fixError, setFixError] = useState<{
    sentenceId: string;
    message: string;
  } | null>(null);
  const [appliedFixes, setAppliedFixes] = useState<Record<string, AppliedFix>>(
    {}
  );
  const [externalAskTrigger, setExternalAskTrigger] =
    useState<ExternalAskTrigger | null>(null);
  const [dismissBubbleSignal, setDismissBubbleSignal] = useState(0);

  // Feedback log (persisted in localStorage for user-testing sessions & CSV export)
  const [feedbackEntries, setFeedbackEntries] = useState<FeedbackEntry[]>(() =>
    loadFeedbackEntries()
  );

  async function handleRunCheck(overrideText?: string) {
    const isOverride = typeof overrideText === "string";
    const textToUse = isOverride ? overrideText : text;
    const useUpload = !isOverride && activeTab === "upload" && file !== null;

    setLoading(true);
    setError(null);
    setActiveFilter("ALL");

    let stepIndex = 0;
    setLoadingStepIndex(0);
    setLoadingStep(LOADING_STEPS[0]);
    const timer = window.setInterval(() => {
      stepIndex = Math.min(stepIndex + 1, LOADING_STEPS.length - 1);
      setLoadingStepIndex(stepIndex);
      setLoadingStep(LOADING_STEPS[stepIndex]);
    }, 1250);

    try {
      const config = { useMock, backendUrl };
      const outcome = useUpload && file
        ? await checkFile(file, judge, findFixes, config)
        : await checkText(
            { text: textToUse, judge, find_fixes: findFixes },
            config
          );

      setResponse(outcome.data);
      setCheckedJudge(judge);
      setCheckedText(useUpload ? "" : textToUse);
      setSourceLabel(outcome.source);
      setAppliedFixes({});
      setFixError(null);
      setInputCollapsed(true);

      // Auto-select the first flagged citation (or first citation overall)
      const firstFlagged = outcome.data.results.find((r) => isFlaggedResult(r));
      const initial = firstFlagged ?? outcome.data.results[0] ?? null;
      setSelectedId(initial ? initial.cited_sentence.sentence_id : null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while checking citations. Please try again."
      );
    } finally {
      window.clearInterval(timer);
      setLoading(false);
      setLoadingStepIndex(0);
      setLoadingStep("");
    }
  }

  function handleRunSampleFromHero() {
    if (loading) return;
    const sample = useMock ? SAMPLE_INPUT_TEXT : REAL_SAMPLE_INPUT_TEXT;
    setActiveTab("paste");
    setText(sample);
    void handleRunCheck(sample);
  }

  function handleFilterChange(nextFilter: VerdictFilter) {
    setActiveFilter(nextFilter);
    if (!response) return;
    if (nextFilter === "ALL") return;

    const currentMatches = response.results.some(
      (r) =>
        r.cited_sentence.sentence_id === selectedId &&
        r.verdict.label === nextFilter
    );
    if (!currentMatches) {
      const firstMatch = response.results.find(
        (r) => r.verdict.label === nextFilter
      );
      if (firstMatch) {
        setSelectedId(firstMatch.cited_sentence.sentence_id);
      }
    }
  }

  const results = response?.results ?? [];

  const selectedIndex = useMemo(() => {
    if (!selectedId) return -1;
    return results.findIndex((r) => r.cited_sentence.sentence_id === selectedId);
  }, [results, selectedId]);

  const selectedItem = selectedIndex >= 0 ? results[selectedIndex] : null;

  function handlePrevCitation() {
    if (selectedIndex > 0) {
      setSelectedId(results[selectedIndex - 1].cited_sentence.sentence_id);
    }
  }

  function handleNextCitation() {
    if (selectedIndex >= 0 && selectedIndex < results.length - 1) {
      setSelectedId(results[selectedIndex + 1].cited_sentence.sentence_id);
    }
  }

  async function handleRequestFix(sentenceId: string) {
    if (!response) return;
    const target = response.results.find(
      (r) => r.cited_sentence.sentence_id === sentenceId
    );
    if (!target) return;

    setFixingId(sentenceId);
    setFixError(null);
    try {
      const fixSuggestion = await requestFix(
        target.cited_sentence,
        target.verdict,
        { useMock, backendUrl }
      );
      setResponse((prev) => {
        if (!prev) return prev;
        const updatedResults = prev.results.map((r) =>
          r.cited_sentence.sentence_id === sentenceId
            ? { ...r, fix: fixSuggestion }
            : r
        );
        const fixesFound = updatedResults.filter(
          (r) => r.fix?.status === "found"
        ).length;
        return {
          ...prev,
          summary: { ...prev.summary, fixes_found: fixesFound },
          results: updatedResults,
        };
      });
    } catch (err) {
      setFixError({
        sentenceId,
        message:
          err instanceof Error
            ? err.message
            : "Could not fetch alternative sources. Please try again.",
      });
    } finally {
      setFixingId(null);
    }
  }

  function handleFeedback(
    targetType: FeedbackTargetType,
    targetKey: string,
    targetLabel: string,
    vote: FeedbackVote,
    targetItem: CheckResultItem | null = selectedItem
  ) {
    if (!response || !targetItem) return;
    setFeedbackEntries((prev) =>
      recordFeedback(prev, {
        document_id: response.document_id,
        sentence_id: targetItem.cited_sentence.sentence_id,
        target_type: targetType,
        target_key: targetKey,
        target_label: targetLabel,
        vote,
        verdict_label: targetItem.verdict.label,
        judge: checkedJudge,
      })
    );
  }

  function handleGetVote(targetKey: string): "up" | "down" | null {
    if (!response) return null;
    return getVoteForTarget(feedbackEntries, response.document_id, targetKey);
  }

  function handleClearFeedback() {
    saveFeedbackEntries([]);
    setFeedbackEntries([]);
  }

  function handleApplyReword(item: CheckResultItem) {
    if (!item.verdict.reworded_sentence) return;
    const sid = item.cited_sentence.sentence_id;
    setAppliedFixes((prev) => ({
      ...prev,
      [sid]: {
        sentenceId: sid,
        type: "reword",
        originalSentence: item.cited_sentence.sentence,
        updatedSentence: item.verdict.reworded_sentence!,
      },
    }));
    handleFeedback(
      "reword_applied",
      `reword_applied:${sid}`,
      `Applied reword (${item.cited_sentence.citation_marker})`,
      "used",
      item
    );
  }

  function handleApplySource(
    item: CheckResultItem,
    paper: Paper,
    refStyle: ReferenceStyle,
    ieeeIndex: number
  ) {
    const sid = item.cited_sentence.sentence_id;
    const fix = createSourceSwapFix(item, paper, refStyle, ieeeIndex);
    setAppliedFixes((prev) => ({ ...prev, [sid]: fix }));
    handleFeedback(
      "source_swapped",
      `source_swapped:${sid}`,
      `Swapped to ${paper.title} (${refStyle})`,
      "used",
      item
    );
  }

  function handleUndoFix(sentenceId: string) {
    setAppliedFixes((prev) => {
      const next = { ...prev };
      delete next[sentenceId];
      return next;
    });
  }

  function handleResetHome() {
    setResponse(null);
    setInputCollapsed(false);
    setError(null);
    setFixError(null);
    setSelectedId(null);
    setAppliedFixes({});
    setActiveFilter("ALL");
    setCheckedText("");
    setSourceLabel("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleAskCitoFromDetail(item: CheckResultItem) {
    setSelectedId(item.cited_sentence.sentence_id);
    const prompt =
      item.verdict.label === "SUPPORTS"
        ? "What exact evidence backs my sentence and are there any caveats?"
        : item.verdict.label === "CANT_TELL"
          ? "Why couldn't CiteCheck verify this citation and what should I check manually?"
          : "Why was this citation flagged and how should I fix it?";
    setExternalAskTrigger({ id: Date.now(), prompt });
  }

  async function handleCopyRevisedDraft() {
    const revised = buildRevisedDocumentText(checkedText, results, appliedFixes);
    try {
      await navigator.clipboard.writeText(revised);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = revised;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
  }

  const flaggedCount = useMemo(
    () => results.filter((r) => isFlaggedResult(r)).length,
    [results]
  );

  const fullTextCount = useMemo(
    () => results.filter((r) => r.paper_match.paper?.full_text_available).length,
    [results]
  );

  return (
    <div className="min-h-screen flex flex-col text-[#171614] dark:text-[#F3EFE7]">
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onResetHome={handleResetHome}
        useMock={useMock}
        onUseMockChange={setUseMock}
        backendUrl={backendUrl}
        onBackendUrlChange={setBackendUrl}
        compareWithGemini={compareWithGemini}
        onCompareWithGeminiChange={setCompareWithGemini}
        feedbackEntries={feedbackEntries}
        onClearFeedback={handleClearFeedback}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-6 pb-28 sm:px-6 space-y-5">
        {/* Editorial Hero + Live Specimen Preview (shown before first run) */}
        {!response && (
          <div className="grid gap-6 pt-1 pb-1 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-stone-300/80 bg-white/90 px-3 py-1 text-[11px] font-medium text-stone-600 shadow-2xs">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                100% Private Local AI · Coaching, not policing
              </div>

              <h1 className="mt-3.5 font-serif text-3xl font-medium leading-[1.15] tracking-tight text-[#171614] sm:text-[40px]">
                Check if your cited sources actually say what you claim.
              </h1>

              <p className="mt-3 max-w-xl text-sm leading-relaxed text-stone-600 sm:text-[15px]">
                Paste an assignment or upload a draft. We match every citation to its
                published paper, quote the exact evidence, explain overstatements or
                contradictions, and help you fix weak citations honestly.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRunSampleFromHero}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#171614] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-[#2E2C28] disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>Try live sample essay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <span className="text-xs text-stone-500">
                  1-click demo with real published papers
                </span>
              </div>
            </div>

            {/* Annotated Editorial Specimen */}
            <div className="lg:col-span-5">
              <div className="paper-card rounded-xl p-4 text-xs">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  <span>How it works</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-red-800 border border-red-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
                    Contradicts
                  </span>
                </div>

                <p className="mt-2.5 font-serif text-[14.5px] leading-relaxed text-[#171614]">
                  “
                  <span className="rounded bg-red-100/80 px-1 py-0.5 border-b-2 border-red-500">
                    Social media use increases anxiety among teenagers (Lee, 2021).
                  </span>
                  ”
                </p>

                <div className="mt-3 flex items-start gap-2 rounded-lg bg-[#FAF9F6] border border-stone-200/80 px-3 py-2 text-[11.5px] text-stone-600">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    Lee (2021) found <em>no significant link</em>. Get an honest{" "}
                    <strong className="text-[#171614]">reword</strong> or a verified{" "}
                    <strong className="text-[#171614]">2022 paper</strong> that supports
                    your sentence.
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Input Section (hidden when collapsed; Edit assignment lives cleanly inside SummaryBar) */}
        {(!response || !inputCollapsed) && (
          <div className="space-y-2">
            {response && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setInputCollapsed(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-[#171614] cursor-pointer"
                >
                  <span>Back to results</span>
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <InputPanel
              useMock={useMock}
              text={text}
              onTextChange={setText}
              file={file}
              onFileChange={setFile}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              compareWithGemini={compareWithGemini}
              onExitCompare={() => setCompareWithGemini(false)}
              findFixes={findFixes}
              onFindFixesChange={setFindFixes}
              loading={loading}
              loadingStep={loadingStep}
              loadingStepIndex={loadingStepIndex}
              onSubmit={() => void handleRunCheck()}
            />
          </div>
        )}

        {/* Friendly Error Banner */}
        {error && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50/90 px-4 py-3.5 text-sm text-red-900">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <p className="font-medium">Could not complete citation check</p>
                <p className="mt-0.5 text-xs text-red-800/90">{error}</p>
                {!useMock && (
                  <p className="mt-1 text-[11px] text-red-800/75">
                    Make sure FastAPI is running at{" "}
                    <code className="font-mono">{backendUrl}</code> (
                    <code className="font-mono">uvicorn backend.api:app --reload</code>
                    ), or switch to Mock Mode.
                  </p>
                )}
              </div>
            </div>
            {!useMock && (
              <button
                type="button"
                onClick={() => {
                  setUseMock(true);
                  setError(null);
                }}
                className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-50 cursor-pointer"
              >
                Switch to Mock Mode
              </button>
            )}
          </div>
        )}

        {/* Results Workspace: Summary Bar + Split-Screen Document View & Detail Inspector */}
        {response && (
          <div className="space-y-5">
            {results.length === 0 ? (
              <div className="paper-card rounded-xl px-6 py-12 text-center space-y-3">
                <BookOpen className="mx-auto h-7 w-7 text-stone-400" />
                <h2 className="font-serif text-xl font-medium text-[#171614]">
                  No citations detected in this draft
                </h2>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-stone-500">
                  Make sure your essay contains in-text citations such as APA{" "}
                  <span className="font-mono text-stone-700">(Lee, 2021)</span> or
                  IEEE <span className="font-mono text-stone-700">[1]</span> along
                  with a <span className="font-medium text-stone-700">References</span>{" "}
                  list.
                </p>
                <button
                  type="button"
                  onClick={() => setInputCollapsed(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#171614] px-4 py-2 text-xs font-medium text-white hover:bg-[#2E2C28] cursor-pointer"
                >
                  Edit assignment
                </button>
              </div>
            ) : (
              <>
                <SummaryBar
                  summary={response.summary}
                  flaggedCount={flaggedCount}
                  fullTextCount={fullTextCount}
                  activeFilter={activeFilter}
                  onFilterChange={handleFilterChange}
                  sourceLabel={sourceLabel}
                  useMock={useMock}
                  judgeMode={checkedJudge}
                  appliedFixesCount={Object.keys(appliedFixes).length}
                  draftLabel={
                    activeTab === "upload" && file ? file.name : "pasted draft"
                  }
                  onEditAssignment={
                    inputCollapsed ? () => setInputCollapsed(false) : undefined
                  }
                  onNewCheck={handleResetHome}
                />

                <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
                  <div className="lg:col-span-7">
                    <DocumentView
                      rawText={checkedText}
                      results={results}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                      activeFilter={activeFilter}
                      appliedFixes={appliedFixes}
                    />
                  </div>

                  <div className="lg:col-span-5">
                    <DetailPanel
                      item={selectedItem}
                      judgeMode={checkedJudge}
                      currentIndex={selectedIndex}
                      totalCount={results.length}
                      onPrev={handlePrevCitation}
                      onNext={handleNextCitation}
                      fixingId={fixingId}
                      fixError={
                        selectedItem &&
                        fixError?.sentenceId ===
                          selectedItem.cited_sentence.sentence_id
                          ? fixError.message
                          : null
                      }
                      onRequestFix={handleRequestFix}
                      appliedFix={
                        selectedItem
                          ? (appliedFixes[selectedItem.cited_sentence.sentence_id] ??
                            null)
                          : null
                      }
                      onApplyReword={handleApplyReword}
                      onApplySource={handleApplySource}
                      onUndoFix={handleUndoFix}
                      onAskCito={handleAskCitoFromDetail}
                      onInteractFixPanel={() =>
                        setDismissBubbleSignal((n) => n + 1)
                      }
                      getVote={handleGetVote}
                      onFeedback={handleFeedback}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Interactive Grounded Mascot Citation Copilot */}
      <MascotChat
        documentId={response?.document_id ?? null}
        loading={loading}
        loadingStep={loadingStep}
        results={results}
        selectedItem={selectedItem}
        appliedFixes={appliedFixes}
        onSelectCitation={setSelectedId}
        onApplyReword={handleApplyReword}
        onApplySource={handleApplySource}
        onCopyRevisedDraft={handleCopyRevisedDraft}
        externalAskTrigger={externalAskTrigger}
        dismissBubbleSignal={dismissBubbleSignal}
        useMock={useMock}
        backendUrl={backendUrl}
      />

      {/* Ethics & Accuracy Disclaimer */}
      <footer className="border-t border-stone-300/80 bg-white/85 py-5 dark:border-stone-800 dark:bg-[#161412]/90">
        <div className="mx-auto max-w-6xl px-6 text-center text-xs text-stone-500">
          This tool helps you check citations. It can make mistakes; always read the
          source yourself before citing it.
        </div>
      </footer>
    </div>
  );
}

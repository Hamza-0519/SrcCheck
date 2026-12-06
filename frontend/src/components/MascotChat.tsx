import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Bell,
  BellOff,
  BookCheck,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Loader2,
  Lock,
  PenLine,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { sendChatMessage } from "../api/client";
import type {
  ChatContext,
  ChatMessage,
  CheckResultItem,
  Paper,
} from "../types/api";
import type { AppliedFix } from "../utils/applyFixes";
import type { ReferenceStyle } from "../utils/formatReference";
import { isFlaggedResult, VERDICT_META } from "../utils/verdictMeta";
import { CitoMascotSvg, type MascotMood } from "./CitoMascotSvg";

export interface ExternalAskTrigger {
  id: number;
  prompt: string;
}

interface MascotChatProps {
  documentId: string | null;
  loading: boolean;
  loadingStep: string;
  results: CheckResultItem[];
  selectedItem: CheckResultItem | null;
  appliedFixes: Record<string, AppliedFix>;
  onSelectCitation: (sentenceId: string) => void;
  onApplyReword: (item: CheckResultItem) => void;
  onApplySource: (
    item: CheckResultItem,
    paper: Paper,
    refStyle: ReferenceStyle,
    ieeeIndex: number
  ) => void;
  onCopyRevisedDraft: () => void;
  externalAskTrigger: ExternalAskTrigger | null;
  dismissBubbleSignal?: number;
  useMock: boolean;
  backendUrl: string;
}

interface UiChatMessage extends ChatMessage {
  id: string;
  modelUsed?: "local_lora" | "llm" | "fallback";
  grounded?: boolean;
  citationId?: string | null;
}

type BubbleMode =
  | "welcome"
  | "post_check"
  | "fix_celebration"
  | "citation_tip"
  | "poke";

const SCHOLARLY_QUIPS = [
  "Correlation ≠ causation — watch out for words like 'proves' or 'causes'!",
  "Always peek at the sample size before claiming an effect applies to everyone.",
  "A null result is still a real finding — cite it honestly instead of flipping it!",
  "Abstracts skip nuance. Whenever a full-text PDF is open access, I read inside it.",
  "Never cite a paper you haven't checked — I'll quote the exact passage for you.",
];

function shortPaperTag(paper: Paper): string {
  const firstAuthor = paper.authors?.[0]?.trim() || "Verified paper";
  const surname = firstAuthor.includes(",")
    ? firstAuthor.split(",")[0].trim()
    : firstAuthor.split(/\s+/).slice(-1)[0] || firstAuthor;
  return paper.year ? `${surname} (${paper.year})` : surname;
}

function getIeeeIndex(item: CheckResultItem): number {
  const match = item.cited_sentence.citation_marker.match(/\[(\d+)\]/);
  return match ? Number(match[1]) : 1;
}

function getDefaultRefStyle(item: CheckResultItem): ReferenceStyle {
  return /^\[.+\]$/.test(item.cited_sentence.citation_marker.trim())
    ? "IEEE"
    : "APA";
}

function deriveMood(
  loading: boolean,
  celebratePulse: boolean,
  item: CheckResultItem | null,
  isFixed: boolean
): MascotMood {
  if (loading) return "reading";
  if (celebratePulse) return "celebrate";
  if (!item) return "idle";
  if (isFixed) return "celebrate";
  switch (item.verdict.label) {
    case "SUPPORTS":
      return "happy";
    case "OVERSTATES":
    case "CANT_TELL":
      return "thinking";
    case "CONTRADICTS":
    case "NOT_MENTIONED":
      return "concerned";
    default:
      return "idle";
  }
}

function buildChatContext(item: CheckResultItem | null): ChatContext | null {
  if (!item) return null;
  const paper = item.paper_match.paper;
  const evidenceQuotes = [
    ...(item.verdict.evidence_quote ? [item.verdict.evidence_quote] : []),
    ...item.evidence.evidence
      .map((e) => e.text)
      .filter((t) => t !== item.verdict.evidence_quote),
  ].slice(0, 3);

  return {
    sentence: item.cited_sentence.sentence,
    citation_marker: item.cited_sentence.citation_marker,
    verdict_label: item.verdict.label,
    explanation: item.verdict.explanation,
    paper_title: paper?.title ?? null,
    paper_authors: paper?.authors ?? [],
    paper_year: paper?.year ?? null,
    evidence_quotes: evidenceQuotes,
    abstract: paper?.abstract ?? null,
    alternative_sources: (item.fix?.alternative_sources ?? []).map((alt) => ({
      title: alt.paper.title,
      year: alt.paper.year,
      evidence_quote: alt.evidence_quote,
    })),
  };
}

function getStarterPrompts(item: CheckResultItem | null): string[] {
  if (!item) {
    return [
      "Correlation vs causation wording tips",
      "APA 7th vs IEEE quick guide",
      "How does CiteCheck verify citations?",
    ];
  }
  switch (item.verdict.label) {
    case "SUPPORTS":
      return [
        "What exact evidence backs my sentence?",
        "Any caveats I should keep in mind?",
        "How do I format this in APA 7th?",
      ];
    case "CANT_TELL":
      return [
        "Why couldn't CiteCheck verify this?",
        "What did the available abstract say?",
        "How should I check this paper manually?",
      ];
    default:
      return [
        "Why was this citation flagged?",
        "What did this paper actually find?",
        "How should I phrase this honestly?",
      ];
  }
}

function formatModelBadge(
  modelUsed?: "local_lora" | "llm" | "fallback",
  grounded?: boolean
): string {
  const name =
    modelUsed === "local_lora"
      ? "CiteCheck AI · Local"
      : modelUsed === "llm"
        ? "Cloud fallback"
        : "Grounded preview";
  return grounded ? `${name} · Grounded` : name;
}

function buildCitationBubbleCopy(item: CheckResultItem): string {
  const marker = item.cited_sentence.citation_marker;
  const problems = item.paper_match.problems ?? [];
  const paper = item.paper_match.paper;

  if (problems.includes("year_mismatch") && paper?.year) {
    return `Psst — your reference year for ${marker} doesn't match the published paper (${paper.year}).`;
  }
  if (!item.paper_match.matched) {
    return `I couldn't find ${marker} in scholarly databases. Want a verified replacement?`;
  }
  switch (item.verdict.label) {
    case "CONTRADICTS":
      return `Heads up! ${marker} actually contradicts this sentence. Want to reword or swap sources?`;
    case "OVERSTATES":
      return `Careful — your phrasing is stronger than what ${marker} actually found.`;
    case "NOT_MENTIONED":
      return `${marker} doesn't address this claim. Let's reword it or find a supporting paper.`;
    default:
      return `Want me to inspect ${marker}'s evidence with you?`;
  }
}

export function MascotChat({
  documentId,
  loading,
  loadingStep,
  results,
  selectedItem,
  appliedFixes,
  onSelectCitation,
  onApplyReword,
  onApplySource,
  onCopyRevisedDraft,
  externalAskTrigger,
  dismissBubbleSignal = 0,
  useMock,
  backendUrl,
}: MascotChatProps) {
  const [open, setOpen] = useState(false);
  const [quietMode, setQuietMode] = useState(false);
  const [bubbleDismissed, setBubbleDismissed] = useState(false);
  const [bubbleHovered, setBubbleHovered] = useState(false);
  const [bubbleMode, setBubbleMode] = useState<BubbleMode>("welcome");
  const [quipIndex, setQuipIndex] = useState(0);
  const [tourActive, setTourActive] = useState(false);
  const [hopKey, setHopKey] = useState(0);
  const [celebratePulse, setCelebratePulse] = useState(false);
  const [copiedFromBubble, setCopiedFromBubble] = useState(false);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const prevDocIdRef = useRef<string | null>(null);
  const prevAppliedCountRef = useRef(0);
  const prevSelectedIdRef = useRef<string | null>(null);
  const lastExternalTriggerIdRef = useRef<number>(0);

  const flaggedItems = useMemo(
    () => results.filter((r) => isFlaggedResult(r)),
    [results]
  );

  const unfixedFlaggedItems = useMemo(
    () =>
      flaggedItems.filter((r) => !appliedFixes[r.cited_sentence.sentence_id]),
    [flaggedItems, appliedFixes]
  );

  const appliedCount = Object.keys(appliedFixes).length;
  const fixesReadyCount = useMemo(
    () =>
      flaggedItems.filter(
        (r) =>
          Boolean(r.verdict.reworded_sentence) ||
          (r.fix?.status === "found" && r.fix.alternative_sources.length > 0)
      ).length,
    [flaggedItems]
  );

  const isSelectedFixed = selectedItem
    ? Boolean(appliedFixes[selectedItem.cited_sentence.sentence_id])
    : false;

  const mood = deriveMood(loading, celebratePulse, selectedItem, isSelectedFixed);
  const starterPrompts = useMemo(
    () => getStarterPrompts(selectedItem),
    [selectedItem]
  );

  // Trigger brief celebration pulse + hop whenever a fix is applied
  useEffect(() => {
    if (appliedCount > prevAppliedCountRef.current) {
      setHopKey((k) => k + 1);
      setCelebratePulse(true);
      const t = window.setTimeout(() => setCelebratePulse(false), 1800);
      if (!open) {
        setBubbleMode("fix_celebration");
        setBubbleDismissed(false);
      }
      prevAppliedCountRef.current = appliedCount;
      return () => window.clearTimeout(t);
    }
    prevAppliedCountRef.current = appliedCount;
  }, [appliedCount, open]);

  // Reset chat thread & pop proactive summary bubble when a new document is checked
  useEffect(() => {
    if (documentId === prevDocIdRef.current) return;
    prevDocIdRef.current = documentId;
    setMessages([]);
    setTourActive(false);
    setCopiedFromBubble(false);

    if (documentId) {
      setBubbleMode("post_check");
      setBubbleDismissed(false);
      setHopKey((k) => k + 1);
      prevSelectedIdRef.current =
        selectedItem?.cited_sentence.sentence_id ?? null;
    } else {
      setBubbleMode("welcome");
    }
  }, [documentId, selectedItem?.cited_sentence.sentence_id]);

  // React proactively when the user selects a different flagged citation while drawer is closed
  useEffect(() => {
    const sid = selectedItem?.cited_sentence.sentence_id ?? null;
    if (!sid || sid === prevSelectedIdRef.current) return;
    prevSelectedIdRef.current = sid;

    if (
      !open &&
      selectedItem &&
      !appliedFixes[sid] &&
      (isFlaggedResult(selectedItem) ||
        selectedItem.paper_match.problems.length > 0)
    ) {
      setBubbleMode("citation_tip");
      setBubbleDismissed(false);
    }
  }, [selectedItem, open, appliedFixes]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, open]);

  // Dismiss passive bubble immediately if user clicks inside FixItPanel
  useEffect(() => {
    if (dismissBubbleSignal > 0) {
      setBubbleDismissed(true);
    }
  }, [dismissBubbleSignal]);

  // Auto-collapse passive proactive bubbles after 9.5s (paused while hovered)
  useEffect(() => {
    if (open || loading || quietMode || bubbleDismissed || bubbleHovered) {
      return;
    }
    const t = window.setTimeout(() => setBubbleDismissed(true), 9500);
    return () => window.clearTimeout(t);
  }, [open, loading, quietMode, bubbleDismissed, bubbleHovered, bubbleMode, quipIndex]);

  // Allow Escape key to close the chat drawer
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  async function submitQuestion(
    rawQuestion: string,
    targetItem: CheckResultItem | null = selectedItem
  ) {
    const question = rawQuestion.trim();
    if (!question || sending) return;

    const userMsg: UiChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: question,
    };

    const historyPayload: ChatMessage[] = messages
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const resp = await sendChatMessage(
        {
          question,
          context: buildChatContext(targetItem),
          history: historyPayload,
          mode: "local",
        },
        { useMock, backendUrl }
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: resp.answer,
          modelUsed: resp.model_used,
          grounded: resp.grounded,
          citationId: targetItem?.cited_sentence.sentence_id ?? null,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? `Sorry, I couldn't reach the chat service: ${err.message}`
              : "Sorry, something went wrong. Please try again.",
          modelUsed: "fallback",
          grounded: false,
          citationId: null,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  // Handle inline "Ask Cito" clicks from DetailPanel
  useEffect(() => {
    if (
      !externalAskTrigger ||
      externalAskTrigger.id === lastExternalTriggerIdRef.current
    ) {
      return;
    }
    lastExternalTriggerIdRef.current = externalAskTrigger.id;
    setOpen(true);
    setBubbleDismissed(true);
    void submitQuestion(externalAskTrigger.prompt, selectedItem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalAskTrigger]);

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(input);
  }

  function handleStartTour() {
    setOpen(true);
    setTourActive(true);
    setBubbleDismissed(true);
    if (
      unfixedFlaggedItems.length > 0 &&
      (!selectedItem ||
        !isFlaggedResult(selectedItem) ||
        Boolean(appliedFixes[selectedItem.cited_sentence.sentence_id]))
    ) {
      onSelectCitation(unfixedFlaggedItems[0].cited_sentence.sentence_id);
    }
  }

  function handleJumpToNextIssue() {
    if (unfixedFlaggedItems.length === 0) return;
    const currentSid = selectedItem?.cited_sentence.sentence_id;
    const currentIdx = unfixedFlaggedItems.findIndex(
      (r) => r.cited_sentence.sentence_id === currentSid
    );
    const nextItem =
      currentIdx >= 0
        ? unfixedFlaggedItems[(currentIdx + 1) % unfixedFlaggedItems.length]
        : unfixedFlaggedItems[0];
    onSelectCitation(nextItem.cited_sentence.sentence_id);
  }

  function handleCopyDraftAction() {
    onCopyRevisedDraft();
    setCopiedFromBubble(true);
    window.setTimeout(() => setCopiedFromBubble(false), 1800);
  }

  function handlePokeMascot() {
    setHopKey((k) => k + 1);
    setQuipIndex((i) => (i + 1) % SCHOLARLY_QUIPS.length);
    if (!open) {
      setQuietMode(false);
      setBubbleMode("poke");
      setBubbleDismissed(false);
    }
  }

  // Active item shown in the Guided Fix Tour banner
  const tourItem = useMemo(() => {
    if (
      selectedItem &&
      isFlaggedResult(selectedItem) &&
      !appliedFixes[selectedItem.cited_sentence.sentence_id]
    ) {
      return selectedItem;
    }
    return unfixedFlaggedItems[0] ?? null;
  }, [selectedItem, appliedFixes, unfixedFlaggedItems]);

  const verdictMeta = selectedItem
    ? VERDICT_META[selectedItem.verdict.label]
    : null;

  // Decide whether to show the proactive Clippy speech bubble above the launcher
  const showProactiveBubble =
    !open &&
    (loading ||
      (!quietMode &&
        !bubbleDismissed &&
        (bubbleMode === "welcome" ||
          bubbleMode === "poke" ||
          (bubbleMode === "post_check" && results.length > 0) ||
          (bubbleMode === "fix_celebration" && appliedCount > 0) ||
          (bubbleMode === "citation_tip" && Boolean(selectedItem)))));

  const selectedTopAlt =
    selectedItem?.fix?.status === "found"
      ? selectedItem.fix.alternative_sources[0] ?? null
      : null;

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5">
      {/* Proactive Clippy-style Speech Bubble (when drawer is closed) */}
      {showProactiveBubble && (
        <div
          role="status"
          aria-live="polite"
          onMouseEnter={() => setBubbleHovered(true)}
          onMouseLeave={() => setBubbleHovered(false)}
          className="cito-bubble-in relative w-[calc(100vw-2.5rem)] max-w-[365px] rounded-2xl rounded-br-sm border border-stone-300/90 bg-white px-4 py-3.5 text-[13px] text-[#171614] shadow-xl shadow-stone-900/12 dark:shadow-black/55"
        >
          {/* Bubble Header Controls */}
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
              <Sparkles className="h-3 w-3 text-amber-600" />
              {loading
                ? "Cito is reading"
                : bubbleMode === "fix_celebration"
                  ? "Nice work!"
                  : bubbleMode === "poke"
                    ? "Cito's tip"
                    : "Cito noticed"}
            </span>

            {!loading && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setQuietMode(true);
                    setBubbleDismissed(true);
                  }}
                  className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
                  title="Mute Cito's proactive tips"
                  aria-label="Mute proactive tips"
                >
                  <BellOff className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setBubbleDismissed(true)}
                  className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
                  aria-label="Dismiss tip"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* Bubble Content by Mode */}
          {loading ? (
            <div className="flex items-center gap-2 text-stone-600">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600" />
              <span>{loadingStep || "Reading your cited papers…"}</span>
            </div>
          ) : bubbleMode === "poke" ? (
            <p className="leading-relaxed text-stone-700">
              {SCHOLARLY_QUIPS[quipIndex]}
            </p>
          ) : bubbleMode === "welcome" ? (
            <p className="leading-relaxed text-stone-600">
              Paste a draft or click{" "}
              <strong className="text-[#171614]">Try sample essay</strong> — I’ll
              check every citation against the real paper and help you fix shaky
              ones.
            </p>
          ) : bubbleMode === "post_check" ? (
            <div className="space-y-2.5">
              {flaggedItems.length > 0 ? (
                <>
                  <p className="leading-relaxed text-stone-700">
                    I caught{" "}
                    <strong className="text-[#171614]">
                      {flaggedItems.length} flagged{" "}
                      {flaggedItems.length === 1 ? "citation" : "citations"}
                    </strong>
                    {fixesReadyCount > 0 &&
                      ` (${fixesReadyCount} with ready fixes)`}
                    . Want me to walk you through them?
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleStartTour}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#171614] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#2E2C28] cursor-pointer"
                    >
                      <Compass className="h-3.5 w-3.5 text-amber-300" />
                      Walk me through it
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(true);
                        setBubbleDismissed(true);
                      }}
                      className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      Open chat
                    </button>
                  </div>
                </>
              ) : (
                <p className="leading-relaxed text-stone-700">
                  All <strong className="text-emerald-800">{results.length}</strong>{" "}
                  citations look solid! Click any citation if you want me to explain
                  the evidence.
                </p>
              )}
            </div>
          ) : bubbleMode === "fix_celebration" ? (
            <div className="space-y-2.5">
              {unfixedFlaggedItems.length === 0 ? (
                <>
                  <p className="leading-relaxed text-stone-700">
                    Every flagged citation is fixed! Your revised essay and
                    references are ready to export.
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyDraftAction}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-emerald-800 cursor-pointer"
                  >
                    {copiedFromBubble ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied revised essay
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy revised essay
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <p className="leading-relaxed text-stone-700">
                    Applied!{" "}
                    <strong className="text-[#171614]">
                      {unfixedFlaggedItems.length} flagged{" "}
                      {unfixedFlaggedItems.length === 1
                        ? "citation"
                        : "citations"}
                    </strong>{" "}
                    left to review.
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleJumpToNextIssue}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#171614] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#2E2C28] cursor-pointer"
                    >
                      Next issue
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleStartTour}
                      className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      Guided tour
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* citation_tip */
            selectedItem && (
              <div className="space-y-2.5">
                <p className="leading-relaxed text-stone-700">
                  {buildCitationBubbleCopy(selectedItem)}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedItem.verdict.reworded_sentence && (
                    <button
                      type="button"
                      onClick={() => onApplyReword(selectedItem)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#171614] px-2.5 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#2E2C28] cursor-pointer"
                    >
                      <PenLine className="h-3 w-3" />
                      Apply reword
                    </button>
                  )}
                  {!selectedItem.verdict.reworded_sentence && selectedTopAlt && (
                    <button
                      type="button"
                      onClick={() =>
                        onApplySource(
                          selectedItem,
                          selectedTopAlt.paper,
                          getDefaultRefStyle(selectedItem),
                          getIeeeIndex(selectedItem)
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#171614] px-2.5 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#2E2C28] cursor-pointer"
                    >
                      <BookCheck className="h-3 w-3" />
                      Use {shortPaperTag(selectedTopAlt.paper)}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(true);
                      setBubbleDismissed(true);
                      void submitQuestion(
                        "Why was this citation flagged and what did the paper actually find?",
                        selectedItem
                      );
                    }}
                    className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                  >
                    Ask why
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Chat & Guided Fix Drawer */}
      {open && (
        <section
          aria-label="Cito citation assistant"
          className="paper-card flex h-[540px] max-h-[78vh] w-[calc(100vw-2.5rem)] max-w-[405px] flex-col overflow-hidden rounded-2xl border border-stone-300/90 bg-white shadow-2xl shadow-stone-900/15"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAF9F6] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CitoMascotSvg
                mood={mood}
                hopKey={hopKey}
                className="h-9 w-9 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-serif text-[15px] font-semibold text-[#171614]">
                    Cito
                  </h3>
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-900">
                    Citation Coach
                  </span>
                </div>
                <p className="truncate text-[11px] text-stone-500">
                  {selectedItem
                    ? `Inspecting ${selectedItem.cited_sentence.citation_marker}`
                    : "General citation help"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {unfixedFlaggedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (tourActive) {
                      setTourActive(false);
                    } else {
                      handleStartTour();
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition cursor-pointer ${
                    tourActive
                      ? "border-amber-400 bg-amber-100 text-amber-950"
                      : "border-stone-200 bg-white text-stone-600 hover:border-amber-300 hover:text-[#171614]"
                  }`}
                  title="Step through flagged citations with 1-click fixes"
                >
                  <Compass className="h-3 w-3" />
                  {tourActive ? "Tour on" : "Fix tour"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setQuietMode((q) => !q)}
                className="rounded-md p-1.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 cursor-pointer"
                title={
                  quietMode
                    ? "Unmute Cito's proactive tips"
                    : "Mute Cito's proactive tips"
                }
                aria-label={quietMode ? "Unmute tips" : "Mute tips"}
              >
                {quietMode ? (
                  <BellOff className="h-3.5 w-3.5 text-stone-400" />
                ) : (
                  <Bell className="h-3.5 w-3.5 text-amber-700" />
                )}
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="rounded-md p-1.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 cursor-pointer"
                  title="Clear chat"
                  aria-label="Clear chat"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 cursor-pointer"
                aria-label="Close Cito"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Grounded Context & Private AI Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 bg-white px-4 py-2 text-[11px]">
            {selectedItem && verdictMeta ? (
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {isSelectedFixed ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                    <CheckCircle2 className="h-3 w-3" />
                    Fixed
                  </span>
                ) : (
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${verdictMeta.badgeBg} ${verdictMeta.badgeText} ${verdictMeta.badgeBorder}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${verdictMeta.dotColor}`}
                    />
                    {verdictMeta.shortTitle}
                  </span>
                )}
                <span className="truncate text-stone-500">
                  {selectedItem.paper_match.paper?.title ?? "Unmatched source"}
                </span>
              </div>
            ) : (
              <span className="text-stone-500">
                Select a citation to ground answers in its paper
              </span>
            )}

            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[10px] font-medium text-emerald-900"
              title="Powered by our fine-tuned private coach model"
            >
              <Lock className="h-2.5 w-2.5 text-emerald-700" />
              Private AI
            </span>
          </div>

          {/* Guided Fix Tour Panel (interactive step-by-step fix copilot) */}
          {tourActive && (
            <div className="border-b border-amber-200/90 bg-gradient-to-b from-amber-50/90 to-amber-50/40 px-4 py-3 text-xs space-y-2.5">
              {unfixedFlaggedItems.length === 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-900 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span>All flagged citations fixed!</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyDraftAction}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    {copiedFromBubble ? (
                      <>
                        <Check className="h-3 w-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy draft
                      </>
                    )}
                  </button>
                </div>
              ) : (
                tourItem && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-amber-900">
                        <Compass className="h-3.5 w-3.5 text-amber-700" />
                        Guided fix · {unfixedFlaggedItems.length} left
                      </span>
                      <span className="font-mono text-[10px] text-stone-600">
                        {tourItem.cited_sentence.citation_marker}
                      </span>
                    </div>

                    <p className="text-[11.5px] leading-relaxed text-stone-700 line-clamp-3">
                      {tourItem.verdict.explanation}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {tourItem.verdict.reworded_sentence && (
                        <button
                          type="button"
                          onClick={() => onApplyReword(tourItem)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#171614] px-2.5 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#2E2C28] cursor-pointer"
                        >
                          <PenLine className="h-3 w-3" />
                          Apply honest reword
                        </button>
                      )}

                      {tourItem.fix?.status === "found" &&
                        tourItem.fix.alternative_sources[0] && (
                          <button
                            type="button"
                            onClick={() =>
                              onApplySource(
                                tourItem,
                                tourItem.fix!.alternative_sources[0].paper,
                                getDefaultRefStyle(tourItem),
                                getIeeeIndex(tourItem)
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 transition hover:bg-emerald-50 cursor-pointer"
                          >
                            <BookCheck className="h-3 w-3 text-emerald-700" />
                            Use{" "}
                            {shortPaperTag(
                              tourItem.fix.alternative_sources[0].paper
                            )}
                          </button>
                        )}

                      {unfixedFlaggedItems.length > 1 && (
                        <button
                          type="button"
                          onClick={handleJumpToNextIssue}
                          className="ml-auto inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1.5 text-[11px] font-medium text-stone-600 hover:bg-stone-50 hover:text-[#171614] cursor-pointer"
                        >
                          Skip
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </>
                )
              )}
            </div>
          )}

          {/* Message Thread */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#FAF9F6]/45"
          >
            {messages.length === 0 ? (
              <div className="space-y-3 pt-1">
                <div className="rounded-xl border border-stone-200/90 bg-white p-3.5 text-xs leading-relaxed text-stone-700 shadow-2xs">
                  <p className="font-serif text-[14px] font-medium text-[#171614]">
                    Hi! I’m Cito, your interactive citation coach.
                  </p>
                  <p className="mt-1 text-stone-600">
                    {selectedItem
                      ? `I'm reading the evidence for ${selectedItem.cited_sentence.citation_marker}. Ask me what the paper found, or start a Guided Fix Tour to clean up flagged citations together.`
                      : "Ask me about APA/IEEE formatting, correlation vs. causation, or run a check so I can inspect the real papers with you."}
                  </p>
                </div>

                {/* Smart Starter Prompt Chips */}
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                    Quick questions
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void submitQuestion(prompt)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-left text-[11.5px] font-medium text-[#171614] transition hover:border-amber-400 hover:bg-amber-50/70 cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3 shrink-0 text-amber-600" />
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const linkedItem = msg.citationId
                    ? results.find(
                        (r) => r.cited_sentence.sentence_id === msg.citationId
                      ) ?? null
                    : null;
                  const linkedApplied = linkedItem
                    ? appliedFixes[linkedItem.cited_sentence.sentence_id] ??
                      null
                    : null;
                  const linkedAlt =
                    linkedItem?.fix?.status === "found"
                      ? linkedItem.fix.alternative_sources[0] ?? null
                      : null;
                  const showActionCard =
                    msg.role === "assistant" &&
                    linkedItem &&
                    isFlaggedResult(linkedItem) &&
                    (Boolean(linkedItem.verdict.reworded_sentence) ||
                      Boolean(linkedAlt));

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          msg.role === "user"
                            ? "bg-[#171614] text-white rounded-br-sm"
                            : "border border-stone-200/90 bg-white text-[#171614] rounded-bl-sm shadow-2xs"
                        }`}
                      >
                        {msg.content}
                      </div>

                      {/* Actionable Fix Buttons attached directly under Cito's reply */}
                      {showActionCard && linkedItem && (
                        <div className="mt-1.5 flex max-w-[90%] flex-wrap items-center gap-1.5">
                          {linkedItem.verdict.reworded_sentence && (
                            <button
                              type="button"
                              onClick={() => onApplyReword(linkedItem)}
                              disabled={linkedApplied?.type === "reword"}
                              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10.5px] font-medium transition cursor-pointer ${
                                linkedApplied?.type === "reword"
                                  ? "bg-emerald-700 text-white cursor-default"
                                  : "bg-[#171614] text-white hover:bg-[#2E2C28]"
                              }`}
                            >
                              {linkedApplied?.type === "reword" ? (
                                <>
                                  <CheckCircle2 className="h-3 w-3" />
                                  Reword applied ✓
                                </>
                              ) : (
                                <>
                                  <PenLine className="h-3 w-3" />
                                  Apply reword
                                </>
                              )}
                            </button>
                          )}

                          {linkedAlt && (
                            <button
                              type="button"
                              onClick={() =>
                                onApplySource(
                                  linkedItem,
                                  linkedAlt.paper,
                                  getDefaultRefStyle(linkedItem),
                                  getIeeeIndex(linkedItem)
                                )
                              }
                              disabled={
                                linkedApplied?.type === "swap_source" &&
                                linkedApplied.newPaperTitle ===
                                  linkedAlt.paper.title
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[10.5px] font-medium transition cursor-pointer ${
                                linkedApplied?.type === "swap_source" &&
                                linkedApplied.newPaperTitle ===
                                  linkedAlt.paper.title
                                  ? "border-emerald-700 bg-emerald-700 text-white cursor-default"
                                  : "border-emerald-300 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100"
                              }`}
                            >
                              <BookCheck className="h-3 w-3" />
                              {linkedApplied?.type === "swap_source" &&
                              linkedApplied.newPaperTitle ===
                                linkedAlt.paper.title
                                ? "Source applied ✓"
                                : `Use ${shortPaperTag(linkedAlt.paper)}`}
                            </button>
                          )}
                        </div>
                      )}

                      {msg.role === "assistant" && msg.modelUsed && (
                        <span className="mt-1 px-1 font-mono text-[9.5px] text-stone-400">
                          {formatModelBadge(msg.modelUsed, msg.grounded)}
                        </span>
                      )}
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex items-start">
                    <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-stone-200 bg-white px-3.5 py-2.5 text-xs text-stone-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
                      Reading paper evidence…
                    </div>
                  </div>
                )}

                {/* Keep quick chips accessible below thread */}
                {!sending && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {starterPrompts.slice(0, 2).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void submitQuestion(prompt)}
                        className="rounded-full border border-stone-200 bg-white/90 px-2.5 py-1 text-[10.5px] text-stone-600 transition hover:border-amber-400 hover:text-[#171614] cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="flex items-center gap-2 border-t border-stone-200 bg-white px-3 py-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                selectedItem
                  ? `Ask about ${selectedItem.cited_sentence.citation_marker}…`
                  : "Ask a citation question…"
              }
              className="flex-1 rounded-lg border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-xs text-[#171614] placeholder:text-stone-400 focus:border-[#171614] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#171614] text-white transition hover:bg-[#2E2C28] disabled:bg-stone-300 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </section>
      )}

      {/* Floating Mascot Launcher Pill (1.5x prominent Clippy-style presence when closed) */}
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setBubbleDismissed(true);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          handlePokeMascot();
        }}
        className={`group relative inline-flex items-center rounded-full border border-stone-300/90 bg-white text-left shadow-xl shadow-stone-900/15 transition hover:-translate-y-0.5 hover:border-[#171614] dark:shadow-black/60 dark:hover:border-amber-400/70 cursor-pointer ${
          open
            ? "gap-2.5 py-1.5 pl-1.5 pr-4"
            : "gap-3.5 py-2.5 pl-2.5 pr-6"
        }`}
        aria-expanded={open}
        aria-label="Toggle Cito citation assistant"
        title="Click to chat with Cito · Double-click for a citation tip"
      >
        {/* Unfixed flagged issues notification dot */}
        {!open && unfixedFlaggedItems.length > 0 && (
          <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-600 px-1.5 font-mono text-[11px] font-semibold text-white shadow-sm ring-2 ring-white dark:ring-[#121110]">
            {unfixedFlaggedItems.length}
          </span>
        )}

        <CitoMascotSvg
          mood={mood}
          trackCursor={!open}
          hopKey={hopKey}
          className={`shrink-0 transition group-hover:scale-105 ${
            open ? "h-10 w-10" : "h-[60px] w-[60px]"
          }`}
        />
        <div className="leading-snug">
          <div
            className={`font-semibold text-[#171614] ${
              open ? "text-xs" : "text-[15px]"
            }`}
          >
            {loading ? "Cito is reading…" : "Ask Cito"}
          </div>
          <div
            className={`text-stone-500 ${open ? "text-[10px]" : "text-xs"}`}
          >
            {unfixedFlaggedItems.length > 0
              ? `${unfixedFlaggedItems.length} to fix · Guided coach`
              : selectedItem
                ? selectedItem.cited_sentence.citation_marker
                : "Interactive coach"}
          </div>
        </div>
      </button>
    </div>
  );
}

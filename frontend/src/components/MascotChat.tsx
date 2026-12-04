import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Loader2,
  Lock,
  RotateCcw,
  Send,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { sendChatMessage } from "../api/client";
import type {
  ChatContext,
  ChatMessage,
  ChatMode,
  CheckResultItem,
} from "../types/api";
import { VERDICT_META } from "../utils/verdictMeta";
import { CitoMascotSvg, type MascotMood } from "./CitoMascotSvg";

interface MascotChatProps {
  selectedItem: CheckResultItem | null;
  isSelectedFixed: boolean;
  useMock: boolean;
  backendUrl: string;
}

interface UiChatMessage extends ChatMessage {
  id: string;
  modelUsed?: "local_lora" | "llm" | "fallback";
  grounded?: boolean;
}

function deriveMood(
  item: CheckResultItem | null,
  isFixed: boolean
): MascotMood {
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
      ? "Our Local AI"
      : modelUsed === "llm"
        ? "LLM"
        : "Grounded preview";
  return grounded ? `${name} · Grounded` : name;
}

export function MascotChat({
  selectedItem,
  isSelectedFixed,
  useMock,
  backendUrl,
}: MascotChatProps) {
  const [open, setOpen] = useState(false);
  const [chatMode, setChatMode] = useState<ChatMode>("local");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const mood = deriveMood(selectedItem, isSelectedFixed);
  const starterPrompts = useMemo(
    () => getStarterPrompts(selectedItem),
    [selectedItem]
  );

  // Auto-scroll to newest message
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, open]);

  async function submitQuestion(rawQuestion: string) {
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
          context: buildChatContext(selectedItem),
          history: historyPayload,
          mode: chatMode,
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
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(input);
  }

  const verdictMeta = selectedItem
    ? VERDICT_META[selectedItem.verdict.label]
    : null;

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {/* Chat Drawer */}
      {open && (
        <section
          aria-label="Cito citation assistant"
          className="paper-card flex h-[500px] max-h-[75vh] w-[calc(100vw-2.5rem)] max-w-[390px] flex-col overflow-hidden rounded-2xl border border-stone-300/90 bg-white shadow-2xl shadow-stone-900/15"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAF9F6] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CitoMascotSvg mood={mood} className="h-9 w-9 shrink-0" />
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
                    ? `Asking about ${selectedItem.cited_sentence.citation_marker}`
                    : "General citation help"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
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

          {/* Grounded Context & Model Strip */}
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

            {/* Local AI vs LLM Switcher */}
            <div className="inline-flex shrink-0 rounded-md border border-stone-200 bg-stone-50 p-0.5 text-[10px] font-medium">
              <button
                type="button"
                onClick={() => setChatMode("local")}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition cursor-pointer ${
                  chatMode === "local"
                    ? "bg-[#171614] text-white"
                    : "text-stone-600 hover:text-[#171614]"
                }`}
                title="Use our fine-tuned private model"
              >
                <Lock className="h-2.5 w-2.5" />
                Local
              </button>
              <button
                type="button"
                onClick={() => setChatMode("llm")}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition cursor-pointer ${
                  chatMode === "llm"
                    ? "bg-[#171614] text-white"
                    : "text-stone-600 hover:text-[#171614]"
                }`}
                title="Use LLM fallback"
              >
                <Zap className="h-2.5 w-2.5" />
                LLM
              </button>
            </div>
          </div>

          {/* Message Thread */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#FAF9F6]/45"
          >
            {messages.length === 0 ? (
              <div className="space-y-3 pt-1">
                <div className="rounded-xl border border-stone-200/90 bg-white p-3.5 text-xs leading-relaxed text-stone-700 shadow-2xs">
                  <p className="font-serif text-[14px] font-medium text-[#171614]">
                    Hi! I’m Cito, your citation coach.
                  </p>
                  <p className="mt-1 text-stone-600">
                    {selectedItem
                      ? `I'm reading the evidence for ${selectedItem.cited_sentence.citation_marker}. Ask me anything about what the paper found or how to phrase your claim honestly.`
                      : "Ask me about APA/IEEE formatting, correlation vs. causation, or run a check and click a citation so I can inspect the paper with you."}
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
                {messages.map((msg) => (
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
                    {msg.role === "assistant" && msg.modelUsed && (
                      <span className="mt-1 px-1 font-mono text-[9.5px] text-stone-400">
                        {formatModelBadge(msg.modelUsed, msg.grounded)}
                      </span>
                    )}
                  </div>
                ))}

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

      {/* Floating Mascot Launcher Pill */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="group inline-flex items-center gap-2.5 rounded-full border border-stone-300/90 bg-white py-1.5 pl-1.5 pr-4 text-left shadow-lg shadow-stone-900/10 transition hover:-translate-y-0.5 hover:border-[#171614] cursor-pointer"
        aria-expanded={open}
        aria-label="Toggle Cito citation assistant"
      >
        <CitoMascotSvg mood={mood} className="h-9 w-9 transition group-hover:scale-105" />
        <div className="leading-tight">
          <div className="text-xs font-semibold text-[#171614]">Ask Cito</div>
          <div className="text-[10px] text-stone-500">
            {selectedItem
              ? selectedItem.cited_sentence.citation_marker
              : "Citation coach"}
          </div>
        </div>
      </button>
    </div>
  );
}

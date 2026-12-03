import { useState, useRef, type DragEvent } from "react";
import {
  ArrowRight,
  FileText,
  FileUp,
  Loader2,
  Lock,
  Sparkles,
  Scale,
  X,
  Zap,
} from "lucide-react";
import type { JudgeMode } from "../types/api";
import { REAL_SAMPLE_INPUT_TEXT, SAMPLE_INPUT_TEXT } from "../data/mockData";

export type InputTab = "paste" | "upload";

interface InputPanelProps {
  useMock: boolean;
  text: string;
  onTextChange: (next: string) => void;
  file: File | null;
  onFileChange: (next: File | null) => void;
  activeTab: InputTab;
  onTabChange: (next: InputTab) => void;
  judge: JudgeMode;
  onJudgeChange: (next: JudgeMode) => void;
  findFixes: boolean;
  onFindFixesChange: (next: boolean) => void;
  loading: boolean;
  loadingStep: string;
  onSubmit: () => void;
}

const JUDGE_OPTIONS: {
  value: JudgeMode;
  label: string;
  hint: string;
  icon: typeof Zap;
}[] = [
  {
    value: "llm",
    label: "Fast (LLM)",
    hint: "Detects all 5 verdicts including Overstates, with coaching & rewords.",
    icon: Zap,
  },
  {
    value: "nli",
    label: "Private (Our model)",
    hint: "Runs on our fine-tuned NLI model so student essays stay private.",
    icon: Lock,
  },
  {
    value: "both",
    label: "Compare both",
    hint: "Runs both judges side-by-side to inspect agreement and differences.",
    icon: Scale,
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function InputPanel({
  useMock,
  text,
  onTextChange,
  file,
  onFileChange,
  activeTab,
  onTabChange,
  judge,
  onJudgeChange,
  findFixes,
  onFindFixesChange,
  loading,
  loadingStep,
  onSubmit,
}: InputPanelProps) {
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const activeJudgeOption =
    JUDGE_OPTIONS.find((opt) => opt.value === judge) ?? JUDGE_OPTIONS[0];

  const canSubmit =
    !loading &&
    ((activeTab === "paste" && text.trim().length > 0) ||
      (activeTab === "upload" && file !== null));

  function validateAndSetFile(candidate: File | null) {
    setFileError(null);
    if (!candidate) {
      onFileChange(null);
      return;
    }
    const lower = candidate.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setFileError("Please upload a .pdf or .docx assignment file.");
      return;
    }
    onFileChange(candidate);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    validateAndSetFile(dropped);
  }

  return (
    <section className="paper-card rounded-xl overflow-hidden">
      {/* Top Toolbar: Input Mode Tabs + Sample Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 px-5 py-3">
        <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => onTabChange("paste")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition cursor-pointer ${
              activeTab === "paste"
                ? "bg-white text-[#171614] shadow-2xs"
                : "text-stone-600 hover:text-[#171614]"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Paste assignment
          </button>
          <button
            type="button"
            onClick={() => onTabChange("upload")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition cursor-pointer ${
              activeTab === "upload"
                ? "bg-white text-[#171614] shadow-2xs"
                : "text-stone-600 hover:text-[#171614]"
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            Upload .pdf / .docx
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {activeTab === "paste" && (
            <>
              <span className="font-mono text-[11px] text-stone-400">
                {wordCount} {wordCount === 1 ? "word" : "words"}
              </span>
              {text.trim().length > 0 ? (
                <button
                  type="button"
                  onClick={() => onTextChange("")}
                  className="text-stone-500 underline-offset-2 hover:text-[#171614] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onTextChange(
                      useMock ? SAMPLE_INPUT_TEXT : REAL_SAMPLE_INPUT_TEXT
                    )
                  }
                  className="inline-flex items-center gap-1 font-medium text-amber-800 underline-offset-2 hover:underline cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Try sample essay
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Editor Body */}
      <div className="p-5">
        {activeTab === "paste" ? (
          <textarea
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            rows={8}
            placeholder={
              'Paste your essay or paragraph along with its reference list...\n\nExample:\n"Social media use increases anxiety among teenagers (Lee, 2021)."\n\nReferences\nLee, J. (2021). Social media use and adolescent anxiety...'
            }
            className="w-full resize-y rounded-lg border border-stone-200 bg-[#FAF9F6]/60 px-4 py-3 text-[15px] leading-relaxed text-[#171614] placeholder:text-stone-400 focus:border-[#171614] focus:bg-white focus:outline-none"
          />
        ) : (
          <div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition cursor-pointer ${
                dragging
                  ? "border-[#171614] bg-stone-100/80"
                  : "border-stone-300 bg-[#FAF9F6]/70 hover:border-stone-400 hover:bg-stone-50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => validateAndSetFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />

              {file ? (
                <div
                  className="flex items-center gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-2xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <FileText className="h-5 w-5 text-stone-700" />
                  <div className="text-left">
                    <p className="text-sm font-medium text-[#171614]">{file.name}</p>
                    <p className="font-mono text-[11px] text-stone-500">
                      {formatBytes(file.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      validateAndSetFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="ml-2 rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
                    aria-label="Remove file"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <FileUp className="h-6 w-6 text-stone-400" />
                  <p className="mt-2.5 text-sm font-medium text-[#171614]">
                    Drop your assignment here, or{" "}
                    <span className="underline underline-offset-2">browse files</span>
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    Supports <span className="font-mono">.pdf</span> and{" "}
                    <span className="font-mono">.docx</span> with an in-text reference list
                  </p>
                </>
              )}
            </div>

            {fileError && (
              <p className="mt-2 text-xs font-medium text-red-700">{fileError}</p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls: Judge Selector + Auto-Fix Toggle + Primary CTA */}
      <div className="flex flex-col gap-4 border-t border-stone-200/80 bg-[#FAF9F6]/60 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-stone-500">Judge:</span>
            <div className="inline-flex flex-wrap rounded-lg border border-stone-200 bg-white p-0.5 text-xs">
              {JUDGE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = judge === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onJudgeChange(opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition cursor-pointer ${
                      active
                        ? "bg-[#171614] text-white"
                        : "text-stone-600 hover:text-[#171614]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[11px] text-stone-500">{activeJudgeOption.hint}</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={findFixes}
              onChange={(e) => onFindFixesChange(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 accent-[#171614] cursor-pointer"
            />
            <span>Find fixes automatically</span>
          </label>

          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-[#171614] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2E2C28] disabled:cursor-not-allowed disabled:bg-stone-300 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{loadingStep || "Checking citations…"}</span>
              </>
            ) : (
              <>
                <span>Check citations</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}

import { useState, useRef, type DragEvent } from "react";
import {
  ArrowRight,
  Check,
  FileText,
  FileUp,
  Loader2,
  Lock,
  Sparkles,
  Scale,
  X,
} from "lucide-react";
import { REAL_SAMPLE_INPUT_TEXT, SAMPLE_INPUT_TEXT } from "../data/mockData";

export type InputTab = "paste" | "upload";

const PIPELINE_STAGES = [
  "Extract citations",
  "Read full-text PDFs",
  "Private AI verify",
  "Find verified fixes",
];

interface InputPanelProps {
  useMock: boolean;
  text: string;
  onTextChange: (next: string) => void;
  file: File | null;
  onFileChange: (next: File | null) => void;
  activeTab: InputTab;
  onTabChange: (next: InputTab) => void;
  compareWithGemini: boolean;
  onExitCompare: () => void;
  findFixes: boolean;
  onFindFixesChange: (next: boolean) => void;
  loading: boolean;
  loadingStep: string;
  loadingStepIndex: number;
  onSubmit: () => void;
}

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
  compareWithGemini,
  onExitCompare,
  findFixes,
  onFindFixesChange,
  loading,
  loadingStep,
  loadingStepIndex,
  onSubmit,
}: InputPanelProps) {
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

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
            className="w-full resize-y rounded-lg border border-stone-200 bg-[#FAF9F6]/60 px-4 py-3 text-[15px] leading-relaxed text-[#171614] placeholder:text-stone-400 focus:border-[#171614] focus:bg-white focus:outline-none dark:focus:border-stone-400 dark:focus:bg-[#1c1a17]"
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

      {/* Bottom Controls: Private AI Badge + Auto-Fix Toggle + Primary CTA */}
      <div className="flex flex-col gap-4 border-t border-stone-200/80 bg-[#FAF9F6]/60 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          {compareWithGemini ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/90 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-950">
                  <Scale className="h-3.5 w-3.5 text-amber-700" />
                  Demo Compare: CiteCheck AI vs Gemini
                </span>
                <button
                  type="button"
                  onClick={onExitCompare}
                  className="text-[11px] font-medium text-stone-500 underline-offset-2 hover:text-[#171614] hover:underline cursor-pointer"
                >
                  Exit compare
                </button>
              </div>
              <p className="text-[11px] text-stone-500">
                Benchmarks our fine-tuned private verifier side-by-side against Gemini.
              </p>
            </>
          ) : (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50/80 px-2.5 py-1 text-xs font-medium text-emerald-950">
                <Lock className="h-3 w-3 text-emerald-700" />
                Private CiteCheck AI · 100% Local
              </div>
              <p className="text-[11px] text-stone-500">
                Verified by our fine-tuned local AI &amp; coach — your draft stays private.
              </p>
            </>
          )}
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
                <span>Checking citations…</span>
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

      {/* 4-Step Editorial Pipeline Progress Strip (visible while checking) */}
      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="border-t border-stone-200/80 bg-white px-5 py-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#171614]">
              {loadingStep || "Running CiteCheck pipeline…"}
            </span>
            <span className="font-mono text-[11px] text-stone-400">
              Step {Math.min(loadingStepIndex + 1, PIPELINE_STAGES.length)} of{" "}
              {PIPELINE_STAGES.length}
            </span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              style={{
                width: `${((Math.min(loadingStepIndex, PIPELINE_STAGES.length - 1) + 1) / PIPELINE_STAGES.length) * 100}%`,
              }}
              className="h-full rounded-full bg-emerald-600 transition-all duration-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PIPELINE_STAGES.map((stage, idx) => {
              const isDone = idx < loadingStepIndex;
              const isActive = idx === loadingStepIndex;
              return (
                <div
                  key={stage}
                  className={`flex items-center gap-1.5 text-[11px] ${
                    isDone
                      ? "font-medium text-emerald-700"
                      : isActive
                        ? "font-semibold text-[#171614]"
                        : "text-stone-400"
                  }`}
                >
                  {isDone ? (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  ) : isActive ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600" />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-stone-300 ml-1 mr-0.5" />
                  )}
                  <span className="truncate">{stage}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

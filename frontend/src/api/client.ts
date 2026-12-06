import { MOCK_CHECK_RESPONSE } from "../data/mockData";
import type {
  ChatRequest,
  ChatResponse,
  CheckRequest,
  CheckResponse,
  CitedSentence,
  FixSuggestion,
  JudgeMode,
  Verdict,
} from "../types/api";

export const DEFAULT_USE_MOCK =
  (import.meta.env.VITE_USE_MOCK ?? "false").toLowerCase() === "true";

export const DEFAULT_BACKEND_URL = (
  import.meta.env.VITE_BACKEND_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

export interface ApiClientConfig {
  useMock: boolean;
  backendUrl: string;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function parseErrorMessage(res: Response): Promise<string> {
  const raw = await res.text();
  try {
    const parsed = JSON.parse(raw) as { detail?: string };
    if (typeof parsed.detail === "string" && parsed.detail.trim()) {
      return parsed.detail;
    }
  } catch {
    // Fallback to raw text
  }
  return raw || `Backend returned HTTP ${res.status}`;
}

export async function checkHealth(backendUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${backendUrl.replace(/\/+$/, "")}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

function buildMockCheckResponse(
  judge: JudgeMode,
  findFixes: boolean
): CheckResponse {
  const cloned = structuredClone(MOCK_CHECK_RESPONSE);

  if (judge === "nli") {
    cloned.results = cloned.results.map((item) =>
      item.verdict_nli ? { ...item, verdict: item.verdict_nli } : item
    );
    const counts = {
      SUPPORTS: 0,
      CONTRADICTS: 0,
      OVERSTATES: 0,
      NOT_MENTIONED: 0,
      CANT_TELL: 0,
    };
    for (const r of cloned.results) {
      counts[r.verdict.label] += 1;
    }
    cloned.summary = {
      ...cloned.summary,
      ...counts,
      fixes_found: cloned.results.filter((r) => r.fix?.status === "found").length,
    };
  }

  if (!findFixes) {
    cloned.summary.fixes_found = 0;
    cloned.results = cloned.results.map((item) => {
      const flagged =
        !item.paper_match.matched ||
        item.verdict.label === "CONTRADICTS" ||
        item.verdict.label === "OVERSTATES" ||
        item.verdict.label === "NOT_MENTIONED";
      return {
        ...item,
        fix: flagged
          ? null
          : {
              sentence_id: item.cited_sentence.sentence_id,
              status: "skipped",
              search_query: null,
              alternative_sources: [],
            },
      };
    });
  }
  return cloned;
}

export async function checkText(
  request: CheckRequest,
  config: ApiClientConfig
): Promise<{ data: CheckResponse; source: string }> {
  if (config.useMock) {
    await delay(250);
    return {
      data: buildMockCheckResponse(request.judge, request.find_fixes),
      source: "mock (src/data/mockData.ts)",
    };
  }

  const url = `${config.backendUrl.replace(/\/+$/, "")}/check`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = (await res.json()) as CheckResponse;
  return { data, source: `POST ${url}` };
}

export async function checkFile(
  file: File,
  judge: JudgeMode,
  findFixes: boolean,
  config: ApiClientConfig
): Promise<{ data: CheckResponse; source: string }> {
  if (config.useMock) {
    await delay(250);
    return {
      data: buildMockCheckResponse(judge, findFixes),
      source: `mock for ${file.name}`,
    };
  }

  const url = `${config.backendUrl.replace(/\/+$/, "")}/check-file`;
  const formData = new FormData();
  formData.append("file", file);
  formData.append("judge", judge);
  formData.append("find_fixes", String(findFixes));

  const res = await fetch(url, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = (await res.json()) as CheckResponse;
  return { data, source: `POST ${url}` };
}

export async function requestFix(
  citedSentence: CitedSentence,
  verdict: Verdict,
  config: ApiClientConfig
): Promise<FixSuggestion> {
  if (config.useMock) {
    await delay(300);
    const match = MOCK_CHECK_RESPONSE.results.find(
      (item) => item.cited_sentence.sentence_id === citedSentence.sentence_id
    );
    return (
      match?.fix ?? {
        sentence_id: citedSentence.sentence_id,
        status: "none_found",
        search_query: null,
        alternative_sources: [],
      }
    );
  }

  const url = `${config.backendUrl.replace(/\/+$/, "")}/fix`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      cited_sentence: citedSentence,
      verdict,
    }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return (await res.json()) as FixSuggestion;
}

function buildGroundedFallbackAnswer(request: ChatRequest): ChatResponse {
  const q = request.question.toLowerCase();
  const ctx = request.context;

  if (!ctx) {
    if (q.includes("apa") || q.includes("ieee") || q.includes("format")) {
      return {
        answer:
          "For APA 7th, use Author, A. A. (Year). Title of article. Journal Name. https://doi.org/... with in-text markers like (Lee, 2021). For IEEE, use numbered brackets [1] in text and list references in citation order.",
        model_used: "fallback",
        grounded: false,
      };
    }
    if (q.includes("correlation") || q.includes("causation") || q.includes("wording")) {
      return {
        answer:
          "Reserve causal verbs ('causes', 'proves', 'eliminates') for randomised controlled trials. For surveys or observational studies, use honest phrasing like 'is associated with', 'predicts', or 'suggests a link between'.",
        model_used: "fallback",
        grounded: false,
      };
    }
    return {
      answer:
        "Check an essay and click any highlighted citation, and I can explain why it was flagged, quote what the paper actually found, or help you reword it honestly.",
      model_used: "fallback",
      grounded: false,
    };
  }

  const topQuote = ctx.evidence_quotes[0];
  const paperRef = ctx.paper_title
    ? `"${ctx.paper_title}"${ctx.paper_year ? ` (${ctx.paper_year})` : ""}`
    : ctx.citation_marker;

  if (q.includes("actually find") || q.includes("evidence") || q.includes("say")) {
    return {
      answer: topQuote
        ? `Based on ${paperRef}, the closest passage states: "${topQuote}"`
        : `Only limited metadata was available for ${paperRef}, so I can't quote a specific finding—please check the full paper directly.`,
      model_used: "fallback",
      grounded: Boolean(topQuote),
    };
  }

  if (q.includes("phrase") || q.includes("reword") || q.includes("honest") || q.includes("strong")) {
    return {
      answer: `${ctx.explanation} To stay faithful to the source, stick strictly to what the quoted evidence reports (avoid words like "proves" or "all" unless the study demonstrated that), or try the Reword tab in Fix it for me.`,
      model_used: "fallback",
      grounded: true,
    };
  }

  if (q.includes("apa") || q.includes("cite") || q.includes("format")) {
    const authors =
      ctx.paper_authors.length > 0 ? ctx.paper_authors.join(", ") : "Author";
    const year = ctx.paper_year ?? "n.d.";
    const title = ctx.paper_title ?? "Untitled paper";
    return {
      answer: `In APA 7th, cite this as: ${authors} (${year}). ${title}. Make sure your sentence accurately reflects the paper's actual finding rather than overstating it.`,
      model_used: "fallback",
      grounded: true,
    };
  }

  return {
    answer: topQuote
      ? `${ctx.explanation} Specifically, ${paperRef} notes: "${topQuote}"`
      : ctx.explanation,
    model_used: "fallback",
    grounded: true,
  };
}

export async function sendChatMessage(
  request: ChatRequest,
  config: ApiClientConfig
): Promise<ChatResponse> {
  if (config.useMock) {
    await delay(320);
    return buildGroundedFallbackAnswer(request);
  }

  const url = `${config.backendUrl.replace(/\/+$/, "")}/chat`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    // Graceful fallback if Helya hasn't pushed POST /chat yet
    if (res.status === 404) {
      return buildGroundedFallbackAnswer(request);
    }

    if (!res.ok) {
      throw new Error(await parseErrorMessage(res));
    }

    return (await res.json()) as ChatResponse;
  } catch (err) {
    if (err instanceof TypeError) {
      // Network unreachable: provide grounded local fallback instead of dead-ending
      return buildGroundedFallbackAnswer(request);
    }
    throw err;
  }
}

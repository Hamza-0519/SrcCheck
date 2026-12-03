import { MOCK_CHECK_RESPONSE } from "../data/mockData";
import type {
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

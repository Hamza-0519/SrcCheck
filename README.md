# CiteCheck — *"Does Your Source Actually Say That?"*

**Built with [ILMUcode](https://console.ilmu.ai) for ILMUcode: Jom Bina! (YTL AI Labs)**

CiteCheck verifies every cited sentence in a student's essay against the **real published paper** (reading the abstract and open-access **full-text PDF**), explains *why* a citation is accurate, overstated, contradicted, or unsupported, and lets the student **fix weak citations in 1 click**—combining **ILMU (`ilmu-mini-v3.3`)** with our **100% private two-model local AI stack**.

> *"Other tools tell students their citation is wrong. We show them why, and then help them fix it with an honest reword or a verified paper that actually says what they wrote."*

---

## Built with ILMUcode & ILMU API

- **Development with ILMUcode:** CiteCheck was developed during Build Week with assistance from **ILMUcode** (YTL AI Labs' coding platform API) for code generation, refactoring, testing, and documentation.
- **Cloud LLM Integration (`ilmu-mini-v3.3`):** Our OpenAI-compatible LLM judge, Compare Mode (*"Compare with ILMU"*), and coaching/Cito cloud fallback connect directly to **ILMU's API** (`https://api.ilmu.ai/v1`, model `ilmu-mini-v3.3`).

---

## Key Features

- **1-Click *Fix it for me* (Headline Feature):**
  - **Honest Reword:** Word-level diff highlighting overstated words (e.g., *"proves"*, *"causes"*, *"all students"*) and suggesting an accurate rewrite that matches what the paper actually found.
  - **Verified Better Sources:** Searches scholarly databases, cross-encoder reranks candidates, and **only** recommends real papers our judge verifies as `SUPPORTS` (never hallucinating references), ready to copy or swap in APA 7th / IEEE.
  - **Apply & Export:** Apply fixes inline (`FIXED ✓`), automatically update the References section (`NEW` / `REPLACED`), and copy or download the revised `.txt` draft.
- **100% Private Local Two-Model AI Stack:**
  - **4-Class Verifier:** Fine-tuned `DeBERTa-v3-base` (`yanfei01/citecheck-deberta-v3-base-4class`) natively predicting `SUPPORTS`, `CONTRADICTS`, `OVERSTATES`, and `NOT_MENTIONED` (plus `CANT_TELL` when evidence is insufficient).
  - **Local Coach & Mascot Model:** QLoRA fine-tuned `Qwen2.5-3B-Instruct` (`1.80 GB` Q4_K_M GGUF via Ollama) generating supportive coaching, honest rewords, and grounded Q&A—so student essays never need to leave the university's machine.
  - **Built-in Compare Mode (Demo Toggle):** Hidden *"Compare with ILMU"* switch in the top-right Settings menu lets judges benchmark our private local AI side-by-side against **ILMU** (`ilmu-mini-v3.3`).
- **Open-Access Full-Text PDF Reading (`backend/fulltext.py`):** Automatically fetches, parses, cleans, and caches open-access PDFs via OpenAlex / Unpaywall / arXiv so evidence comes from Results & Discussion passages rather than abstracts alone.
- **Interactive *Cito* Citation Copilot:** Reactive editorial mascot with proactive contextual tips, a step-by-step **Guided Fix Tour**, and grounded Q&A that refuses to invent facts outside the retrieved evidence.
- **Editorial Light & Dark Mode:** Clean split-screen Annotated Manuscript + Inspector UI with `.pdf` / `.docx` upload, multi-citation sentence grouping, and built-in 👍/👎 + fix-usage CSV export.

---

## How It Works

```text
Assignment (.txt / .pdf / .docx)
        │
        ▼
[1] Extract cited sentences + reference list            (backend/extract.py)
        │
        ▼
[2] Look up papers (OpenAlex / Semantic Scholar /       (backend/lookup.py
    Crossref) + fetch open-access full-text PDFs         + backend/fulltext.py)
        │
        ▼
[3] Retrieve top relevant evidence sentences            (backend/retrieve.py)
        │
        ▼
[4] Judge claim vs. evidence (4-class DeBERTa v2        (backend/judge_nli.py
    + local Qwen2.5-3B QLoRA coach, or ILMU compare)     + backend/coach_local.py)
        │
        ▼
[5] Fix it for me (flagged citations only):             (backend/fix.py)
    search → cross-encoder rerank → strict SUPPORTS check
        │
        ▼
Interactive Manuscript UI + 1-Click Apply + Cito Chat   (frontend/ + backend/chat.py)
```

---

## Evaluation Results

We benchmarked our Phase 1 baseline (**MiniLM v1**, 66M, 3-class), our Phase 2 upgraded verifier (**CiteCheck DeBERTa v2**, `yanfei01/citecheck-deberta-v3-base-4class`, 4-class, local), and a commercial cloud baseline (**Gemini** `gemini-3.5-flash-lite`). Full tables and confusion matrices live in [`ml/results/summary.md`](ml/results/summary.md) and [`ml/results/fix_threshold_notes.md`](ml/results/fix_threshold_notes.md).

### Phase 2 4-Class Benchmark (`nli_v2_dev.csv`, `n = 650` / Matched Subset `n = 40`)

| Judge | Split | Accuracy | Macro-F1 | `OVERSTATES` F1 | Hard-Neg False-`SUPPORTS` | Avg Time / Check | Runs Locally? |
|---|---|---:|---:|---:|---:|---:|---|
| **MiniLM v1** (66M, 3-class) | Full (`n=650`) | 45.1% | 0.380 | 0.000 | 42.3% (`55/130`) | 0.019s | Yes |
| **CiteCheck DeBERTa v2** (4-class) | Full (`n=650`) | **88.8%** | **0.879** | **0.964** | **2.3%** (`3/130`) | **0.094s** | **Yes** |
| **CiteCheck DeBERTa v2** (4-class) | Subset (`n=40`) | **87.5%** | **0.874** | **0.952** | 10.0% (`1/10`) | 0.094s | Yes |
| **Gemini** (`gemini-3.5-flash-lite`) | Subset (`n=40`) | 70.0% | 0.695 | 0.667 | 0.0% (`0/10`) | 3.915s | No (API) |

### Phase 1 SciFact Benchmark (`nli_dev.csv`, `n = 313` / Matched Subset `n = 30`)

| Judge | Split | Accuracy | Macro-F1 | Hard-Neg False-`SUPPORTS` |
|---|---|---:|---:|---:|
| **MiniLM v1** (66M, 3-class) | Full (`n=313`) | 73.2% | 0.715 | 34.3% (`23/67`) |
| **CiteCheck DeBERTa v2** (4-class) | Full (`n=313`) | **87.5%** *(88.2% 3-class mapped)* | **0.882** | **7.5%** (`5/67`) |
| **CiteCheck DeBERTa v2** (4-class) | Subset (`n=30`) | **86.7%** | **0.881** | 10.0% (`1/10`) |
| **Gemini** (`gemini-3.5-flash-lite`) | Subset (`n=30`) | 83.3% | 0.857 | 10.0% (`1/10`) |

- **Real Published Papers Essay (`data/mocks/real_assignment.txt`):** **9/9 (100%)** offline on DeBERTa v2, matching Gemini.
- **Fix-It Safety (`data/mocks/fix_judgments.csv`, `n = 50`):** Setting `FIX_CONFIDENCE_THRESHOLD=0.90` achieves **0** `OVERSTATES`/aim-only leaks while keeping all 7 high-confidence (`0.93–0.97`) true `SUPPORTS` candidates and cutting hard-negative false-`SUPPORTS` to **`0.8%` (`1/130`)**.

<p align="center">
  <img src="ml/results/comparison_v2.png" alt="3-Way Judge Comparison" width="48%" />
  <img src="ml/results/hard_neg_false_supports.png" alt="Hard-Negative False SUPPORTS Rate" width="48%" />
</p>

---

## Quick Start (Local Development)

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** (for the React + Vite frontend)
- *(Optional, for 100% offline coaching & Cito chat)* **[Ollama](https://ollama.com/)**

### 1. Backend Setup
```bash
git clone https://github.com/Hamza-0519/SrcCheck.git
cd SrcCheck

python -m venv .venv
# macOS / Linux:
source .venv/bin/activate
# Windows (PowerShell):
.venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

Copy `.env.example` to `.env` and fill in your settings (never commit `.env`):
```env
# Scholarly paper lookup (OpenAlex free key + polite-pool email)
OPENALEX_API_KEY=your_openalex_key
CONTACT_EMAIL=you@example.com

# Phase 2 Private AI models
NLI_MODEL_ID=yanfei01/citecheck-deberta-v3-base-4class
FIX_CONFIDENCE_THRESHOLD=0.90
USE_LOCAL_COACH=1
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_COACH_MODEL=citecheck-coach
FULL_TEXT=1
LLM_CACHE=1

# ILMU API (Compare Mode & cloud fallback — get your personal key at https://console.ilmu.ai)
LLM_API_KEY=sk-your_ilmu_api_key
LLM_BASE_URL=https://api.ilmu.ai/v1
LLM_MODEL=ilmu-mini-v3.3
LLM_RPM=60
```

### 2. Optional: Load the Local `Qwen2.5-3B` Coach Model in Ollama
If you have the exported `Qwen2.5-3B-Instruct.Q4_K_M.gguf` and `Modelfile` from `ml/notebooks/06_finetune_coach_lora.ipynb`:
```bash
ollama create citecheck-coach -f Modelfile
python -m backend.coach_local   # smoke test local coach + Cito chat
```
*(If Ollama isn't running, CiteCheck gracefully falls back to `LLM_API_KEY` or offline templates.)*

### 3. Start the Backend API
```bash
python -m uvicorn backend.api:app --reload --port 8000
```
- Health check: `http://localhost:8000/health`
- Interactive OpenAPI docs: `http://localhost:8000/docs`
- Pre-warm demo cache (optional, makes live demos sub-3s):
  ```bash
  python -m backend.warm_cache --judge both
  ```

### 4. Start the React Frontend
In a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.
- Works immediately in **Private CiteCheck AI** mode against `http://localhost:8000`.
- Click the top-right **Private AI ⚙** pill to toggle **Mock Mode** (preview UI without running FastAPI), configure a remote backend URL, or enable the **Demo: Compare with ILMU** view.

---

## Hosting (Vercel Frontend + Self-Hosted Backend)

- **Frontend (Vercel):** Import this repo on [Vercel](https://vercel.com/new), set **Root Directory** to `frontend`, and set environment variables:
  - `VITE_BACKEND_URL` = your public HTTPS backend URL (e.g., `https://<tunnel>.trycloudflare.com`, no trailing slash)
  - `VITE_USE_MOCK` = `false`
- **Backend (Docker or local venv + Cloudflare Tunnel):** See [`deploy/HOSTING.md`](deploy/HOSTING.md) for step-by-step instructions.

---

## Tests & Benchmarks

```bash
# Run full backend unit & API test suite
pytest -v

# Run controlled 32-case real-paper citation benchmark (data/test_set/real_citations.csv)
python -m backend.benchmark_citations --judge nli --output nli-citation-results.json

# Type-check & build production frontend bundle
cd frontend && npm run build
```

---

## Repository Structure

```text
SrcCheck/
├── backend/                  # FastAPI API, extraction, lookup, full-text PDF, retrieval, judges, fix & chat
│   ├── api.py                # POST /check, /check-file, /fix, /chat, GET /health
│   ├── extract.py            # APA/IEEE citation extraction + .pdf/.docx parsing
│   ├── lookup.py             # OpenAlex, Semantic Scholar, Crossref lookup + SQLite cache
│   ├── fulltext.py           # Open-access PDF download, text cleaning & caching
│   ├── retrieve.py           # Sentence-transformer evidence retrieval
│   ├── judge_nli.py          # 4-class DeBERTa verifier + local coach integration
│   ├── judge_llm.py          # Cloud LLM judge via ILMU API (Compare Mode & fallback)
│   ├── coach_local.py        # Local Qwen2.5-3B QLoRA/GGUF connector (Ollama + HF/PEFT)
│   ├── fix.py                # Alternative paper search, cross-encoder reranking & SUPPORTS filter
│   ├── chat.py               # Grounded Cito mascot Q&A endpoint
│   ├── pipeline.py           # Parallel orchestration & judge caching
│   └── benchmark_citations.py# Runner for data/test_set/real_citations.csv
├── frontend/                 # React 19 + Vite + TypeScript + Tailwind CSS v4 editorial web app
├── ml/
│   ├── notebooks/            # 01–04 (SciFact, 4-class dataset, DeBERTa fine-tuning, eval) & 05–06 (Coach LoRA)
│   └── results/              # Evaluation summary, threshold sweep notes, confusion matrices & charts
├── data/
│   ├── mocks/                # Sample essays, expected verdicts & Fix-it sweep CSV
│   └── test_set/             # Controlled real-paper citation benchmark (32 cases across 8 arXiv papers)
├── deploy/                   # Self-hosting guide (HOSTING.md) & slim API requirements
├── Dockerfile                # Container build for FastAPI backend
└── requirements.txt          # Full Python dependencies
```

---

## Ethics, Privacy & Limitations

### Ethics & Privacy
- **Assistive, not punitive:** CiteCheck coaches students on citing accurately; it never accuses students of plagiarism or misconduct.
- **Privacy-first by default:** Our local 4-class `DeBERTa` verifier and `Qwen2.5-3B` coach can run 100% locally so student drafts never need to leave the user's or university's machine.
- **Never invents references:** Alternative sources come exclusively from real scholarly databases and must pass strict `SUPPORTS` verification—otherwise CiteCheck honestly reports *no supporting paper found*.

### Known Limitations
- **Paywalled & non-open-access papers:** Full-text PDF reading relies on open-access copies (OpenAlex, Unpaywall, arXiv). For paywalled journals or books, CiteCheck falls back to the abstract and conservatively returns `CANT_TELL` when a claim depends on details only found inside the full paper.
- **Unindexed & non-academic sources:** Paper lookup queries OpenAlex, Semantic Scholar, and Crossref. Websites, blog posts, news articles, textbooks without DOIs, corporate/government reports, and Google Scholar-only grey literature often cannot be resolved and will return `CANT_TELL`.
- **Citation & reference formatting sensitivity:** Extraction supports standard APA (author-year) and IEEE (`[1]`) citations with a References/Bibliography list (plus inline per-section `Reference (APA):` blocks). Missing reference entries, misspelled author names, secondary citations (`as cited in`), or unusual custom styles can prevent matching a sentence to its paper.
- **Tables, figures & multi-paper synthesis:** Full-text extraction reads prose paragraphs from PDFs; statistics embedded inside complex tables or charts—or claims synthesized across multiple studies—may be missed by passage retrieval.
- **Cold-start latency & API rate limits:** First-time checks on uncached essays with many unique citations require live scholarly lookups, PDF downloads, and optional *"Fix it for me"* paper searches (which can take 1–3 minutes before SQLite caching brings repeat runs under 3 seconds).
- **Language & domain scope:** Both local models are trained primarily on English scientific/academic text; non-English essays and specialized legal or humanities citation styles are not yet supported.
- **Always verify against the original source:** Automated NLI and LLM judges can still make occasional mistakes—students should use the quoted passage as a starting point and read the source paper before submitting.

---

## Team

- **Helya** — Pipeline, Full-Text PDF Retrieval, Chat Endpoint & Deployment
- **Yanfei** — ML Track A (4-Class Dataset, `DeBERTa` Fine-Tuning & Evaluation)
- **Hamza** — React Frontend, Cito Copilot, ML Track B (`Qwen2.5-3B` Local Coach) & Pitch
- **Laith** — Real-Paper Citation Benchmark & Runner

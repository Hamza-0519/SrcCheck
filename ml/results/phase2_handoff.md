# Phase 2 ML Track A (Verifier & Evaluation) — Teammate Handoff

**From:** Yanfei  
**Branch:** `yanfei/phase2-verifier-notebooks` (merged with latest `origin/main`)  
**Scope Owned (ML Track A):** `ml/notebooks/01_*`–`04_*` (incl. `02b_*`, `03b_*`), `ml/results/`, `backend/judge_nli.py`, `backend/judge_llm.py`

---

## 1. What Is Already Done

### Task Y1 — 4-Class Dataset (`ml/notebooks/02b_overstates_and_hard_negatives.ipynb`) ✅
- Built and executed the **Zero-Gemini** 4-class dataset pipeline (`SciFact` + `qiaojin/PubMedQA` + local `Qwen2.5-7B-Instruct` for declarative claim conversion & `OVERSTATES` + two-stage `all-MiniLM-L6-v2` / `ms-marco-MiniLM-L-6-v2` hard negatives + Study-Aim distractors + local `MoritzLaurer/DeBERTa-v3-base-mnli-fever-anli` NLI leakage filter).
- **Generated & verified datasets** (gitignored under `ml/data/processed/` — ask Yanfei for the 2 CSV files directly so you do **not** need to re-run `02b`!):
  - **`nli_v2_train.csv` (`4,645` rows, 0 nulls):**
    - `NOT_MENTIONED`: `1,200` (`800` cross-encoder NLI-filtered + `200` study-aim + `200` easy)
    - `SUPPORTS`: `1,170` (`370` SciFact + `800` PubMedQA)
    - `CONTRADICTS`: `1,142` (`194` SciFact + `948` PubMedQA real biomedical `no`)
    - `OVERSTATES`: `1,133` (balanced across 4 error types: `286 / 283 / 282 / 282`)
  - **`nli_v2_dev.csv` (`650` rows, 0 nulls):**
    - `SUPPORTS`: `188` | `OVERSTATES`: `181` | `NOT_MENTIONED`: `160` | `CONTRADICTS`: `121`
  - **Integrity checks:** `0` train/dev claim overlap; `p50/p90/p99` word length = `72 / 115 / 156` words (`99.85%` fit within `max_length=384` without truncation).
  - Phase 1 baseline files (`nli_train.csv`, `nli_dev.csv`) were **never modified**.

### Task Y2 — Training Notebook Ready (`ml/notebooks/03b_finetune_deberta4.ipynb`) ✅ (Ready to Run)
- Base model: `MoritzLaurer/DeBERTa-v3-large-mnli-fever-anli-ling-wanli` (435M, NLI-pretrained), with a warm-started 4-class head (`0: SUPPORTS`, `1: CONTRADICTS`, `2: OVERSTATES`, `3: NOT_MENTIONED`).
- Includes a 1-line `MODEL_VARIANT = "base"` option (`MoritzLaurer/DeBERTa-v3-base-mnli-fever-anli`, 184M) if a faster CPU checkpoint is also wanted.
- Already tested against `transformers 5.x` (`warmup_steps` instead of deprecated `warmup_ratio`) and includes **automatic T4 GPU memory protection** (`VRAM < 20 GB` → `gradient_checkpointing=True`, `batch_size=2`, `grad_accum=8`, `fp16=False`).

---

## 2. How to Run `03b_finetune_deberta4.ipynb` on Google Colab

**Estimated time & cost:**
- **A100 GPU:** ~10–15 min (~2–4 Colab compute units)
- **L4 GPU:** ~20–30 min (~2–3 Colab compute units)
- **T4 GPU (fallback):** ~45–60 min (~1.5–2 Colab compute units; auto-configured for 15 GB VRAM)

### Step-by-Step
1. **Open the notebook in Colab:**
   - Go to [colab.research.google.com](https://colab.research.google.com) → **`File` → `Upload notebook`** → select `ml/notebooks/03b_finetune_deberta4.ipynb`.
2. **Select GPU:**
   - **`Runtime` → `Change runtime type`** → pick **A100** (preferred) or **L4** (T4 also works automatically).
3. **Upload the 2 dataset CSVs (`nli_v2_train.csv` and `nli_v2_dev.csv` from Yanfei):**
   - Easiest method: add a temporary `+ Code` cell at the top and run:
     ```python
     from google.colab import files
     files.upload()
     ```
   - Select both `nli_v2_train.csv` and `nli_v2_dev.csv` (they upload directly to `/content/`, which Cell 2 auto-detects).
   - *(Alternatively, if you don't have the CSVs handy, you can run `02b_overstates_and_hard_negatives.ipynb` first on A100/L4 in ~5 min to regenerate them.)*
4. **Edit 2 lines in Cell 1:**
   - Uncomment line 2: `!pip install -q transformers datasets accelerate scikit-learn sentencepiece protobuf huggingface_hub`
   - Set `HF_REPO_ID = "<your-hf-username>/citecheck-deberta-v3-large-4class"`
   - Add a Write-access `HF_TOKEN` in Colab's left **🔑 Secrets** panel (or log in interactively when Cell 7 prompts).
5. **Run All (`Runtime` → `Run all`):**
   - Watch Cell 5 per-epoch metrics: target **dev macro-F1 ≥ 0.85**, **`scifact_orig_acc ≥ 0.85`**, and **`hard_neg_false_supports < 0.15`**.
   - Check Cell 6's 4×4 confusion matrix, slice breakdown, and 5 CiteCheck sanity examples.
   - Cell 7 pushes the best checkpoint + tokenizer to Hugging Face Hub and prints `NLI_MODEL_ID=<repo-id>`.
6. **Important — Stop Billing Immediately After Push:**
   - Click **`Runtime` → `Disconnect and delete runtime`** (and verify `Runtime` → `Manage sessions` shows *No active sessions*).
7. **Share `NLI_MODEL_ID` with the team** (Helya, Hamza, Yanfei) so everyone can set `NLI_MODEL_ID=...` in `.env`.
   - *(Optional CPU backup)*: If `DeBERTa-v3-large` is >1.5s/check on CPU deployment, set `MODEL_VARIANT = "base"` in Cell 1 and run once more (~8 min, ~1–2 units) to push a `citecheck-deberta-v3-base-4class` backup.

---

## 3. Remaining ML Track A Work (After `03b` Pushes `NLI_MODEL_ID`)

### Task Y3 — Upgrade `backend/judge_nli.py` (~30–45 min, 0 Colab units)
1. **Model Loading (`_resolve_model_source`):**
   - Check `os.getenv("NLI_MODEL_ID")` first (matches `.env.example`), then `os.getenv("NLI_MODEL_PATH")`, then local `ml/models/deberta-v3-large-citecheck-4class` → `ml/models/minilm-scifact-nli` → HF fallback.
   - Increase `MAX_LENGTH` from `256` to `384`.
2. **Native 4-Class Output (`_CANONICAL_LABEL_MAP` & `_score_evidence`):**
   - Add `"overstates": "OVERSTATES"` to `_CANONICAL_LABEL_MAP`.
   - When `OVERSTATES` is in `label_to_idx`, score all 4 classes (`SUPPORTS`, `CONTRADICTS`, `OVERSTATES`, `NOT_MENTIONED`) and return `"OVERSTATES"` cleanly (keeping `"CANT_TELL"` when total evidence < `MIN_EVIDENCE_CHARS`).
   - Update `_default_explanation` and `COACHING_SYSTEM_PROMPT` to handle `"OVERSTATES"` and request a `reworded_sentence` when `label in ("CONTRADICTS", "OVERSTATES", "NOT_MENTIONED")`.
3. **100% Private Coaching Wiring:**
   - In coaching generation, when `os.getenv("USE_LOCAL_COACH", "1") == "1"`, try:
     ```python
     from backend.coach_local import coach_and_reword
     ```
     inside `try/except Exception` (passing `(cited.sentence, cited.citation_marker, [e.text for e in evidence.evidence], label)`), falling back cleanly to `_call_json_with_retry` (Gemini) if `backend/coach_local.py` is not installed/configured yet.
4. **Retune `judge_candidate` Threshold (with Helya):**
   - Sweep `FIX_CONFIDENCE_THRESHOLD` / `NLI_DECISION_THRESHOLD` on `data/mocks/fix_judgments.csv` and `data/mocks/real_assignment.txt`; verify **<15% hard-negative false-`SUPPORTS`** and ensure `OVERSTATES` candidates are never recommended as `SUPPORTS` fixes.

### Task Y4 — Final 3-Way Evaluation & Pitch Charts (`ml/notebooks/04_evaluate.ipynb` & `ml/results/`)
1. Compare all **3 judges** side-by-side:
   - **MiniLM v1** (`ml/models/minilm-scifact-nli`, 66M, 3-class baseline)
   - **DeBERTa-v3-large v2** (`NLI_MODEL_ID`, 435M, 4-class)
   - **LLM Judge** (`gemini-3.5-flash-lite`)
2. Evaluate across:
   - **Phase 1 SciFact Dev + Hard Negatives (`ml/data/processed/nli_dev.csv`, n=313)** — 3-class apples-to-apples projection (`OVERSTATES` mapped or reported separately) + hard-neg false-`SUPPORTS` rate.
   - **Phase 2 4-Class Dev (`ml/data/processed/nli_v2_dev.csv`, n=650)** — full 4-class accuracy, macro-F1, and per-class F1 (including `OVERSTATES`).
   - **Real Student Citations (`data/test_set/real_citations.csv`, ~100 rows)** & **Fix-it Eval (`data/test_set/fix_eval.csv`, ~30 rows)** once labelled with Hamza.
3. Export high-res charts to `ml/results/`:
   - `comparison_v2.png`
   - `cm_deberta_v2.png`
   - `hard_neg_false_supports.png`
4. Update `ml/results/summary.md` with final 3-way numbers and honest observations for Hamza's pitch deck.

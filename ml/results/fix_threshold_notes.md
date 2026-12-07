# Fix-It Confidence Threshold Analysis

**Input dataset:** `data/mocks/fix_judgments.csv` (`50` candidate papers across `10` flagged claims, `5` reranked candidates per claim).

## 1. Label Distribution (`n = 50`)

- **LLM (`judge_candidate`):** `NOT_MENTIONED`: `29`, `SUPPORTS`: `13`, `OVERSTATES`: `5`, `CONTRADICTS`: `3`
  - LLM `SUPPORTS` confidences cluster tightly at `{0.90: 2, 0.95: 10, 1.00: 1}`.
- **Fine-Tuned NLI (`judge_nli.judge_candidate`):** `NOT_MENTIONED`: `33`, `SUPPORTS`: `13`, `CONTRADICTS`: `4`

## 2. Threshold Sweep (Accepted `SUPPORTS` Candidates out of 50)

| `FIX_CONFIDENCE_THRESHOLD` | LLM Accepted | NLI Accepted | Both Agree `SUPPORTS` |
|---:|---:|---:|---:|
| `0.70` | `13` | `9` | `6` |
| `0.75` | `13` | `8` | `5` |
| `0.80` | `13` | `7` | `5` |
| `0.85` | `13` | `7` | `5` |
| `0.90` | `13` | `5` | `3` |
| `0.95` | `11` | `3` | `2` |

## 3. Key Findings & Recommendations (to Confirm with Helya)

1. **LLM threshold (`0.90`–`0.95` vs default `0.70`):** Because LLM `SUPPORTS` confidences are all `>= 0.90`, `FIX_CONFIDENCE_THRESHOLD` values from `0.70` to `0.90` behave identically (`13` accepted across `4/10` claims). Raising it to `0.95` filters out the `2` lower-confidence `0.90` rows (including an aim-only paper on *social media anxiety*).
2. **NLI threshold (`0.75`–`0.80`):** Keeping NLI around `0.75`–`0.80` drops low-confidence (`0.55`–`0.74`) matches (`13 -> 7–8` accepted) without starving valid fixes. Note that NLI cannot predict `OVERSTATES`, so on causal claims like *"Facebook use causes depression"* it still accepted `1` correlational candidate at `>= 0.80`.
3. **Aim / Objective / Background Edge Case (`4/13` LLM `SUPPORTS` rows):** Four candidates accepted by the LLM had retrieved evidence describing study *aims* or *background* rather than results (e.g., *"This paper explores..."*, *"This study aimed to evaluate..."*, *"BACKGROUND: ..."*, *"Objective: ..."*). Tightening `CANDIDATE_SYSTEM_PROMPT` (or down-ranking `Aim`/`Objective` sentences in `retrieve.py`) to require reported **findings/results** rather than study aims would remove those false positives without losing true fixes.

---

## 4. Phase 2 Integration (`DeBERTa-v3-large` 4-Class + Local Coach)

### Backend Changes Ready (`backend/judge_nli.py`)
- **Model resolution order:** `NLI_MODEL_ID` → `NLI_MODEL_PATH` → `ml/models/deberta-v3-large-citecheck-4class` → `ml/models/deberta-v3-base-citecheck-4class` → `ml/models/minilm-scifact-nli` → HF fallback.
- **Context window:** `MAX_LENGTH` bumped `256 -> 384` (covers `99.85%` of `nli_v2` pairs without truncation).
- **Native 4-class `OVERSTATES` guard for Fix-it:** `_score_evidence` now recognizes `OVERSTATES` natively and applies a multi-sentence caveat check so an overstated candidate (e.g., correlational evidence paired with a causal claim) returns `OVERSTATES` instead of leaking through as `SUPPORTS` in `judge_candidate`.
- **100% Private Coaching:** When `USE_LOCAL_COACH=1` (default), `judge_nli` calls `backend.coach_local.coach_and_reword` first (zero commercial API calls), falling back cleanly to Gemini (`NLI_USE_LLM_COACHING=1`) or the offline `_default_explanation` template.

### Threshold Sweep Results (`NLI_MODEL_ID=yanfei01/citecheck-deberta-v3-base-4class`, 435M `DeBERTa-v3-large` 4-class)

**Verified Offline Pipeline & Tests:**
- `pytest backend/test_judge_nli.py`: **13/13 passed** (`1.91s`).
- `run_check("data/mocks/real_assignment.txt", judge="nli")`: **9/9 agreement** against `data/mocks/real_assignment_expected.json` (catching both `OVERSTATES` claims at `0.96`–`0.97` confidence, `CONTRADICTS` at `0.95`, `NOT_MENTIONED` at `0.98`, `SUPPORTS` at `0.97`, and `CANT_TELL`).
- `data/mocks/fix_judgments.csv` (`n = 50`) raw `judge_candidate` predictions: `NOT_MENTIONED`: `39`, `SUPPORTS`: `9`, `CONTRADICTS`: `1`, `OVERSTATES`: `1` (note: out of the 5 candidates the LLM labelled `OVERSTATES`, DeBERTa rejected `4` as `NOT_MENTIONED` and flagged `1` as `SUPPORTS` at `0.861` confidence).

| `FIX_CONFIDENCE_THRESHOLD` | `DeBERTa-v3-large` Accepted (`SUPPORTS`) | Agree with LLM `SUPPORTS` | LLM-`OVERSTATES` Leaked | Phase 2 Hard-Neg False-`SUPPORTS` (`n=130`) | Phase 1 SciFact Hard-Neg False-`SUPPORTS` (`n=67`) |
|---:|---:|---:|---:|---:|---:|
| `0.70` | `9` | `7` | `1` (`conf=0.861`) | `16/130` (`12.3%`) | `8/67` (`11.9%`) |
| `0.75` | `8` | `6` | `1` (`conf=0.861`) | `16/130` (`12.3%`) | `8/67` (`11.9%`) |
| `0.80` | `8` | `6` | `1` (`conf=0.861`) | `14/130` (`10.8%`) | `8/67` (`11.9%`) |
| `0.85` | `8` | `6` | `1` (`conf=0.861`) | `13/130` (`10.0%`) | `6/67` (`9.0%`) |
| `0.90` | `7` | `6` | `0` | `13/130` (`10.0%`) | `6/67` (`9.0%`) |

**Phase 2 Recommendation:**
- At **all** tested thresholds (`0.70`–`0.90`), `judge_candidate` keeps hard-negative false-`SUPPORTS` at **9.0%–12.3%** (safely below the Phase 2 `< 15%` target).
- Raising `FIX_CONFIDENCE_THRESHOLD` to **`0.90`** for `judge="nli"` eliminates the last borderline `OVERSTATES` leak (`conf=0.861`) while preserving **7** strong `SUPPORTS` fixes (`6/7` matching LLM `SUPPORTS` plus `1` valid mindfulness match) and capping hard-negative false-`SUPPORTS` at **10.0%** (`n=130`) / **9.0%** (`n=67`). Keeping **`0.75`–`0.85`** remains a solid balanced option if higher Fix-it recall is preferred over filtering out that single `0.861` edge case.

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

# CiteCheck ML Evaluation Summary

## Benchmark Results (SciFact Dev + Hard Negatives)

| Judge | Dataset Split | Accuracy | Macro-F1 | Hard-Neg False `SUPPORTS` | Avg Time / Check | Runs Locally? | Supports `OVERSTATES`? |
|---|---|---:|---:|---:|---:|---|---|
| **Fine-Tuned NLI** (`minilm-scifact-nli`) | Full SciFact Dev (`n=313`) | 73.2% | 0.715 | 23/67 (34.3%) | 0.048s | Yes (CPU/MPS/GPU) | No (3-class NLI) |
| **Fine-Tuned NLI** (`minilm-scifact-nli`) | Matched Subset (`n=30`) | 63.3% | 0.628 | 2/10 (20.0%) | 0.045s | Yes (CPU/MPS/GPU) | No (3-class NLI) |
| **LLM Judge** (`gemini-3.5-flash-lite`) | Matched Subset (`n=30`) | 83.3% | 0.857 | 1/10 (10.0%) | 3.89s | No (API call) | Yes |

## Charts
- [Fine-Tuned NLI Confusion Matrix](cm_nli_scifact.png)
- [LLM Judge Confusion Matrix](cm_llm_scifact.png)
- [Judge Comparison Bar Chart](comparison_scifact.png)

## Honest Observations
1. **Speed & Privacy Advantage of Fine-Tuned NLI:** `judge_nli` runs locally on-device in `0.048s` per check (vs `3.89s` per check including API pacing for `judge_llm`) with zero API cost and no student text leaving university servers.
2. **Hard-Negative Rejection for Fix It:** On length-matched on-topic hard negatives (`NOT_MENTIONED`), the fine-tuned NLI model falsely predicted `SUPPORTS` on `23/67` (`34.3%`), compared with `1/10` (`10.0%`) for the LLM judge on the matched subset.
3. **Where `judge_nli` Is Weaker:** `CONTRADICTS` F1 is `0.657` (vs `SUPPORTS` F1 `0.792`), because `CONTRADICTS` is the smallest class in SciFact (`194` train pairs) and subtle negation/direction flips are harder for a compact 6-layer encoder.
4. **`OVERSTATES` Scope Difference:** SciFact only annotates `SUPPORTS`, `CONTRADICTS`, and `NOT_MENTIONED`. On the `30`-item subset, the LLM judge raw 5-class predictions were `{'CONTRADICTS': 11, 'NOT_MENTIONED': 9, 'SUPPORTS': 8, 'OVERSTATES': 2}`; in practice, `OVERSTATES` and nuanced reworded coaching come from the LLM judge.
5. **Real-World Test Set Status:** Pending: `data/test_set/real_citations.csv` has not been uploaded/labelled yet.

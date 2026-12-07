# CiteCheck Phase 2 ML Evaluation Summary

## Phase 2 4-Class Benchmark (`ml/data/processed/nli_v2_dev.csv`)

| Judge | Dataset Split | Accuracy | Macro-F1 | `OVERSTATES` F1 | Hard-Neg False `SUPPORTS` | Avg Time / Check | Runs Locally? | Supports `OVERSTATES`? |
|---|---|---:|---:|---:|---:|---:|---|---|
| **MiniLM v1** (`minilm-scifact-nli`, 66M) | Full 4-Class Dev (`n=650`) | 45.1% | 0.380 | 0.000 | 55/130 (42.3%) | 0.019s | Yes (Local) | No (3-class) |
| **DeBERTa-v3-large v2** (`yanfei01/citecheck-deberta-v3-base-4class`) | Full 4-Class Dev (`n=650`) | 88.8% | 0.879 | 0.964 | 3/130 (2.3%) | 0.094s | Yes (Local) | Yes (4-class) |
| **MiniLM v1** (Matched Subset) | 4-Class Subset (`n=40`) | 40.0% | 0.325 | 0.000 | 3/10 (30.0%) | 0.019s | Yes (Local) | No (3-class) |
| **DeBERTa-v3-large v2** (Matched Subset) | 4-Class Subset (`n=40`) | 87.5% | 0.874 | 0.952 | 1/10 (10.0%) | 0.094s | Yes (Local) | Yes (4-class) |
| **LLM Judge** (`gemini-3.5-flash-lite`) | 4-Class Subset (`n=40`) | 70.0% | 0.695 | 0.667 | 0/10 (0.0%) | 3.915s | No (API call) | Yes |

## Phase 1 SciFact Dev Benchmark (`ml/data/processed/nli_dev.csv`)
> Note: SciFact only annotates 3 labels (`SUPPORTS`, `CONTRADICTS`, `NOT_MENTIONED`). Mapping 4-class `OVERSTATES` predictions to `NOT_MENTIONED` gives DeBERTa v2 `88.2%` (full `n=313`) and Gemini `83.3%` (subset `n=30`).

| Judge | Dataset Split | Raw Accuracy | Macro-F1 | `OVERSTATES` F1 | Hard-Neg False `SUPPORTS` | Avg Time / Check | Runs Locally? | Supports `OVERSTATES`? |
|---|---|---:|---:|---:|---:|---:|---|---|
| **MiniLM v1** (`minilm-scifact-nli`, 66M) | Full SciFact Dev (`n=313`) | 73.2% | 0.715 | 0.000 | 23/67 (34.3%) | 0.015s | Yes (Local) | No (3-class) |
| **DeBERTa-v3-large v2** (Raw 4-class) | Full SciFact Dev (`n=313`) | 87.5% | 0.882 | 0.000 | 5/67 (7.5%) | 0.087s | Yes (Local) | Yes (4-class) |
| **MiniLM v1** (Matched Subset) | SciFact Subset (`n=30`) | 63.3% | 0.628 | 0.000 | 2/10 (20.0%) | 0.015s | Yes (Local) | No (3-class) |
| **DeBERTa-v3-large v2** (Matched Subset) | SciFact Subset (`n=30`) | 86.7% | 0.881 | 0.000 | 1/10 (10.0%) | 0.087s | Yes (Local) | Yes (4-class) |
| **LLM Judge** (`gemini-3.5-flash-lite`) | SciFact Subset (`n=30`) | 83.3% | 0.857 | 0.000 | 1/10 (10.0%) | 3.894s | No (API call) | Yes |

## DeBERTa v2 Breakdown by `nli_v2_dev` Slice

| Slice | N | MiniLM v1 Acc | DeBERTa v2 Acc |
|---|---:|---:|---:|
| `easy_negative` | 30 | 93.3% | 100.0% |
| `pubmedqa` | 100 | 42.0% | 67.0% |
| `scifact_overstates` | 134 | 0.0% | 95.5% |
| `scifact_orig` | 209 | 75.6% | 86.6% |
| `hard_negative_crossenc` | 100 | 36.0% | 94.0% |
| `hard_negative_aim` | 30 | 96.7% | 100.0% |
| `pubmedqa_overstates` | 47 | 0.0% | 100.0% |

## Phase 2 Charts
- [3-Way Judge Comparison](comparison_v2.png)
- [DeBERTa v2 4x4 Confusion Matrix](cm_deberta_v2.png)
- [Hard-Negative False-SUPPORTS Rate](hard_neg_false_supports.png)

### Phase 1 Baseline Charts
- [MiniLM v1 Confusion Matrix](cm_nli_scifact.png)
- [LLM Judge Confusion Matrix](cm_llm_scifact.png)
- [Phase 1 Comparison Chart](comparison_scifact.png)

## Honest Observations
1. **Own-AI Parity with Commercial LLM:** DeBERTa-v3-large v2 achieves `88.8%` 4-class accuracy (`0.879` macro-F1) on `nli_v2_dev.csv` (`n=650`), up from MiniLM v1's `45.1%` (`0.380` macro-F1), while running locally in `0.094s`/check with zero API cost.
2. **Hard-Negative Rejection for Fix-it Safety:** False-`SUPPORTS` on Phase 1 SciFact hard negatives dropped from `34.3%` (MiniLM v1) to `7.5%` (DeBERTa v2), and on Phase 2 cross-encoder/study-aim hard negatives stands at `2.3%` (`3/130`).
3. **Native 4-Class `OVERSTATES` + Stronger `CONTRADICTS`:** `CONTRADICTS` F1 rose from `0.657` (MiniLM v1) to `0.847` (DeBERTa v2 on SciFact) / `0.770` (on `nli_v2_dev`), and DeBERTa v2 natively detects `OVERSTATES` at `0.964` F1.
4. **Real-World Test Set Status:** Pending: `data/test_set/real_citations.csv` has not been uploaded/labelled yet. | Pending: `data/test_set/fix_eval.csv` has not been uploaded/labelled yet.

# 2-Minute ML Demo Video Script (Yanfei — ML Track A Lead)

*Target length: ~315 spoken words (~2 minutes at a natural pace).*

---

Hi everyone, I'm Yanfei, the ML Verifier & Evaluation Lead for CiteCheck. Universities often can't send unpublished student essays to commercial LLM APIs — yet lightweight off-the-shelf NLI models miss subtle errors like **overclaiming** and get fooled by on-topic distractors.

In Phase 1, we started with a compact 66M 3-class `MiniLM2` baseline (`73.2%` on SciFact dev) and immediately caught a classic ML pitfall: positive rationales averaged ~330 characters while full-abstract negatives averaged ~1,340, letting the model cheat on length. Matching sentence lengths fixed that shortcut, but MiniLM still suffered **34.3% false-`SUPPORTS`** on hard negatives and couldn't detect `OVERSTATES`.

So in Phase 2, we built a **4,645-pair balanced 4-class training set** (`SUPPORTS`, `CONTRADICTS`, `OVERSTATES`, `NOT_MENTIONED`). We combined SciFact with PubMedQA biomedical contradictions, generated synthetic `OVERSTATES` across four real student error patterns — correlation-to-causation, hedging-to-certainty, small-sample overgeneralization, and effect-size inflation — and mined two-stage cross-encoder and study-aim hard negatives filtered for NLI leakage.

On top of that, we fine-tuned a **435M 4-class `DeBERTa-v3-large`** model (`yanfei01/citecheck-deberta-v3-base-4class`) with a warm-started head and a 384-token window.

The results match or beat commercial APIs **100% locally**:
- On our **650-pair 4-class dev set**, accuracy jumped from MiniLM's **45.1% to 88.8%** (`0.879` macro-F1), with **`0.964` F1 on `OVERSTATES`** — running in **94 milliseconds per check** at zero API cost.
- On the **SciFact matched subset**, our local model scored **86.7%** versus Gemini 3.5 Flash-Lite's **83.3%** (and **87.5% vs. 70.0%** on the 4-class subset).
- Most critically for **Fix it for me**, hard-negative false-`SUPPORTS` dropped from **34.3% to 7.5%** on SciFact and **42.3% to 2.3%** on Phase 2 cross-encoder hard negatives.

End-to-end on our real assignment benchmark (`real_assignment.txt`), our `judge="nli"` pipeline scored **9 out of 9** — and paired with Hamza's local fine-tuned Qwen coach, Private Mode runs completely offline with zero commercial API calls. Thank you!

---

## Visual Cues While Recording
- **Paragraphs 1–2:** Show Phase 1 baseline vs. Phase 2 motivation (`ml/results/comparison_scifact.png` or `02b_overstates_and_hard_negatives.ipynb`)
- **Paragraph 4 (bullet 1–2):** Flash [comparison_v2.png](comparison_v2.png) & [cm_deberta_v2.png](cm_deberta_v2.png)
- **Paragraph 4 (bullet 3):** Flash [hard_neg_false_supports.png](hard_neg_false_supports.png) (pointing to the `< 15%` red target line)
- **Paragraph 5:** Switch to the live CiteCheck UI in **Private CiteCheck AI** mode running `real_assignment.txt` (catching `OVERSTATES` + `CONTRADICTS`)

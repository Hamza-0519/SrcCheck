# 2-Minute ML Demo Video Script (Yanfei — ML Lead)

*Target length: ~300 words (~2 minutes at a natural speaking pace).*

---

Hi everyone, I'm Yanfei, the ML Lead for CiteCheck. Our citation judge is built around a **dual-judge architecture** so users never have to choose between nuance and privacy.

First, for day-one accuracy and student coaching, we use an **LLM judge** powered by Gemini 3.5 Flash-Lite. It classifies each citation into five verdicts — `SUPPORTS`, `CONTRADICTS`, `OVERSTATES`, `NOT_MENTIONED`, or `CANT_TELL` — quotes the exact evidence, and writes a plain-English explanation plus a safer reworded sentence whenever a claim goes too far.

Second, because universities may not want student assignments sent to commercial APIs, we trained our own **local fine-tuned NLI model** on top of `MiniLM2-L6-H768`. We prepared **SciFact** into claim-evidence pairs and added **hard negatives** — abstracts on the exact same topic retrieved with sentence embeddings that do not actually support the claim.

During development, we caught a subtle ML pitfall: SciFact's positive rationales averaged ~330 characters, while full-abstract negatives averaged ~1,340 characters, letting the model cheat on length. We fixed this by extracting just the two closest sentences per negative abstract, matching lengths across every class before re-training.

On the **313-pair SciFact dev set** with length-matched hard negatives, our local NLI model reaches **73.2% accuracy** and **0.715 macro-F1** at **48 milliseconds per check** — completely offline and zero cost. On a matched 30-pair subset, the LLM judge scores **83.3% accuracy** and **0.857 macro-F1** while uniquely catching `OVERSTATES`, and on our real assignment test both judges agreed on **6 out of 6** NLI-class citations.

Finally, our **Fix it for me** feature runs candidate papers through a strict `judge_candidate` verifier and only recommends sources labelled `SUPPORTS`, never inventing references. Thank you!

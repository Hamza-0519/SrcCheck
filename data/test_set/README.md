# Real-paper citation benchmark

`real_citations.csv` contains 32 authored citation claims based on eight public
computer-science papers. Each paper contributes one case per verdict. The source
links identify the arXiv versions used. `evidence_text` paraphrases the source
abstract and stays fixed across the four claims for each paper.

| Label | Rubric |
| --- | --- |
| `SUPPORTS` | The supplied evidence licenses the claim as written. |
| `CONTRADICTS` | The supplied evidence explicitly conflicts with a claim detail. |
| `OVERSTATES` | A result in the evidence is extended beyond its tested scope. |
| `NOT_MENTIONED` | The supplied evidence leaves the asserted detail unresolved. |

`label` records the first-pass annotation. A second reviewer can record the
agreed label in `final_label`. Use `--reviewed-only` to evaluate adjudicated
rows. The current dataset uses authored examples and first-pass labels, so its
scores describe this controlled benchmark. The eight shared evidence passages
also make claims within a paper correlated.

Run from the repository root:

```sh
python -m backend.benchmark_citations --validate-only
python -m backend.benchmark_citations --judge nli --output nli-citation-results.json
python -m backend.benchmark_citations --judge llm --output llm-citation-results.json
```

Use the backend dependencies in `deploy/requirements-api.txt`. Set
`NLI_MODEL_ID` or `NLI_MODEL_PATH` to select the checkpoint for an NLI run.
The LLM run uses the project's `LLM_API_KEY`, `LLM_MODEL` and `LLM_BASE_URL`
configuration and sends the authored claims and public-paper evidence to the
configured provider. The benchmark feeds each judge the same fixed evidence,
so the scores measure verdict classification in isolation from extraction,
retrieval, coaching, and replacement-source selection.

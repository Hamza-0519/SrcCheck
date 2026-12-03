"""FastAPI app. Owner: Helya.

Run (from the repo root, with the venv active):
    uvicorn backend.api:app --reload
Then open http://localhost:8000/docs to try every endpoint in the browser.
"""
from __future__ import annotations

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from backend.chat import answer_question
from backend.extract import read_upload
from backend.pipeline import run_check, run_fix
from backend.schemas import (ChatRequest, ChatResponse, CheckRequest, CheckResponse, FixRequest,
                             FixSuggestion)

app = FastAPI(title="CiteCheck API", version="0.1")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/check", response_model=CheckResponse)
def check(req: CheckRequest) -> dict:
    if not req.text.strip():
        raise HTTPException(400, "Text is empty.")
    return run_check(req.text, judge=req.judge, find_fixes=req.find_fixes)


@app.post("/check-file", response_model=CheckResponse)
async def check_file(
    file: UploadFile = File(...),
    judge: str = Form("llm"),
    find_fixes: bool = Form(True),
) -> dict:
    if judge not in ("llm", "nli", "both"):
        raise HTTPException(400, "judge must be 'llm', 'nli' or 'both'.")
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File too large (max 10 MB).")
    try:
        text = read_upload(data, file.filename or "")
    except ValueError as e:
        raise HTTPException(400, str(e))
    if not text.strip():
        raise HTTPException(400, "Couldn't read any text from that file (is it a scanned PDF?).")
    return run_check(text, judge=judge, find_fixes=find_fixes)


@app.post("/fix", response_model=FixSuggestion)
def fix(req: FixRequest) -> dict:
    return run_fix(req.cited_sentence, req.verdict)


@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> dict:
    """Mascot Q&A grounded on the selected citation (context=None for general citing questions)."""
    if not req.question.strip():
        raise HTTPException(400, "Question is empty.")
    return answer_question(req)

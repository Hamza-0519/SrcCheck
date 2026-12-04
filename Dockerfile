# CiteCheck backend (FastAPI) container. Owner: Helya.
# Works on Hugging Face Spaces (Docker SDK, port 7860), Render, Railway, or locally:
#   docker build -t citecheck-api .
#   docker run --rm -p 7860:7860 --env-file .env -v citecheck-cache:/app/cache citecheck-api
# API keys come from environment variables / host secrets, never from the image.
FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.hf-cache \
    TOKENIZERS_PARALLELISM=false \
    PORT=7860 \
    CACHE_PATH=/app/cache/cache.sqlite

# Hugging Face Spaces runs the container as user 1000
RUN useradd -m -u 1000 user
WORKDIR /app

# CPU-only PyTorch first (the default wheel pulls ~2 GB of CUDA libraries we don't use)
RUN pip install torch --index-url https://download.pytorch.org/whl/cpu
COPY deploy/requirements-api.txt .
RUN pip install -r requirements-api.txt

# Bake the small models into the image so the first request doesn't download them
RUN python -c "from sentence_transformers import SentenceTransformer, CrossEncoder; \
SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2'); \
CrossEncoder('cross-encoder/ms-marco-MiniLM-L-6-v2'); \
CrossEncoder('cross-encoder/nli-MiniLM2-L6-H768')"

COPY backend/ backend/
# The cache lives in /app/cache (mount a volume there to keep it across restarts); never baked in
RUN rm -f backend/cache.sqlite && mkdir -p /app/cache && chown -R user:user /app
USER user

EXPOSE 7860
CMD ["sh", "-c", "uvicorn backend.api:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1"]

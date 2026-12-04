# Hosting the CiteCheck backend from your own computer

The backend runs on your machine. A free Cloudflare quick tunnel then gives it a public
`https://…trycloudflare.com` address that the Vercel frontend (and classmates) can reach.
It works only while your computer is on and both terminals stay open.

## 1. One-time setup

1. Install **Docker Desktop** (https://www.docker.com/products/docker-desktop/) and start it.
2. Install **cloudflared**:
   - Mac: `brew install cloudflared`
   - Windows: `winget install --id Cloudflare.cloudflared`
3. Put a `.env` file in the repo root with the API keys. Copy `.env.example` and fill in at
   least `LLM_API_KEY` and `OPENALEX_API_KEY`. Get the key values from Helya privately:
   never paste them in GitHub, Discord or the frontend.

## 2. Start the backend (terminal 1)

From the repo root (on `main`, after `git pull`):

```bash
docker build -t citecheck-api .
docker run --rm -p 7860:7860 --env-file .env -v citecheck-cache:/app/cache citecheck-api
```

- The first build takes about 5 minutes and makes a ~4 GB image.
- Wait for `Uvicorn running on http://0.0.0.0:7860`. Check it at http://localhost:7860/health,
  which should return `{"status":"ok"}`. API docs are at http://localhost:7860/docs.
- The container needs about 1 GB of RAM. The `citecheck-cache` volume keeps cached lookups and
  judge answers when you restart the container.

**No Docker?** Run it straight from the venv instead (same API, port 8000):

```bash
python -m uvicorn backend.api:app --host 0.0.0.0 --port 8000
```

and use `http://localhost:8000` in step 3.

## 3. Make it public (terminal 2)

```bash
cloudflared tunnel --url http://localhost:7860
```

It prints a URL like `https://random-words.trycloudflare.com`.

- Test it: `https://random-words.trycloudflare.com/health`
- Set `VITE_BACKEND_URL` to that URL in Vercel (Project → Settings → Environment Variables), then
  redeploy the frontend. For local frontend dev, put it in `frontend/.env.local` instead.
- The URL **changes every time** you restart cloudflared, so update Vercel each time.
  Keep the tunnel running for the whole demo or testing session.

## 4. Before a demo

Warm the cache so the demo essays answer in seconds:

```bash
docker exec -it $(docker ps -q --filter ancestor=citecheck-api) python -m backend.warm_cache --judge both
```

## Endpoints

| Method | Path | Body |
|---|---|---|
| GET | `/health` | none |
| POST | `/check` | `{"text": "...", "judge": "llm"/"nli"/"both", "find_fixes": true}` |
| POST | `/check-file` | form-data: `file`, `judge`, `find_fixes` |
| POST | `/fix` | `{"cited_sentence": {...}, "verdict": {...}}` |
| POST | `/chat` | see team doc Section 5.3 |

CORS allows any origin, so the Vercel site can call the backend directly.

## Notes

- **Gemini free tier:** about 15 requests a minute. A cold `/check` on a 9-citation essay takes
  about 40 s; a cached one takes about 1–3 s. If Gemini returns 429 repeatedly, the backend
  pauses LLM calls for 10 minutes and answers CANT_TELL. Wait, or use `judge: "nli"`.
- **Fully private mode:** set `NLI_USE_LLM_COACHING=0` in `.env` and use `judge: "nli"`. Then no
  essay text is sent to any API (paper lookups still query OpenAlex/Crossref by title).
- **Stop:** press Ctrl+C in both terminals.

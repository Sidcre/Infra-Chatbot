# Infra Runbook Assistant

A RAG (Retrieval-Augmented Generation) chatbot for infrastructure troubleshooting. Ask questions like **"why is my nginx returning 502?"** or **"how do I find which process is using port 8080?"** — or paste an entire error log / stack trace — and get a grounded answer with **citations to the exact documentation section** it came from.

## How it works

```
question / pasted log
        │
        ▼
  log-signature extraction          (error codes, ECONNREFUSED, OOM, exit 137 …)
        │
        ▼
  hybrid retrieval: vector + keyword
  (all-MiniLM-L6-v2, 384-dim,        ← runs fully locally, no API
   cosine similarity + token overlap)
        │
        ▼
  top-k doc chunks + metadata        (source, title, section, URL)
        │
        ▼
  LLM via OpenRouter                 ← the only external API call
  answer + [1][2] citations
```

- **Embeddings are local and free** — `Xenova/all-MiniLM-L6-v2` via transformers.js, no key needed.
- **LLM generation uses OpenRouter** — set one key, pick any model (free tiers work).
- **Graceful degradation** — if the LLM is unreachable or the key is wrong, the app still returns a retrieval-only answer with citations instead of an error page.
- Knowledge base (free public docs): **Nginx, Docker, Linux man pages, Cloudflare**.

## Quickstart (local)

```bash
# 1. install
npm install

# 2. create a free Postgres database (e.g. https://neon.tech) and set .env
cp .env.example .env
#    DATABASE_URL="postgresql://..."   <- pooled connection string from Neon
#    OPENROUTER_API_KEY="sk-or-v1-..." <- free key from https://openrouter.ai/keys

# 3. create tables and ingest the knowledge base (~250 chunks, a few minutes)
npm run db:push
npm run ingest

# 4. run
npm run dev
```

Prefer zero external services for local dev? Use SQLite: see `prisma/schema.sqlite.prisma` (header comment explains the switch).

## Deploy to Vercel

1. Push this folder to a GitHub repo.
2. In Vercel: **New Project → Import** the repo.
3. **Environment Variables** (Project → Settings → Environment Variables):
   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | your Neon / Vercel Postgres **pooled** connection string |
   | `OPENROUTER_API_KEY` | your OpenRouter key |
   | `OPENROUTER_MODEL` | *(optional)* e.g. `meta-lllama/llama-3.3-70b-instruct:free` |
4. Deploy. `postinstall` runs `prisma generate`, the build needs nothing else.
5. Ingest the knowledge base **once from your machine** (Vercel functions shouldn't do it):
   ```bash
   # with the same DATABASE_URL in your local .env
   npm run ingest
   ```

Notes on serverless behavior:
- The embedding model (~20 MB, q8 quantized) downloads on the first request after a cold start — expect the first answer to take 10–30 s, subsequent ones ~1 s. Bump the function memory to 1024 MB in Vercel settings if you see OOMs.
- `/api/chat` declares `maxDuration = 60`, within the Hobby-plan limit.

## API

| Endpoint | Purpose |
|---|---|
| `POST /api/chat` | `{ message, mode?: "ask" \| "log" \| "auto", conversationId? }` → `{ answer, citations[], signals, conversationId, degraded }` |
| `GET /api/kb` | knowledge-base stats (sources, pages, chunks) |
| `GET /api/conversations` | list saved conversations with messages |
| `DELETE /api/conversations?id=` | delete one |

## Project structure

```
prisma/schema.prisma            Postgres schema (Source, DocChunk, Conversation, Message)
scripts/ingest-kb.ts            ingestion: fetch docs → chunk → embed → store
scripts/extract-lib.ts          HTML/markdown → clean section-aware blocks
src/lib/rag.ts                  embeddings, hybrid retrieval, log analysis, prompts
src/lib/llm.ts                  OpenRouter client
src/app/api/chat/route.ts       RAG endpoint (retrieval → LLM → citations)
src/app/page.tsx                chat UI with citation cards
```

## Ideas to extend (good interview talking points)

- Swap the in-memory vector cache for **pgvector** (`ALTER TABLE ... USING vector(384)`) — same math, indexed ANN search.
- Re-ranking stage (cross-encoder) between retrieval and generation.
- Streaming answers (SSE) instead of a single JSON response.

## License & attribution

Documentation content belongs to its respective sources (nginx.org, docs.docker.com, man-pages, Cloudflare) and is fetched live at ingestion time. Generated answers cite every source used.

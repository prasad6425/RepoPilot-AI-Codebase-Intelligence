# RepoPilot — AI-Powered Codebase Intelligence Platform

RepoPilot is a full-stack MERN application that lets developers import any public GitHub repository or ZIP archive, then explore, search, and understand the codebase through AI-powered analysis. It combines a Monaco-based code viewer, an interactive dependency graph, and a RAG (Retrieval-Augmented Generation) chat interface grounded in the actual source files.

---

## Problem Statement

Onboarding to an unfamiliar codebase is slow and frustrating. Developers spend hours reading files, tracing call chains, and searching for where a feature lives — before writing a single line of code.

RepoPilot solves this by:

- Indexing every file in a repository into searchable chunks.
- Letting developers ask plain-English questions and receive answers cited to exact file lines.
- Visualising module-level dependency graphs so architecture is immediately clear.
- Providing a VS Code-quality editor so files can be read in context without leaving the browser.

---

## Features

| Feature | Description |
|---|---|
| GitHub import | Paste any public GitHub URL — files are fetched via the GitHub zipball API |
| ZIP upload | Drag-and-drop or browse a local `.zip` archive (up to 100 MB) |
| Background indexing | Files are parsed, chunked, and embedded in a background job; the UI shows live status |
| Monaco editor | Full syntax highlighting for JavaScript, Python, and plain text powered by VS Code's editor engine |
| File tree + search | Collapsible directory tree with instant file-path search |
| Dependency graph | Interactive React Flow diagram of inter-file imports with language filters and fit-to-view |
| AI chat (RAG) | Ask questions in plain English; answers are grounded in retrieved code chunks with clickable source citations |
| Hybrid search | BM25 keyword retrieval fused with vector (semantic) search via Reciprocal Rank Fusion |
| Degraded mode | If vector search is unavailable, the system falls back to keyword-only and flags the response |
| Multi-session chat | Create, switch between, and delete named chat sessions per repository |
| JWT authentication | Secure cookie-based auth; all repository and chat data is user-scoped |
| Responsive UI | Works on desktop and tablet; full-screen editor and dependency views |

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite 5 |
| Styling | Tailwind CSS 3 |
| Code editor | Monaco Editor (`@monaco-editor/react`) |
| Graph visualisation | React Flow 11 |
| HTTP client | Axios |
| Backend | Node.js 18+ + Express 4 |
| Database | MongoDB (local or Atlas) + Mongoose 8 |
| Authentication | JWT (jsonwebtoken) + bcrypt + HttpOnly cookies |
| File handling | Multer (upload) + adm-zip (extraction) |
| AI / LLM | Groq API (`llama-3.3-70b-versatile`) or OpenAI-compatible |
| Embeddings | OpenAI Embeddings API (`text-embedding-3-small`) |
| Keyword retrieval | Local BM25 |
| Vector retrieval | Local cosine scoring |
| Rank fusion | Reciprocal Rank Fusion (RRF) implemented in-process |
| Code parsing | `@babel/parser` (JavaScript AST), Python ast worker |
| Testing | Jest 30 + Babel-Jest |

---

## Architecture

```
Browser
  │
  ├─ React SPA (Vite dev server :5173)
  │    ├─ AuthContext  — JWT session via HttpOnly cookie
  │    ├─ useRepositories / useRepository — data hooks
  │    ├─ useChat — RAG chat state machine
  │    └─ Monaco Editor / React Flow
  │
  │  /api/* proxied to :5000
  │
  └─ Express API (:5000)
       ├─ POST /api/auth/*          — register, login, logout, me
       ├─ GET|POST|DELETE /api/repositories/*
       │    ├─ GitHub import  → githubImport.js (GitHub zipball API)
       │    ├─ ZIP upload     → archiveExtractor.js (adm-zip)
       │    └─ Background job → indexingJob.js
       │         ├─ chunkBuilder.js  — splits files into semantic chunks
       │         ├─ embeddingService.js — calls OpenAI Embeddings API
       │         └─ CodeChunk saved to MongoDB with embedding vector
       ├─ GET|POST|DELETE /api/chat/*
       │    └─ chatService.js (RAG pipeline)
       │         ├─ bm25Service.js   — local BM25
       │         ├─ vectorService.js — local cosine
       │         ├─ rrfService.js    — Reciprocal Rank Fusion
       │         └─ llmProvider.js   — Groq / OpenAI chat completion
       └─ POST /api/search/*         — standalone keyword / semantic / hybrid
```

### RAG Pipeline (per chat message)

1. User question → `bm25Service` (keyword) + `vectorService` (semantic) run concurrently.
2. Results fused by `rrfService` (RRF, k = 60).
3. Top-K chunks injected into a structured system prompt.
4. `llmProvider` calls Groq (or OpenAI) with the prompt + conversation history.
5. Answer parsed for `[file:line-line]` citation markers; citations validated against retrieved chunks.
6. Response + citations persisted to `ChatMessage`; returned to client.

---

## Folder Structure

```
repopilot/
├── frontend/
│   ├── index.html
│   ├── vite.config.js          # dev server + /api proxy to :5000
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── .env                    # VITE_API_URL
│   └── src/
│       ├── main.jsx
│       ├── App.jsx             # BrowserRouter + route tree
│       ├── index.css           # Tailwind directives + custom utilities
│       ├── components/
│       │   ├── chat/
│       │   │   └── ChatPanel.jsx
│       │   ├── FileTree.jsx
│       │   ├── ImportGithubDialog.jsx
│       │   ├── ImportZipDialog.jsx
│       │   ├── Navbar.jsx
│       │   ├── ProtectedRoute.jsx
│       │   ├── RepoCard.jsx
│       │   └── StatusBadge.jsx
│       ├── context/
│       │   └── AuthContext.jsx
│       ├── hooks/
│       │   ├── useChat.js
│       │   ├── useRepositories.js
│       │   └── useRepository.js
│       ├── layouts/
│       │   └── MainLayout.jsx
│       ├── pages/
│       │   ├── LandingPage.jsx
│       │   ├── LoginPage.jsx
│       │   ├── RegisterPage.jsx
│       │   ├── DashboardPage.jsx
│       │   ├── RepoPage.jsx        # editor + file tree + chat panel
│       │   └── DependencyPage.jsx  # React Flow dependency graph
│       └── services/
│           ├── api.js              # Axios instance + error normaliser
│           ├── authService.js
│           ├── chatService.js
│           └── repositoryService.js
│
└── backend/
    ├── src/
    │   ├── server.js           # entry point — connects DB, starts Express
    │   ├── app.js              # middleware stack + route mounting
    │   ├── config/
    │   │   └── db.js           # Mongoose connection
    │   ├── controllers/
    │   │   ├── authController.js
    │   │   ├── chatController.js
    │   │   ├── repositoryController.js
    │   │   └── searchController.js
    │   ├── middleware/
    │   │   ├── authMiddleware.js   # JWT cookie guard
    │   │   ├── errorMiddleware.js
    │   │   ├── notFoundMiddleware.js
    │   │   └── uploadMiddleware.js # Multer (memory storage, 100 MB limit)
    │   ├── models/
    │   │   ├── User.js
    │   │   ├── Repository.js
    │   │   ├── RepoFile.js
    │   │   ├── CodeChunk.js        # stores embedding vector
    │   │   ├── IndexJob.js
    │   │   ├── ChatSession.js
    │   │   └── ChatMessage.js
    │   ├── routes/
    │   │   ├── authRoutes.js
    │   │   ├── chatRoutes.js
    │   │   ├── healthRoutes.js
    │   │   ├── repositoryRoutes.js
    │   │   └── searchRoutes.js
    │   ├── services/
    │   │   ├── chat/
    │   │   │   └── chatService.js  # RAG orchestration
    │   │   ├── chunker/
    │   │   │   └── chunkBuilder.js
    │   │   ├── dependency/
    │   │   │   └── dependencyService.js
    │   │   ├── embedding/
    │   │   │   └── embeddingService.js
    │   │   ├── llm/
    │   │   │   └── llmProvider.js
    │   │   └── retrieval/
    │   │       ├── bm25Service.js
    │   │       ├── vectorService.js
    │   │       ├── rrfService.js
    │   │       └── retrievalConfig.js
    │   ├── jobs/
    │   │   └── indexingJob.js
    │   └── utils/
    │       ├── archiveExtractor.js
    │       ├── generateToken.js
    │       └── githubImport.js
    ├── tests/
    │   ├── auth/
    │   │   └── auth.test.js
    │   ├── chat/
    │   │   └── chatService.test.js
    │   ├── chunker/
    │   │   └── chunkBuilder.test.js
    │   ├── embedding/
    │   │   └── embeddingService.test.js
    │   ├── parsers/
    │   │   └── parser.test.js
    │   ├── retrieval/
    │   │   └── rrf.test.js
    │   └── zip/
    │       └── archiveExtractor.test.js
    ├── .env.example
    ├── babel.config.js
    └── package.json
```

---

## Windows and local MongoDB

Use Node.js 24 (the locally tested version), npm, Python 3.10+ as `python` on PATH for ast parsing, and a running MongoDB Community service. Compass can inspect the same database. Vite proxies /api to Express on port 5000. The backend loads backend/.env. Preserve any existing credentials.

```powershell
Set-Location backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Configure .env locally before starting
npm run dev
```

In a second terminal from the repository root:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Set MONGODB_URI=mongodb://127.0.0.1:27017/repopilot, a long random JWT_SECRET and CLIENT_URL matching the Vite origin. Leave VITE_API_URL unset for same-origin cookies through the proxy. Choose LLM_PROVIDER and a model enabled for that provider. Set GROQ_API_KEY for Groq or OPENAI_API_KEY for OpenAI chat.

### Local retrieval

Node computes BM25 and cosine similarity on ordinary MongoDB records, then sums 1 / (RRF_K + one-based rank) across lists. No Atlas indexes or CLI are needed. Semantic queries and document vectors use the same configured OpenAI model. An LLM key for Groq alone enables keyword-grounded chat. To enable vectors set OPENAI_API_KEY and EMBEDDING_MODEL in backend/.env, restart Express and use Indexing Health > Repair embeddings. Changing models requires repairing incompatible vectors. Repair sends source excerpts to the provider and can incur usage charges.

Defaults are SEARCH_PROVIDER=local (only local scoring is implemented), BM25_K1=1.5, BM25_B=0.75, RRF_K=60, KEYWORD_TOP_K=20, VECTOR_TOP_K=20, HYBRID_TOP_K=8 and CONTEXT_TOKEN_BUDGET=3000 estimated source tokens. LOCAL_SEARCH_MAX_CHUNKS=20000 limits scans. VECTOR_BATCH_SIZE sets cursor batches. Scores and timing appear under Retrieval details. Context estimates use four characters per token and exclude the instructions, history and reply.

### Repository workspace

- Overview uses a versioned graph, manifest facts, source references and a bounded, on-demand AI summary. Documentation generates Markdown drafts for export. Both can send retrieved excerpts to your configured LLM.
- Explorer opens files and highlighted citation ranges. AI Assistant keeps session history. Visualization offers repository structure, file dependencies, system architecture, symbols and functions, and change impact.
- Click a node to inspect links or open source. Expand folders and files in Structure. Search narrows the graph before its 250-node display cap. Inferred links use dashed lines. Static name matches do not prove runtime behavior.
- Impact walks reverse imports, calls, inheritance and matched HTTP or WebSocket routes. Red indicates the target, orange first-hop dependents and yellow more distant dependents. Depth is 1?12. Review evidence before changing code.
- Indexing Health checks stored vector dimensions and model compatibility. Re-index uses stored files. Sync downloads the current public GitHub default branch, saves prior changed and removed files in syncbackups, then updates the local index. Retry interrupted sync on the same host. The application never writes to the source repository.

## Environment Variables

### `backend/.env`

Copy `backend/.env.example` to `backend/.env` and fill in the values.

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Express port (default `5000`) |
| `CLIENT_URL` | Yes | Frontend origin for CORS (e.g. `http://localhost:5173`) |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Long random string for signing JWTs (min 32 chars) |
| `JWT_EXPIRES_IN` | No | Token lifetime (default `7d`) |
| `NODE_ENV` | No | `development` or `production` |
| `GITHUB_TOKEN` | No | GitHub personal access token — raises rate limit from 60 to 5000 req/hr |
| `LLM_PROVIDER` | No | `groq` (default) or `openai` |
| `LLM_MODEL` | No | Model name (choose a supported model) |
| `LLM_MAX_TOKENS` | No | Max tokens in assistant reply (default `1024`) |
| `GROQ_API_KEY` | Yes* | Required when `LLM_PROVIDER=groq`. Free at https://console.groq.com |
| `OPENAI_API_KEY` | Yes* | Required for embeddings and when `LLM_PROVIDER=openai` |
| `EMBEDDING_MODEL` | No | `text-embedding-3-small` (default), `text-embedding-3-large`, or `text-embedding-ada-002` |

\* At least one LLM key is required for AI chat. `OPENAI_API_KEY` is required for embeddings (vector search).

### `frontend/.env`

| Variable | Value |
|---|---|
| `VITE_API_URL` | `/api (default)` |

---

## API Documentation

All endpoints are prefixed with `/api`. Protected endpoints require a valid JWT stored in the `repopilot_token` HttpOnly cookie (set automatically on login/register).

### Authentication

| Method | Endpoint | Auth | Body | Description |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | — | `{ name, email, password }` | Create account; sets JWT cookie |
| `POST` | `/api/auth/login` | — | `{ email, password }` | Sign in; sets JWT cookie |
| `POST` | `/api/auth/logout` | — | — | Clears JWT cookie |
| `GET` | `/api/auth/me` | ✓ | — | Returns current user `{ _id, name, email }` |

### Repositories

| Method | Endpoint | Auth | Body / Query | Description |
|---|---|---|---|---|
| `GET` | `/api/repositories` | ✓ | — | List all repositories owned by the user |
| `POST` | `/api/repositories/github` | ✓ | `{ url }` | Import a public GitHub repository by URL |
| `POST` | `/api/repositories/upload` | ✓ | `multipart/form-data` field `archive` | Upload a ZIP archive |
| `GET` | `/api/repositories/:id` | ✓ | — | Get repository details + latest index job |
| `DELETE` | `/api/repositories/:id` | ✓ | — | Delete repository and all associated data |
| `GET` | `/api/repositories/:id/tree` | ✓ | — | Get nested file tree object |
| `GET` | `/api/repositories/:id/files` | ✓ | `?q=&language=` | Search files by path / language |
| `GET` | `/api/repositories/:id/files/content` | ✓ | `?path=` | Get file content + metadata |
| `GET` | `/api/repositories/:id/dependencies` | ✓ | — | Get dependency graph `{ nodes, edges }` |

### Chat

| Method | Endpoint | Auth | Body / Query | Description |
|---|---|---|---|---|
| `POST` | `/api/chat/sessions` | ✓ | `{ repositoryId, title? }` | Create a new chat session |
| `GET` | `/api/chat/sessions` | ✓ | `?repositoryId=` | List sessions (optionally filtered by repo) |
| `GET` | `/api/chat/sessions/:sessionId` | ✓ | — | Get a single session |
| `DELETE` | `/api/chat/sessions/:sessionId` | ✓ | — | Delete session and all its messages |
| `GET` | `/api/chat/sessions/:sessionId/messages` | ✓ | — | Get all messages in a session |
| `POST` | `/api/chat/sessions/:sessionId/messages` | ✓ | `{ question }` | Send a question; returns `{ message, degraded }` |

### Search (standalone)

| Method | Endpoint | Auth | Body | Description |
|---|---|---|---|---|
| `POST` | `/api/search/keyword` | ✓ | `{ query, repositoryId, topK? }` | BM25 keyword search |
| `POST` | `/api/search/semantic` | ✓ | `{ query, repositoryId, topK? }` | Vector semantic search |
| `POST` | `/api/search/hybrid` | ✓ | `{ query, repositoryId, topK?, k? }` | Hybrid RRF search |

### Health

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | — | Returns `{ status: "ok" }` |

---

## Testing

Tests live in `backend/tests/` and use Jest with Babel-Jest for ESM transform support. All tests run without a live database or external API — dependencies are mocked.

### Run all tests

```bash
cd backend
npm test
```

### Test suites

| Suite | File | What it covers |
|---|---|---|
| Auth | `tests/auth/auth.test.js` | JWT generation/verification, cookie options, bcrypt hashing, tamper detection |
| Chat service | `tests/chat/chatService.test.js` | RAG orchestration, degraded mode, citation extraction, prompt assembly, history trimming |
| RRF | `tests/retrieval/rrf.test.js` | Reciprocal Rank Fusion scoring, deduplication, source metadata, topK, configurable k |
| Chunk builder | `tests/chunker/chunkBuilder.test.js` | File chunking logic for JS and Python |
| Embedding service | `tests/embedding/embeddingService.test.js` | Embedding API call and response normalisation |
| Parser | `tests/parsers/parser.test.js` | AST-based symbol extraction |
| Archive extractor | `tests/zip/archiveExtractor.test.js` | ZIP extraction, top-level stripping, file filtering |

---

## Intelligence routes

Under /api/repositories/:id/intelligence, authenticated owners can GET /health, /graph and /impact?target=...&depth=4. POST /index accepts action repair, reindex or sync. POST /documentation accepts kind overview, architecture, module, api, onboarding, symbol or readme and a graph target ID for scoped drafts.

## Validation and limits

Run `npm test -- --runInBand` in backend (loopback access required) and `npm run build` in frontend. See [implementation report](docs/IMPLEMENTATION_REPORT.md) for observed results. Static analysis supports a subset of JS and Python patterns. Dynamic imports, framework route prefixes, runtime polymorphism and arbitrary aliases may be missed. Imported data is untrusted. Secret filtering is heuristic. Review inputs before enabling external providers.

Local scans scale linearly with the scanned corpus and vector dimension. Keyword search holds scanned text in memory. The scan cap can omit relevant files. Parsing a graph reads whole files and caches one MongoDB document, subject to the BSON size limit. Large repository performance is unverified. Future improvements include paged graph storage, stronger binding resolution, a durable job queue and evaluation with live semantic vectors.

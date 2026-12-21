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
| GitHub import | Paste any public GitHub URL — files are fetched via the GitHub Contents API |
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
| Keyword retrieval | MongoDB Atlas Search (BM25 via `$search`) |
| Vector retrieval | MongoDB Atlas Vector Search (`$vectorSearch`) |
| Rank fusion | Reciprocal Rank Fusion (RRF) implemented in-process |
| Code parsing | `@babel/parser` (JavaScript AST), regex-based (Python) |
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
       │    ├─ GitHub import  → githubImport.js (GitHub Contents API)
       │    ├─ ZIP upload     → archiveExtractor.js (adm-zip)
       │    └─ Background job → indexingJob.js
       │         ├─ chunkBuilder.js  — splits files into semantic chunks
       │         ├─ embeddingService.js — calls OpenAI Embeddings API
       │         └─ CodeChunk saved to MongoDB with embedding vector
       ├─ GET|POST|DELETE /api/chat/*
       │    └─ chatService.js (RAG pipeline)
       │         ├─ bm25Service.js   — Atlas $search
       │         ├─ vectorService.js — Atlas $vectorSearch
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

## MongoDB Setup

RepoPilot works with a **local MongoDB instance** (no Atlas required for basic use). Atlas is only required for the hybrid search and semantic search features.

### Option A — Local MongoDB (basic features only)

1. Install MongoDB Community Edition: https://www.mongodb.com/try/download/community
2. Start the service: `mongod` (or via the system service manager).
3. Set `MONGODB_URI=mongodb://localhost:27017/repopilot` in `backend/.env`.

With a local instance, keyword search falls back to a regex-based file-path search and semantic/vector search is unavailable. The AI chat still works in degraded mode (keyword-only retrieval).

### Option B — MongoDB Atlas (full features)

1. Create a free Atlas account at https://cloud.mongodb.com.
2. Create a cluster (M10 or higher is required for Vector Search; M0 free tier supports Atlas Search only).
3. Whitelist your IP and create a database user.
4. Copy the connection string into `MONGODB_URI`.
5. Create the two search indexes described below.

#### Atlas Search Index — BM25 keyword retrieval

- Collection: `codechunks`
- Index name: `code_chunks_text`

```json
{
  "mappings": {
    "dynamic": false,
    "fields": {
      "repositoryId": { "type": "objectId" },
      "content":      { "type": "string", "analyzer": "lucene.standard" },
      "symbolName":   { "type": "string", "analyzer": "lucene.standard" },
      "filePath":     { "type": "string", "analyzer": "lucene.keyword" },
      "chunkType":    { "type": "string", "analyzer": "lucene.keyword" }
    }
  }
}
```

#### Atlas Vector Search Index — semantic retrieval

- Collection: `codechunks`
- Index name: `code_chunks_vector`

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 1536,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "repositoryId"
    }
  ]
}
```

> Set `numDimensions` to match your `EMBEDDING_MODEL`:
> `text-embedding-3-small` → 1536, `text-embedding-3-large` → 3072.

Full Atlas Search setup instructions are in [`backend/ATLAS_SEARCH_SETUP.md`](backend/ATLAS_SEARCH_SETUP.md).

---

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
| `LLM_MODEL` | No | Model name (default `llama-3.3-70b-versatile`) |
| `LLM_MAX_TOKENS` | No | Max tokens in assistant reply (default `1024`) |
| `GROQ_API_KEY` | Yes* | Required when `LLM_PROVIDER=groq`. Free at https://console.groq.com |
| `OPENAI_API_KEY` | Yes* | Required for embeddings and when `LLM_PROVIDER=openai` |
| `EMBEDDING_MODEL` | No | `text-embedding-3-small` (default), `text-embedding-3-large`, or `text-embedding-ada-002` |

\* At least one LLM key is required for AI chat. `OPENAI_API_KEY` is required for embeddings (vector search).

### `frontend/.env`

| Variable | Value |
|---|---|
| `VITE_API_URL` | `http://localhost:5000/api` |

---

## Installation

### Prerequisites

- Node.js 18 or higher
- npm 9 or higher
- MongoDB (local) or a MongoDB Atlas connection string

### 1. Clone the repository

```bash
git clone <repository-url>
cd repopilot
```

### 2. Install backend dependencies

```bash
cd backend
npm install
```

### 3. Configure backend environment

```bash
cp .env.example .env
```

Open `backend/.env` and set at minimum:

```
MONGODB_URI=mongodb://localhost:27017/repopilot
JWT_SECRET=<generate a random 64-char string>
CLIENT_URL=http://localhost:5173
GROQ_API_KEY=<your Groq API key>
```

### 4. Install frontend dependencies

```bash
cd ../frontend
npm install
```

The `frontend/.env` file is already configured for local development (`VITE_API_URL=http://localhost:5000/api`).

---

## Running Locally

Open two terminal windows.

### Terminal 1 — Backend

```bash
cd backend
npm run dev
```

The server starts on `http://localhost:5000`. You should see:

```
MongoDB connected: localhost
Server running in development mode on port 5000
```

### Terminal 2 — Frontend

```bash
cd frontend
npm run dev
```

The Vite dev server starts on `http://localhost:5173`. All `/api` requests are proxied to `:5000`.

Open `http://localhost:5173` in your browser.

---

## API Documentation

All endpoints are prefixed with `/api`. Protected endpoints require a valid JWT stored in the `token` HttpOnly cookie (set automatically on login/register).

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

## Screenshots

> Screenshots will be added after the application is running locally. To capture them:
>
> 1. Start both servers following the [Running Locally](#running-locally) instructions.
> 2. Register an account and import a public GitHub repository (e.g. `https://github.com/expressjs/express`).
> 3. Wait for indexing to complete (the status badge changes to **Indexed**).
> 4. Open the repository explorer, select a file, and open the AI Chat panel.
> 5. Navigate to the dependency graph via the **Dependencies** button.

---

## Known Limitations

- **Public GitHub repositories only.** Private repositories require a GitHub token with `repo` scope and additional OAuth flow not yet implemented.
- **Vector search requires MongoDB Atlas M10+.** Local MongoDB and the free M0 tier do not support `$vectorSearch`. The application falls back to keyword-only retrieval and flags responses as degraded.
- **Embeddings require an OpenAI API key.** Without `OPENAI_API_KEY`, the indexing job skips embedding generation and vector search is unavailable.
- **Large repositories are slow to index.** Repositories with thousands of files may take several minutes to index due to per-chunk embedding API calls and rate limits.
- **JavaScript and Python only.** The AST-based chunker supports `.js`, `.jsx`, `.ts`, `.tsx`, and `.py`. Other file types are stored as plain-text chunks.
- **No real-time index status push.** The dashboard does not poll for index completion automatically; a manual page refresh is needed to see the updated status badge.
- **Single-user ZIP uploads.** ZIP archives are extracted into memory (Multer `memoryStorage`); very large archives may exhaust server RAM.
- **No file editing.** The Monaco editor is read-only; RepoPilot is an exploration tool, not an IDE.

---

## Code0 Usage Report

> This section will be completed with actual Code0 session data. No activities have been invented.

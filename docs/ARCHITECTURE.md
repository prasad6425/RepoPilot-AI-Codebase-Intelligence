# How RepoPilot works

[Setup](../README.md) · [HTTP contract](API_DOCUMENTATION.md) · [Operational limits](KNOWN_LIMITATIONS.md)

## System boundaries

The browser calls one Express application. MongoDB stores both uploaded source and derived data. The same Node process runs indexing and retrieval. A job document tracks progress, but no independent worker consumes a durable queue.

```mermaid
flowchart TD
  Pages[React pages and hooks] --> Client[Axios client]
  Client --> API[Express middleware and routers]
  API --> Controllers[Controllers and intelligence handlers]
  Controllers --> Import[Archive import]
  Import --> GitHub[Public GitHub API]
  Import --> Job[Indexing job]
  Job --> Parse[Babel or Python worker]
  Job --> Emb[OpenAI embeddings]
  Controllers --> Analysis[Dependency and symbol analysis]
  Controllers --> Chat[Chat and documentation]
  Chat --> Retrieval[Local retrieval]
  Retrieval --> Emb
  Chat --> Generation[Groq or OpenAI]
  Controllers --> DB[(MongoDB)]
  Job --> DB
  Analysis --> DB
  Retrieval --> DB
```

### Frontend

[App.jsx](../frontend/src/App.jsx) wraps BrowserRouter routes in AuthProvider. Public pages include landing, registration and login. ProtectedRoute gates the dashboard, repository workspace and dependency page. The server enforces access independently.

- Dashboard hooks load imports and refresh active jobs. Dialogs submit GitHub URLs or multipart archives.
- RepoPage combines Explorer, Monaco, recent paths in session storage, an assistant and intelligence views. Chat hooks manage sessions and messages. Citations can navigate to source ranges.
- DependencyPage groups and filters graph data for Structure, Files, Architecture, Symbols and Impact. Dagre computes layout and React Flow renders it. The filtered view takes up to 250 nodes.
- [Axios](../frontend/src/services/api.js) sends credentials and converts errors to messages. Vite proxies the default API path during development.

### Backend and identity

[server.js](../backend/src/server.js) loads dotenv and waits for MongoDB before listening. [app.js](../backend/src/app.js) configures Helmet, credentialed CORS, method/status/timing logs, body and cookie parsing, POST throttling, routers and error handling.

```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Express
  participant M as MongoDB
  B->>E: Register or log in
  E->>M: Check email and create hash or read stored hash
  E->>E: Hash with bcrypt cost 12 or compare
  E-->>B: User summary and HTTP-only JWT cookie
  B->>E: Request with cookie
  E->>E: Verify JWT and expiry
  E->>M: Reload user without password and check resource owner
  E-->>B: Authorized result or access error
  B->>E: Log out
  E-->>B: Expire cookie
```

JWT lifetime defaults to seven days. Cookie lifetime stays seven days even if JWT expiry changes. Production sets Secure and SameSite Strict, development uses Lax. Logout clears the browser cookie. There is no server-side token revocation list.

## Data model

```mermaid
erDiagram
  USERS ||--o{ REPOSITORIES : owns
  USERS ||--o{ CHATSESSIONS : starts
  REPOSITORIES ||--o{ CHATSESSIONS : scopes
  CHATSESSIONS ||--o{ CHATMESSAGES : contains
  REPOSITORIES ||--o{ REPOFILES : stores
  REPOFILES ||--o{ CODECHUNKS : yields
  REPOSITORIES ||--o{ CODECHUNKS : scopes
  REPOSITORIES ||--o{ INDEXJOBS : tracks
  REPOSITORIES ||--o| ANALYSISSNAPSHOTS : caches
  INDEXJOBS ||--o{ SYNCBACKUPS : saves
```

These are logical references. MongoDB does not cascade deletes. See [models](../backend/src/models), [snapshot schema](../backend/src/services/dependency/snapshot.js) and the [indexing job](../backend/src/jobs/indexingJob.js).

| Collection | Main fields and constraints |
|---|---|
| `users` | Name, unique email and bcrypt password hash excluded from normal selection |
| `repositories` | Owner, name, description, source, GitHub URL, default branch, languages, file and chunk counts, index status and worker PID |
| `repofiles` | Unique repositoryId + filePath, language, source content, size, indexedHash and chunkCount |
| `codechunks` | Repository and file IDs, path, chunkIndex, contentHash, source, inclusive lines, chunkType, symbolName, embedding and model. Compound indexes support file position and model filtering. |
| `indexjobs` | Repository ID, action, status, timestamps, progress, reuse and change counts, embedding model and issue |
| `analysissnapshots` | Unique repositoryId, version, graph and optional overview |
| `syncbackups` | Raw collection with jobId and the previous file document for modified or removed paths |
| `chatsessions` | User ID, repository ID, title and timestamps |
| `chatmessages` | Session ID, user or assistant role, content, citations, retrieval diagnostics and degraded flag |

## From archive to index

1. [GitHub import](../backend/src/utils/githubImport.js) validates the URL, reads public metadata and downloads the default branch zipball with restricted redirects. ZIP uploads arrive in memory as `archive`. The shared [extractor](../backend/src/utils/archiveExtractor.js) strips a common root where applicable, filters paths and extensions and enforces size limits.
2. The controller stores the repository, files and initial queued job. The response can arrive before background work finishes. The job marks processing and iterates stored files.
3. [Parser dispatch](../backend/src/services/parsers/parserRegistry.js) uses Babel for JS, JSX, TS, TSX, MJS and CJS and a Python subprocess running `python -I -X utf8` with the standard AST for `.py`. It returns symbol ranges and links. Unknown extensions produce no symbols. Parse errors can still yield text chunks. Archive language labels are coarser than parser support.
4. [Chunk construction](../backend/src/services/chunker/chunkBuilder.js) groups imports and exports, pre-definition headers, functions and classes. Large symbols and fallback windows use 60 lines with 10 lines of overlap. A final pass covers gaps. Headers can overlap imports. Each chunk retains its source range, position and SHA-256 content digest.
5. [Embedding](../backend/src/services/embedding/embeddingService.js) skips sensitive paths and valid current-model vectors. It redacts and truncates input to 7,500 characters per chunk, batches up to 32 and validates finite nonzero vectors. Supported OpenAI models are text-embedding-3-small and text-embedding-ada-002 (1,536 dimensions), and text-embedding-3-large (3,072). Writes match chunk ID, repository and hash.
6. Embedding failure records an issue while allowing completed indexing. Other job failures can set failed. Health scans vectors. Ready means a configured key and at least one compatible vector, without testing provider access or full coverage.

### Incremental work

[Job handling](../backend/src/jobs/indexingJob.js) conditionally updates repository status to claim work. A PID check can permit explicit retries after a missing worker. Reindex revisits stored files and skips a matching digest with matching chunk count. [Persistence](../backend/src/services/chunker/chunkPersistence.js) compares position, hash, lines, name and type. Changed slots lose old vectors, trailing slots are removed and unchanged slots retain vectors. Repair skips file chunking.

Sync downloads the whole GitHub archive in strict mode, compares paths and content hashes, backs up modified and deleted files, upserts changes and removes deleted files and chunks. It then follows normal indexing. This saves embedding work at the cost of a full download and scan. Multi-collection writes have no automatic rollback.

## Retrieval and generation

```mermaid
flowchart LR
  Q[Question or documentation focus] --> K[BM25]
  Q --> V[Embed query and rank by cosine]
  K --> F[Reciprocal rank fusion]
  V --> F
  F --> C[Filter and bound context]
  C -->|No evidence| I[Insufficient evidence]
  C -->|Excerpts| L[LLM with history]
  L --> Check[Validate cited paths and lines]
  Check -->|No valid citation| I
  Check -->|Valid ranges| A[Answer and citations]
```

- [BM25](../backend/src/services/retrieval/bm25Service.js) tokenizes content, path and symbol at query time, splitting identifiers and filtering common query words. Selected questions expand into architecture or communication terms. For each term, sum `ln(1 + (N − df + 0.5)/(df + 0.5)) × tf × (k1 + 1)/(tf + k1 × (1 − b + b × length/avgLength))`. Here N counts eligible chunks, df counts chunks containing the term and tf counts occurrences in one chunk. Defaults are 1.5 and 0.75. Only positive scores survive.
- [Vector ranking](../backend/src/services/retrieval/vectorService.js) embeds the redacted query and scans same-model vectors in batches. Cosine is the dot product divided by the product of vector norms. Invalid comparisons are skipped. Both scans default to a 20,000-chunk cap.
- [RRF](../backend/src/services/retrieval/rrfService.js) merges by chunk ID and sums `1/(k + rank + 1)` across available lists with zero-based ranks. This avoids comparing unrelated score scales. Ties use chunk ID. Defaults are 20 candidates per branch, k of 60 and eight returned hits.
- [Chat](../backend/src/services/chat/chatService.js) settles both searches independently. Hits determine mode. A rejected branch sets degraded. With no source evidence a substantive query can return early. Greetings bypass retrieval. The default source budget is 3,000 estimated tokens at four characters each, capped at 1,500 characters per excerpt. The prompt includes up to six prior turns. Citation markers must fit within supplied ranges.
- The controller saves the user question before generation, then saves the answer with diagnostics. Provider failure can leave a question without an answer. Documentation uses the same answer service with task-specific instructions and optional focus. Only cited overviews are cached.

## Graphs and change impact

[File dependencies](../backend/src/services/dependency/dependencyService.js) resolve local imports and report node degrees and isolation. The [intelligence graph](../backend/src/services/dependency/intelligence.js) reparses files, contains file and symbol nodes, and connects definitions to their enclosing scope. It resolves relative imports and some aliases, records unresolved packages and uses unique name matches for calls and inheritance. Method dispatch is incomplete. Matching HTTP methods and paths or WebSocket paths can infer consumer links. Configuration, database and service edges provide additional context. Multi-file strongly connected import components identify cycles.

Snapshots use version prefix `4:` plus the repository update timestamp. An in-process map shares concurrent builds. A refreshed snapshot clears the previous overview. A single cached document speeds repeat reads but limits graph size.

**Example.** If main.js imports math.js, the stored edge points from main.js to math.js. Selecting math.js walks the edge backward to main.js. Breadth-first traversal follows incoming imports, calls, inheritance, HTTP requests and WebSocket links. A file target includes its symbols. A visited set keeps one shortest path per reached ID. The target starts at distance zero. Default depth is four, configurable from one to twelve. Test-like paths and intersecting cycles are review suggestions. No tests run during traversal.

## Trust boundaries

Treat source and generated text as untrusted. Access checks precede repository operations. Filtering and redaction reduce exposure but raw source is stored locally and provider calls can send excerpts outside the machine. Prefer sanitized fixtures and least-privilege credentials. [Security review and trade-offs](KNOWN_LIMITATIONS.md#submission-security-review) cover retention, throttling and dependency risk.

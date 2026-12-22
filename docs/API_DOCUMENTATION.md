# RepoPilot HTTP API

Use `http://localhost:5000/api` as the base. Paths below are relative to it. The contract follows [Express mounts](../backend/src/app.js), [routers](../backend/src/routes) and [controllers](../backend/src/controllers).

## Postman quick start

Import the [v2.1 collection](postman/RepoPilot.postman_collection.json). Create a private environment with `baseUrl` set to the base above. Supply `name`, `email` and `password` locally. Keep the cookie jar enabled and use the same hostname throughout.

1. Register once or log in. Postman retains `repopilot_token`.
2. Choose **one** import. Set `githubUrl` or select a local file for `archive`. The import response script saves `repositoryId` in the environment. For an existing repository copy its `_id` from List repositories.
3. Wait for `completed`. Set `filePath` to an imported relative path, `target` to a graph node ID, and `query` and `question` to project-specific text. Optional `filter` and `language` can be disabled. Create session captures `sessionId`.
4. Send individual requests. Index actions mutate data, AI requests may incur charges and Cleanup includes permanent deletions. Avoid running the entire collection against real data.

## Conventions

- **Public** requires no session. **Cookie** requires the HTTP-only JWT. Every protected route can return 401. Any POST can return 429 after 60 POSTs per IP in a one-minute window. Unexpected failures generally return 500. Errors normally contain `{message}`.
- **R** means 400 malformed repository ObjectId, 403 another owner or 404 absent repository. **S** applies the same codes to a session. For all three searches, an incomplete index adds **409**. Missing IDs in a path can instead miss the route.
- `:id` is the repository ObjectId and `:sessionId` the chat session ObjectId. Encode query values. Tables show example query variables. A dash means no request body. Use JSON except for multipart upload.
- **Repository** includes `_id, owner, name, description, source, githubUrl?, defaultBranch, languages, indexStatus, fileCount, chunkCount` and timestamps. **Import** returns `{repository, job}` with selected metadata and `job._id, status, filesTotal`. **IndexJob** includes `_id, repositoryId, action?, status`, counters, timestamps and optional issue.
- **File** includes `filePath, language, size`. List entries may include `_id`. **Session** includes `_id, userId, repositoryId, title` and timestamps. **Message** includes `sessionId, role, content` and optional citations, retrieval diagnostics and degradation flag. Citations carry `chunkId, filePath, startLine, endLine`.
- **Search** takes `repositoryId` and a nonblank string `query` trimmed to 2,000 characters. Optional positive integer `topK` defaults to `HYBRID_TOP_K` (8) and caps at 50. Positive numeric `k` defaults to `RRF_K` (60). **Ranked** contains `query, mode, topK, count, results`. Hits include chunk ID, path, lines, symbol, chunk type and content. Single rankings add score, zero-based rank and source. Fused hits add fusedScore, sources and sourceScores.
- Documentation kinds are `overview`, `architecture`, `module`, `api`, `onboarding`, `symbol` and `readme`. For focused requests use a node ID with a file path. An insufficient-evidence reply can have no citations.
- **reindex** visits stored files, **repair** retries missing or invalid embeddings with an OpenAI key and **sync** fetches a new GitHub archive. Failed or interrupted work needs reindex or sync before repair. Job acceptance does not guarantee success.

## Basics

| Method and path | Auth | Body | Success | Errors and notes |
|---|---|---|---|---|
| `GET /health` | Public | — | 200 {status, database, timestamp}. Database is connected or disconnected. | No route-specific error |
| `POST /auth/register` | Public | name, email, password (nonblank strings, password ≥8 characters) | 201 {_id, name, email} and cookie | 400 missing or short input, 409 existing email |
| `POST /auth/login` | Public | email, password | 200 {_id, name, email} and cookie | 400 missing fields, 401 invalid credentials |
| `GET /auth/me` | Cookie | — | 200 {_id, name, email, createdAt} | 401 invalid session |

## Repositories

| Method and path | Auth | Body | Success | Errors and notes |
|---|---|---|---|---|
| `GET /repositories` | Cookie | — | 200 Repository[] owned by caller, newest first | Common only |
| `POST /repositories/github` | Cookie | url (public https://github.com/owner/repo, optional .git) | 201 Import with githubUrl and defaultBranch | 400 missing or non-string URL, 409 same trimmed URL for owner, 500 invalid format, private repo, quota or download failure |
| `POST /repositories/upload` | Cookie | Multipart archive, one .zip file up to 100 MiB | 201 Import with name derived from filename | 400 absent file, 422 extraction failure or empty selection, 500 Multer rejection including oversize |
| `GET /repositories/:id` | Cookie | — | 200 Repository plus latestJob (progress and issue or null) | R |
| `GET /repositories/:id/tree` | Cookie | — | 200 Nested name map. Directories have __type=dir and __children. Leaves have __type=file and File fields. | R |
| `GET /repositories/:id/files?q={{filter}}&language={{language}}` | Cookie | — | 200 File[] sorted by path, up to 200. Optional q matches literal path text ignoring case, first 200 characters. Optional language is exact. | R, 400 invalid filter |
| `GET /repositories/:id/files/content?path={{filePath}}` | Cookie | — | 200 File plus content for exact trimmed path | R, 400 missing path, 404 missing file |
| `GET /repositories/:id/dependencies` | Cookie | — | 200 {nodes, edges, statistics} with import degrees and connected or isolated file totals | R, 409 incomplete |

## Intelligence

| Method and path | Auth | Body | Success | Errors and notes |
|---|---|---|---|---|
| `GET /repositories/:id/intelligence/health` | Cookie | — | 200 {status, last, interrupted, configured, ready, reason} plus model, dimensions and total, embedded, missing, invalid, excluded when supported | R. Unsupported model returns readiness false |
| `GET /repositories/:id/intelligence/graph` | Cookie | — | 200 {nodes, edges, routes, warnings, cycles}. Use nodes[].id for target. | R, 409 incomplete |
| `GET /repositories/:id/intelligence/impact?target={{target}}&depth=4` | Cookie | — | 200 {target, depth, affected, tests, cycles, limitations, verification}. Each affected item has id, distance and path. Depth defaults to 4. | R, 400 invalid file or symbol target or noninteger depth outside 1–12, 409 incomplete |
| `POST /repositories/:id/intelligence/documentation` | Cookie | kind, target required for module or symbol | 200 {answer, citations, degraded, retrieval}, possibly cached for overview | R, 400 unknown kind or required node missing, 409 incomplete, 500 generation failure |
| `POST /repositories/:id/intelligence/index` | Cookie | action (reindex, repair or sync) | 202 IndexJob queued. Poll index health. | R, 400 invalid action or ZIP sync, 409 active job or repair blocked |

## Search

| Method and path | Auth | Body | Success | Errors and notes |
|---|---|---|---|---|
| `POST /search/keyword` | Cookie | Search | 200 Ranked with mode keyword | R, 400 invalid query |
| `POST /search/semantic` | Cookie | Search | 200 Ranked with mode semantic | R, 400 invalid query, 503 {mode: unavailable, message, results: []} on vector failure |
| `POST /search/hybrid` | Cookie | Search plus optional k | 200 Ranked with fused hits, degraded, reason, retrieval and rrfK. Mode can be keyword, semantic, hybrid or unavailable. | R, 400 invalid query. Inspect mode even on 200 |

## Chat

| Method and path | Auth | Body | Success | Errors and notes |
|---|---|---|---|---|
| `POST /chat/sessions` | Cookie | repositoryId, optional title (120 characters, defaults to New chat) | 201 Session | R, 409 incomplete |
| `GET /chat/sessions?repositoryId={{repositoryId}}` | Cookie | — | 200 Session[] for caller by descending updatedAt. Optional repositoryId filter. | 400 malformed filter ID |
| `GET /chat/sessions/:sessionId` | Cookie | — | 200 Session | S |
| `GET /chat/sessions/:sessionId/messages` | Cookie | — | 200 Message[] oldest first | S |
| `POST /chat/sessions/:sessionId/messages` | Cookie | question (nonblank string, trimmed to 2,000 characters) | 200 {message, mode, retrieval, degraded}. Message contains assistant text and citations. | S, R, 400 invalid question, 409 incomplete, 500 provider failure |

## Cleanup

| Method and path | Auth | Body | Success | Errors and notes |
|---|---|---|---|---|
| `DELETE /chat/sessions/:sessionId` | Cookie | — | 200 {message}. Removes session and its messages. | S |
| `DELETE /repositories/:id` | Cookie | — | 200 {message}. Removes indexed data and backups. Chats remain. | R, 409 queued or processing |
| `POST /auth/logout` | Public | — | 200 {message} and expired cookie | Common only |

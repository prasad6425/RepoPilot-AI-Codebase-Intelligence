# RepoPilot V2 implementation report

## What changed

The local Crowd repository had a completed job with one failure, 22 files and 95 chunks. All 95 lacked embeddings. The backend had Groq chat configured and no OpenAI key. The existing embedding registry supports OpenAI only. Earlier indexing counted a provider error like a file failure, and rewriting chunks cleared vectors. The standalone hybrid route discarded valid BM25 hits on vector failure. Chat accepted invalid ranges by filename and supplied implicit references. Several imports fell outside the chunks used for dependency extraction.

The new implementation keeps the existing local stack, parses full stored source without executing it, and uses the existing owner checks, parser processes, code viewer, React Flow, search algorithms and providers. No live sync, re-index, embedding repair, provider call with Crowd data, or destructive migration was run.

## Implementation inventory

Paths relative to backend/src unless otherwise marked.

|Area|Files changed or added|Result|
|---|---|---|
|Search|services/retrieval/{bm25Service,vectorService,retrievalConfig}.js, controllers/searchController.js|Compute document frequency once, tokenize identifiers, expand broad questions with manifest and transport terms, stream compatible vectors, keep top results, return actual modes and safe failures. RRF remains one-based.|
|Chat|controllers/chatController.js, services/chat/chatService.js, services/llm/llmProvider.js, models/ChatMessage.js|Bound source selection, validate exact ranges, remove unsupported markers and implicit citations, skip greeting retrieval, avoid duplicate history, store safe request metrics and provider usage when available.|
|Embedding|services/embedding/{embeddingService,embeddingConfig,embeddingProvider}.js, models/CodeChunk.js|Check response model, indices, shape, finite nonzero vectors, batched idempotent repair, diagnostics and scoped indexes.|
|Analysis|services/parsers/{javascriptParser.js,pythonParser.js,pythonWorker.py}, services/dependency/{dependencyService,intelligence,snapshot}.js|Full-file imports, relative paths, package initializers, selected TS/JS aliases, definitions, calls, inheritance, API and WebSocket matching, deployment and storage evidence, connected components, strongly connected import groups, reverse shortest paths.|
|Repository APIs|routes/{repositoryRoutes,intelligenceRoutes}.js, controllers/repositoryController.js|Owner-scoped graph and overview cache, health, documentation, impact and maintenance. Original dependencies endpoint retained for compatibility.|
|Persistence|jobs/indexingJob.js, services/chunker/{index,chunkBuilder,chunkPersistence}.js, models/{IndexJob,Repository,RepoFile}.js|Fill gaps outside declarations, preserve identical chunks, classify changes, track work and avoid simultaneous jobs. Empty package initializers supported.|
|Safety|app.js, controllers/authController.js, middleware/errorMiddleware.js, utils/{sourceSafety,archiveExtractor,githubImport}.js|POST limit per IP, type checks, safe error messages, literal path search, null-prototype tree, secret exclusions, redaction, restricted redirects and stricter sync extraction.|
|Browser|frontend/src/pages/{RepoPage,DependencyPage}.jsx, components/{Intelligence,FileTree,RepoCard,chat/ChatPanel}.jsx, hooks/{useChat,useRepositories}.js and index.css under frontend/src|Five views, filter and inspection tools, editor selections, dashboard polling, health, request detail, overview, documentation export and earlier local accessibility changes.|
|Configuration and checks|README.md, backend/.env.example, backend/tests/{chat/chatService,embedding/embeddingService}.test.js, backend/tests/intelligence/{fixture.js,graph.test.js,api.test.js,evaluation.json}|Local instructions, focused tests and labeled retrieval set.|

## Endpoints and data

All new routes require authentication and repository ownership under /api/repositories/:id/intelligence.

- GET /health scans compatible, missing, invalid and excluded chunks and reports the last job. Readiness means a key is configured and at least one vector is compatible. Actual API availability is observed during requests.
- GET /graph builds a lazy analysis snapshot. GET /impact?target=ID&depth=4 returns shortest reverse paths, distances, related tests, cycle groups and limitations. The file path or symbol ID comes from the graph.
- POST /index takes action repair, reindex or sync and returns 202 when accepted. Sync is GitHub only.
- POST /documentation accepts kind overview, architecture, module, api, onboarding, symbol or readme, with target for module and symbol drafts. Overview metadata loads locally. AI generation is explicit to keep source local until requested. A cited overview is cached by repository timestamp and analyzer revision.

Additive persistence includes ChatMessage.retrieval and degraded, Repository.workerPid, RepoFile.indexedHash, IndexJob action, issue, durationMs and change counters. CodeChunk gains repository/file/index and repository/model indexes. AnalysisSnapshot stores the graph and optional overview. Sync saves previous modified and removed files in syncbackups before applying changes. Existing old job records lack the new error categories. No .env values are included.

## Verification

- Backend: npm test -- --runInBand, 196 tests passed across 11 suites. Two Express tests require localhost access. The restricted sandbox blocked those requests, and they passed with loopback enabled. Database methods are stubbed in the HTTP tests. Tests cover authentication denial, owner mismatch, insufficient evidence persistence, invalid vector repair, provider failure, exact citation bounds, relative and package imports, CSS, re-exports, require, class and method resolution, caller paths, API matching, isolation, cycles and change classification. Existing tests that required unsupported implicit citations were updated for strict evidence.
- Frontend: npm run build passed. Vite warned about a 535.03 kB minified JS bundle. git diff --check passed.
- Chrome: temporary profile with controlled API fixtures and actual analyzer output. Checked pointer and keyboard resize, isolated filtering, structure, architecture, symbols, transitive impact, return to the selected file, mobile health, local overview and documentation picker. The previous workspace check verified a line jump and repeated jump. The final mobile pass confirmed the 90-92 citation URL, visible line 90 and a rendered Monaco selection. Clipboard and download were not tested.
- Runtime: restarted local Express on port 5000, verified MongoDB connected via Vite. No live owner session was used for browser testing.
- Local Crowd-detection-and-tracking analysis: 83 nodes including resources and symbols, 88 evidence edges, zero parser warnings. Dashboard.jsx lines 57 and 141 create WebSockets matching backend/app.py routes at 291 and 358. MongoClient appears at backend/app.py:28. run_csrnet starts at 94, uses a sum at 102 and is called at 337. These are static observations. Live answers and runtime camera behavior were not tested. Automatic approval review blocked sending repository excerpts to Groq. The user chose local retrieval only.

### Local retrieval evaluation

Eight questions with one expected file each are recorded in backend/tests/intelligence/evaluation.json. For the existing 95 chunks, the first rank of a chunk from that file among eight candidates determines reciprocal rank, with zero for misses. This measures file retrieval, not whether an answer is correct. Source token estimates are selected characters divided by four rounded up. A single sequential run includes retrieval and fallback detection, excluding LLM generation.

|Question topic|Expected file|Rank|ms|Estimated context tokens|
|---|---|---:|---:|---:|
|Architecture|README.md|1|33|1380|
|Frontend communication|frontend/src/Dashboard.jsx|5|22|2557|
|Detection|backend/app.py|7|14|2147|
|Density|backend/app.py|1|15|3000|
|MongoDB|backend/app.py|5|13|2352|
|Camera|frontend/src/Dashboard.jsx|2|14|2479|
|Route change|frontend/src/Dashboard.jsx|Miss|12|2402|
|run_csrnet|backend/app.py|1|13|2544|

Keyword fallback Recall@8 was 7/8 (87.5%), MRR@8 was 0.505, mean retrieval time 17 ms, mean estimated source context 2358 tokens. Semantic and true hybrid runs were unavailable. The route-change miss illustrates why the impact graph is useful. This small file-level sample does not establish general performance.

## Setup, remaining gaps and limitations

- See README for Windows setup. For live semantics, configure OPENAI_API_KEY locally, restart Express and use Indexing Health > Repair embeddings. Current configured model is text-embedding-3-small, 1536 dimensions. Groq alone cannot provide this vector. Repair sends eligible excerpts externally. Leaving the key unset keeps keyword retrieval available.
- Live provider output, token accounting, externally generated overviews, drafts, GitHub sync and interrupted-job recovery remain unverified. Generation uses bounded source excerpts. Citation validation checks ranges, not the truth of every statement. Markdown rendering supports a subset. No full repository is sent as a single prompt.
- Structure expansion uses client-side grouping, with 250 displayed nodes and search to narrow results. Architecture groups are heuristic hubs, not nested draggable containers. Service discovery handles simple Compose lists and common client and route forms. AST name matching is partial. Dynamic calls, instance resolution, aliases outside simple JSON paths, decorated routes, indirection, ambiguous receivers, inline methods, and mounted prefixes can produce misses or false positives. Evidence edges identify status. External or unresolved imports can include standard-library modules. Counts for lines include blanks and comments. Graph layout and parsing are not benchmarked on large inputs.
- Impact reports one shortest path per reached node. Potentially relevant test files are reachable paths with test-like names. No risk prediction, automatic execution, or proposed-change simulation. Use the target selector to change focus.
- Incremental reuse requires matching paths, hashes and chunk positions. Renames count as removal plus addition. Updates are guarded for a single host using MongoDB status and worker PID. Interrupted work requires an explicit retry. PID reuse, legacy jobs without a PID, cross-host coordination and atomic rollback across collections are not covered. Sync backups require storage and manual recovery. Do not treat a partially applied failed sync as a consistent snapshot. Retry sync before using it.
- Secret detection is best-effort pattern matching. Review inputs before using external providers. Per-IP throttling is process-local. Health checks scan vectors. Local search is bounded, holds keyword text in memory and may miss results past the configured cap. Graph snapshots use a single BSON document. The repository token comparison uses scanned chunks including overlaps and reports when the scan limit is reached. It is not a cost estimate.

# RepoPilot V2 audit

Baseline at a6bd3fd plus local workspace edits. Labels refer to observed paths before V2. No screenshots were attached to this request.

|Feature|Status|Evidence and planned action|
|---|---|---|
|Authentication, protected routes|Partially implemented|authMiddleware, authController and ProtectedRoute enforce cookie and owner checks in controllers. Empty POSTs and 401 verified previously. Exercise cross-owner denial and add throttling.|
|Import and archive handling|Partially implemented|githubImport downloads public zipballs, archiveExtractor checks traversal, size and expansion. Extend secret exclusions and redirect restrictions. Live sync unverified.|
|Stored files, explorer and graph return|Fully implemented and verified|useRepository, RepoPage, FileTree and DependencyPage exercised in Chrome with fixtures including line jumps and keyboard resize.|
|Dashboard and imports UI|Implemented but unverified|DashboardPage, useRepositories and import dialogs call real routes. Poll active jobs.|
|Indexing and persistence|Partially implemented|indexingJob and chunkPersistence clear vectors on upsert. Completion can mask provider failure. Preserve compatible vectors and record errors.|
|Semantic retrieval on Crowd|Broken|Local read found 22 files, 95 chunks, 0 vectors, one failure and completed status. OPENAI_API_KEY absent. Groq chat key present. No Atlas stages in src. Validate and repair via explicit action.|
|BM25, cosine, RRF|Partially implemented|retrieval services have unit coverage. BM25 recalculates DF per hit, vector retains all hits. searchController discards keyword hits on vector failure. Bound and share scoring.|
|Chat, history, citations|Partially implemented|chatController checks owner and persists messages but repeats question in history. chatService accepts invalid ranges and invents implicit references. Tighten evidence handling.|
|Provider integration|Implemented but unverified|llmProvider, embeddingProvider use Axios. Check real provider availability independently from stored vector health.|
|Dependency graph and symbols|Partially implemented|dependencyService scans selected chunks with regex. Babel and Python ast workers extract definitions for chunking. Reuse full-file AST for bindings, calls and architecture.|
|Diagnostics, request metrics|Missing|Expose safe evidence through repository routes and ChatMessage.|
|Structure, architecture, symbol views, deterministic impact|Missing|Add evidence graph, reverse BFS and React Flow modes.|
|Overview and documentation|Missing|Use bounded source evidence with version cache and Markdown export.|
|Sync and incremental reindex|Missing|Guard jobs, hash files and preserve prior data.|
|Security and scaling|Partially implemented|Owner guards, helmet, upload limits exist. Bound queries and context, filter credentials, remove response stacks.|
|Tests|Partially implemented|Nine Jest suites, earlier 190 passing. Add fixtures, integration checks, actual retrieval benchmark and browser pass.|

Order: repair retrieval and evidence first, then graphs and impact, overview and navigation, metrics, indexing, documentation and UI, security and validation. See IMPLEMENTATION_REPORT.md for final evidence and gaps.

## Delivery review

|Phase|Current status|Verification or remaining work|
|---|---|---|
|1 Retrieval|Partially implemented|Local keyword ranking, bounded scoring, diagnostics, repair validation and safe fallback tested. Crowd needs an embedding key and backfill. No live semantic or generation result.|
|2 Visualization|Partially implemented|All five modes rendered in Chrome. Fixture imports, references, routes and cycle membership passed. Grouping and analysis limitations are in the report.|
|3 Impact|Fully implemented and verified for the controlled graph|Reverse shortest paths, depth, consumer links, cycle termination and Chrome report checked. Static coverage is partial for real dynamic code.|
|4 Overview|Partially implemented|Local facts and endpoint references seen in Chrome. AI summary generation is opt-in and unverified.|
|5 Navigation|Partially implemented|Graph return, resize and keyboard controls verified. Mobile citation URL and visible multi-line selection verified. Live account flow unverified.|
|6 Metrics|Implemented but unverified|Fallback measurements observed in local retrieval and API tests. Live provider usage and rendered details pending.|
|7 Incremental index|Partially implemented|Change classification and vector reuse tests pass. Real GitHub sync, backup restoration and worker interruption not exercised.|
|8 Documentation|Implemented but unverified|Picker rendered. External generation and export not exercised.|
|9 Dashboard|Partially implemented|Workspace tools, dark graph and mobile health observed. Live job polling unverified.|
|10 Security and performance|Partially implemented|401, 403, error redaction and archive tests passed. Heuristics and single-process limits remain.|
|11 Validation|Partially implemented|196 tests, build, Chrome fixture, local Crowd graph and keyword evaluation. Live provider checks excluded by user choice and missing key.|
|12 Documentation|Fully implemented and verified|README and implementation report describe setup, execution evidence and limitations.|

# RepoPilot · AI codebase intelligence

**Prasad Anil Pawase** · [GitHub repository](https://github.com/prasad6425/RepoPilot-AI-Codebase-Intelligence)

RepoPilot helps developers explore an unfamiliar codebase and trace the potential effects of a change. Import a public GitHub repository or a ZIP, open a definition and follow its dependencies back to the files that use it.

**The problem.** A text match can locate a function without explaining its callers, the routes it supports or where to check an AI-generated explanation.

**The approach.** RepoPilot combines a source browser, static graphs and ranked code excerpts in one MERN workspace. File paths and line ranges let a reviewer check answers against the imported source.

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API_DOCUMENTATION.md) · [Postman](docs/postman/RepoPilot.postman_collection.json) · [Test results](docs/TESTING_REPORT.md) · [Limitations](docs/KNOWN_LIMITATIONS.md)

## What to try

| Core workflow | In the application |
|---|---|
| Organize projects | Register, sign in and manage your own imports from the dashboard. |
| Explore source | Open Explorer, filter paths, browse the file tree and read code in Monaco. |
| Trace dependencies | Use Visualization to inspect imports, definitions and inferred service relationships. |
| Review a change | Select a file or symbol in Impact Analysis and inspect the paths to consumers and possible tests. |
| Maintain the index | Check progress, vector coverage and issues in Indexing Health. Re-index stored files or sync a GitHub import. |

### Advanced features

- **Hybrid retrieval** combines BM25 keyword matches with cosine-ranked embeddings. The API reports the actual retrieval mode and fallback reason.
- **AI Assistant** stores conversations and checks citation ranges against retrieved excerpts. Documentation can draft an overview, architecture notes, module or symbol explanations, API notes, onboarding instructions and a README.
- **Incremental indexing** reuses matching files and chunks. Embedding repair can run independently.

Local MongoDB supports browsing, static analysis and keyword search without AI credentials. Generation needs an LLM provider. Semantic search additionally needs compatible OpenAI vectors and query embeddings. [Verification scope](docs/TESTING_REPORT.md) includes a live local ZIP workflow and keyword fallback. Live provider results remain unverified.

## Architecture and technology

```mermaid
flowchart LR
  UI[React 18 and Vite] -->|Axios with cookies| API[Node.js and Express]
  API -->|Mongoose| DB[(MongoDB)]
  API --> GH[GitHub REST API]
  API --> Job[In-process indexing job]
  Job --> Parse[Babel and Python AST]
  Parse --> Chunks[Source chunks]
  Chunks --> DB
  Job --> Emb[OpenAI embeddings]
  API --> Graph[Static analysis and impact]
  Graph --> DB
  API --> RAG[BM25, cosine and rank fusion]
  RAG --> DB
  RAG --> Emb
  RAG --> LLM[Groq or OpenAI chat]
```

The client uses React Router, Tailwind CSS, React Flow, Dagre and Monaco. Express uses bcrypt, JWT cookies, Helmet, Multer and adm-zip. Jest runs the backend tests.

1. **Indexing** filters an archive, stores files and queues a job. The job extracts symbols, splits source into line-addressable chunks and attempts embeddings. Check the job issue even after completion.
2. **Hybrid RAG** runs keyword and vector searches concurrently, merges ranks, limits excerpts and checks the model's cited ranges. A response can fall back to a single ranking or report insufficient evidence.
3. **Impact analysis** follows incoming references breadth-first from a selected node. The report includes distance, evidence paths, cycles and candidate tests.

### Repository layout

```text
backend/
  src/
    app.js, server.js, config/             HTTP assembly and startup
    routes/, controllers/, middleware/     request handling and access checks
    jobs/, models/, utils/                 indexing, persistence and import helpers
    services/                              parsers, chunker, dependency, embedding,
                                           retrieval, chat and llm
  tests/                                   Jest suites and fixtures
frontend/
  src/
    pages/, layouts/, components/          dashboard and workspace views
    context/, hooks/, services/            auth, state and API calls
docs/                                      design, assessment evidence and Postman
```

MongoDB stores `users`, `repositories`, `repofiles`, `indexjobs`, `codechunks`, `chatsessions`, `chatmessages` and `analysissnapshots`. GitHub sync can also create `syncbackups`. See the [schema map](docs/ARCHITECTURE.md#data-model).

## Run on Windows

Use PowerShell, Git, Node.js and npm, MongoDB Community Server and Python 3 available as `python` for Python parsing. The tested versions were Node 24.21.0, npm 11.19.0, MongoDB 8.2.3 and Python 3.13.11. Compass is optional. Keep both development servers on localhost and [review dependency findings](docs/KNOWN_LIMITATIONS.md#submission-security-review) before sharing access.

```powershell
git clone https://github.com/prasad6425/RepoPilot-AI-Codebase-Intelligence.git
Set-Location RepoPilot-AI-Codebase-Intelligence
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

### Local MongoDB and Compass

If installed as a Windows service, check `Get-Service MongoDB`. If stopped, run `Start-Service MongoDB` in an elevated PowerShell window. For a standalone installation with `mongod` on PATH, use a separate terminal instead.

```powershell
$dbPath = Join-Path $env:LOCALAPPDATA 'RepoPilot\data'
New-Item -ItemType Directory -Force -Path $dbPath | Out-Null
mongod --dbpath "$dbPath" --bind_ip 127.0.0.1 --port 27017
```

Connect Compass to `mongodb://127.0.0.1:27017/repopilot`. After registering and importing, refresh the database list. Compare `repositories.indexStatus` with the latest `indexjobs` entry and filter `repofiles` by its `repositoryId`. Avoid sharing source, vectors, account data or credentials in captures.

### Environment

Edit **backend/.env** locally. Replace the example JWT placeholder with a private random secret before starting. For a new setup this PowerShell command copies a random value to the clipboard without printing it. Paste it as `JWT_SECRET` and clear the clipboard.

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(48).toString('hex'))" | Set-Clipboard
```

| Setting | Local configuration |
|---|---|
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/repopilot` |
| `PORT`, `CLIENT_URL` | `5000` and `http://localhost:5173` |
| `NODE_ENV`, `JWT_EXPIRES_IN` | `development` and `7d` |
| `GITHUB_TOKEN` | Optional for public GitHub API quotas. Leave blank for ZIP imports. |
| `OPENAI_API_KEY`, `EMBEDDING_MODEL` | Optional for local keyword use. Default model is `text-embedding-3-small`. After configuring, restart and repair embeddings. |
| `LLM_PROVIDER`, `LLM_MODEL`, `LLM_MAX_TOKENS` | Choose `groq` with `GROQ_API_KEY` or `openai` with `OPENAI_API_KEY`. Set a model available to that account. Example reply limit is 1024. |
| Retrieval settings | [Example file](backend/.env.example) lists BM25, candidate, fusion, scan and context controls. Retrieval runs locally. `SEARCH_PROVIDER` does not switch to Atlas. |

Leave provider keys blank for a local-only ZIP trial. Configured providers can receive source excerpts. Vite proxies `/api` to localhost port 5000. Only set `frontend/.env` variable `VITE_API_URL` when overriding that base, including `/api`. Never put secrets in Vite variables.

### Start the backend

From the repository root in terminal one, run the following. Use `npm.cmd start` in the backend directory for execution without nodemon.

```powershell
Set-Location backend
npm.cmd run dev
```

Check [API health](http://localhost:5000/api/health) for `database` equal to `connected`.

### Start the frontend

From the repository root in terminal two, run the following.

```powershell
Set-Location frontend
npm.cmd run dev
```

Open [localhost:5173](http://localhost:5173), register a test account and upload a small ZIP with two JavaScript files where one imports the other. Wait for completion, open the imported file and inspect its callers.

## API overview

All paths start with `/api`. Register or log in to obtain the HTTP-only cookie. [All 28 routes](docs/API_DOCUMENTATION.md) include inputs, response fields and errors.

| Area | Examples |
|---|---|
| Health and identity | `GET /health`, `GET /auth/me` |
| Import and browse | `POST /repositories/upload`, `GET /repositories/:id/tree` |
| Analysis and indexing | `GET /repositories/:id/intelligence/impact`, `POST /repositories/:id/intelligence/index` |
| Search and conversation | `POST /search/hybrid`, `POST /chat/sessions/:sessionId/messages` |

## Testing

From the root, run the configured checks in their respective packages.

```powershell
Push-Location backend
npm.cmd test -- --runInBand
Pop-Location
Push-Location frontend
npm.cmd run build
Pop-Location
```

On 22 December 2026 at `ed03bed`, all **196 tests in 11 suites passed** on rerun. Vite built successfully with a 535.03 kB JavaScript chunk warning. [Testing report](docs/TESTING_REPORT.md) distinguishes mocked tests, local integration checks and outstanding manual work.

## Screenshots

Pending review and capture. See the [submission checklist](docs/SUBMISSION_CHECKLIST.md).

## Demonstration video

Pending recording and link verification.

## Code0 development experience

[Activity log](docs/CODE0_EXPERIENCE.md) records five CodeZero investigations, the prompts, screenshots and verification by revision.

## Limitations and next steps

Local scans are bounded, the graph displays up to 250 nodes at a time and static links can miss runtime behavior. Priorities include dependency upgrades, chat retention controls, scalable retrieval and browser regression tests. See [known limitations](docs/KNOWN_LIMITATIONS.md), the [original audit](docs/IMPLEMENTATION_AUDIT.md) and the [historical implementation report](docs/IMPLEMENTATION_REPORT.md).

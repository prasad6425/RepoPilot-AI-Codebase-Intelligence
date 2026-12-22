# Verification report · 22 December 2026

**Source tested** [ed03bed4efe4bdaa11df6f085a5d94f30a7fbeb4](https://github.com/prasad6425/RepoPilot-AI-Codebase-Intelligence/commit/ed03bed4efe4bdaa11df6f085a5d94f30a7fbeb4) in a fresh Windows checkout. Documentation changes followed testing. The [original implementation report](IMPLEMENTATION_REPORT.md) retains its historical measurements.

**Environment** Windows PowerShell, Node 24.21.0, npm 11.19.0, Python 3.13.11, Mongoose 8.24.15 and isolated MongoDB 8.2.3. Date follows local machine time (UTC+05:30). No project credentials used.

## Automated results

| Directory and command | Result | Evidence |
|---|---|---|
| Both packages, `npm ci --no-audit --no-fund` | Passed | Backend added 735 packages, frontend 214. |
| Backend, `npm test -- --runInBand` | Passed on rerun | 11 of 11 suites passed, 0 failed. 196 of 196 tests passed, 0 failed, 0 snapshots. 7.545 s. |
| Frontend, `npm run build` | Passed on rerun | Vite 5.4.21 transformed 1,642 modules in a 4.46 s build. JS 535.03 kB, gzip 172.66 kB. CSS 32.56 kB, gzip 7.14 kB. |
| Both packages, `npm audit --json` | Findings | Exit 1 for both. [Severity breakdown and actions](KNOWN_LIMITATIONS.md#submission-security-review). |
| Lint and frontend test scripts | Not Run | Neither package defines lint. Frontend defines no test script. |

PowerShell used `npm.cmd`. The first restricted Jest attempt passed 10 suites and 194 tests, with 1 suite and 2 tests failing on loopback EACCES. The first Vite attempt failed when esbuild could not read a parent directory to resolve vite.config.js. The same commands passed with ordinary Windows access and unchanged application code. Results above count only the final run.

**Warnings.** Vite warned about a minified chunk above 500 kB. npm reported deprecations including Multer 1.x, tar, glob and rimraf, and install-script notices for bcrypt, @parcel/watcher and esbuild. No Jest snapshots were configured.

## Coverage and test boundaries

| Area | What ran | Boundary |
|---|---|---|
| Unit tests | Token cookies, JWT checks, bcrypt, parser fixtures, chunk boundaries, ZIP safeguards, BM25, cosine and RRF | Real local algorithms and fixtures, simulated response objects for cookies |
| Service integration | Dependency resolution, embeddings, chat and retrieval behavior | Model doubles, fake vectors and mocked retrieval or LLM calls as applicable |
| Static analysis | Graph fixtures, impact paths and incremental differences | Synthetic source files |
| API validation | Jest intelligence API suite exercises HTTP authentication, ownership and insufficient evidence | Real Express listener with model spies and mocked retrieval |
| Database integration | Separate local smoke run below | Real MongoDB and Mongoose, outside the Jest totals |
| Security | ZIP and authentication tests, ownership checks, dependency and repository review | Limited checks. No penetration or load test |
| UI | Production compilation passed | Browser interaction and rendering **Not Run** |
| Retrieval evaluation | Local fixture query and fallback checks below | Live semantic ranking, combined ranking with both branches and the historical evaluation set **Not Run** |

### Local HTTP and database smoke run

An ad hoc Node harness loaded `src/app.js` on loopback with an ephemeral JWT secret, no provider keys and a separate temporary MongoDB data directory. It used two synthetic accounts and an in-memory ZIP containing `main.js` importing `calculateTax` from `math.js`. It asserted response statuses, database connectivity, job completion and message count. This was a single small run outside the committed test suite.

| Operation | Observed |
|---|---|
| Health and access | Connected database, anonymous repository request 401, registration 201, logout, login and profile 200 |
| ZIP and indexing | Upload 201, completed status. Repository list, tree, path filter, source, file dependencies and index health 200 |
| Graph | Graph and impact 200. Target math.js produced three entries including the seed. Invalid documentation kind returned 400. |
| Retrieval | `calculateTax` returned five keyword chunks. Semantic returned 503 unavailable. Hybrid returned 200 with five chunks, mode keyword and degraded true. |
| Chat | Session created 201. List and detail 200. Unmatched query returned 200 and subsequent history contained two messages. |
| Maintenance | Repair without a key returned 409. ZIP sync returned 400. Reindex returned 202 and reached completed. |
| Ownership | Second account received 403 for the first account's graph, keyword search and chat session. |

For reproduction, use the [README setup](../README.md) and [Postman guide](API_DOCUMENTATION.md) against a disposable database. The collection passed Postman v2.1 JSON Schema validation and a method/path comparison with Express (30 requests, 28 distinct routes). Import into the Postman desktop client was **Not Run**.

### Defects and unresolved checks

- Source review found that repository deletion leaves chat sessions and messages, and some rejected GitHub or multipart inputs surface as generic 500 errors. These paths were **Not Run** live.
- No application defects were fixed during documentation work. The two execution restrictions were resolved by rerunning outside the sandbox.
- Live GitHub import and successful sync, external AI calls, interrupted jobs and deletion were **Not Run**. No provider credentials were used. The local fixture gives no recall, MRR or answer-quality benchmark. See [historical evaluation](IMPLEMENTATION_REPORT.md#local-retrieval-evaluation) for the earlier dataset.

## Manual functional test plan

All rows refer to interactive verification. Automated checks above do not change these statuses. Use only disposable test accounts, repositories and sanitized screenshots.

| Workflow | Action and expected evidence | Status |
|---|---|---|
| Clean setup | Follow Windows instructions, confirm connected health and load landing page | Not Run |
| Account lifecycle | Register, try duplicate and bad login, refresh session, log out and revisit a protected URL | Not Run |
| Dashboard | Compare two accounts and confirm each sees only its own imports | Not Run |
| GitHub | Import a small public project, check branch and duplicate rejection | Not Run |
| ZIP | Import a valid archive, try an empty or unsupported archive and inspect error feedback | Not Run |
| Progress | Watch queued or processing progress reach completion and compare Compass counts | Not Run |
| Explorer | Expand folders, filter a path, open Monaco and revisit recent files | Not Run |
| Search | Compare keyword, semantic and hybrid API results before and after embedding repair | Not Run |
| Graph | Switch structure, file, architecture and symbol views, inspect evidence and a cycle | Not Run |
| Impact | Choose a known definition and verify direct and indirect callers against source | Not Run |
| Assistant | Ask a grounded question, follow citation lines, reload history and try an unsupported question | Not Run |
| Documentation | Request each kind, choose module and symbol targets, verify cited ranges and overview reuse | Not Run |
| Health and repair | Configure a permitted provider, restart, repair and inspect missing and invalid counts | Not Run |
| Reindex and recovery | Reindex unchanged files, check reuse and retry an interrupted disposable job | Not Run |
| Sync | Add, edit and remove files upstream, sync and check counters, graph and stale chunks | Not Run |
| Cleanup | Delete a disposable chat, confirm message removal, then delete the test repository and verify remaining records | Not Run |
| Presentation | Check narrow and wide layouts, keyboard navigation and capture sanitized evidence | Not Run |

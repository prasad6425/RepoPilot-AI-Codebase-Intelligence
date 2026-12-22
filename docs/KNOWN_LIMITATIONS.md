# Known limitations and security review

[Architecture](ARCHITECTURE.md) · [Execution evidence](TESTING_REPORT.md) · [Submission checklist](SUBMISSION_CHECKLIST.md)

## Implemented behavior and limits

| Area | Current behavior | Practical consequence |
|---|---|---|
| Local retrieval | Node scores keyword text in memory and scans model-matched vectors in batches. Each branch defaults to 20,000 chunks. Health scans stored vectors. | Larger indexes can omit relevant chunks and increase latency and memory use. The [Atlas guide](../backend/ATLAS_SEARCH_SETUP.md) is historical. No active Atlas selection branch uses SEARCH_PROVIDER. |
| Embeddings | OpenAI credentials and a supported model are required for semantic queries and indexing vectors. A completed job can carry a provider issue. | Check counts, model and dimensions. Ready can mean partial coverage. Groq chat credentials alone cannot enable semantic retrieval. |
| Verification | The local smoke run exercised real keyword fallback and a semantic 503. | Live semantic quality, true two-branch fusion and generation remain unverified. |
| Imports | Public GitHub default branch or ZIP. Archive limit 100 MiB, individual file limit 512 KiB, 2,000 accepted files and 50× expansion guard with a 1 MiB base floor. | Initial imports may omit large, filtered or excess files. Strict sync can fail at the count limit. In-memory extraction consumes RAM. GitHub quotas, redirects and network timeouts can interrupt imports. |
| Static analysis | Babel and Python AST extraction plus path, name and route heuristics. Some files only have text windows. | Dynamic calls, ambiguous names, decorated or mounted routes, aliases, instance methods and runtime configuration can cause missing or incorrect edges. |
| Graph and impact | UI shows up to 250 filtered nodes. Each snapshot fits in one MongoDB document. Reverse traversal has depth 1–12 and retains one shortest path per node. | Narrow the view and inspect actual call sites. Test candidates come from filenames. No runtime execution or risk prediction occurs. |
| Incremental updates | Sync redownloads the archive. Reuse depends on path, file digest, counts and chunk positions. Renames appear as removal and addition. | Reindex can skip unchanged files even after parser changes. PID recovery assumes a single host. Partial writes, stale PIDs and retained backups require review. |
| Answers | Groq or OpenAI must be reachable with the selected model. Estimates use characters divided by four. Context and history are truncated. | Quotas, latency and provider failures affect output. A valid citation proves only that a range was supplied. Check claims, generated instructions and suggested edits manually. |

## Submission security review

Review of `ed03bed` on 22 December 2026. The audit preceded the local submission cleanup. Credentials, Git history and dependency lockfiles were left unchanged.

| Check | Finding and action |
|---|---|
| Tracked files | Root .gitignore covers .env, node_modules, dist and .DS_Store. No tracked live environment file, node_modules, dist output or screenshot was found. Only backend/.env.example is tracked as an environment file. Keep local variants such as .env.local out of Git as well. |
| Cache and logs | The audited commit tracked **1,814 .npm-cache files**, including two npm debug logs. The prepared checkout removes these files and adds ignore rules for npm caches and debug logs. The deletions are pending commit and earlier revisions still contain the files. |
| Secret screening | Pattern scan across 1,887 unique reachable Git blobs plus review of the example and tests found no confirmed live API key, database credential or production JWT secret. Matches included example and test JWT values and cache strings. This does not rule out encoded or compressed secrets. Replace the sample JWT placeholder locally. Review historical files and any new media before publication. |
| Ownership | Repository and intelligence handlers compare owner IDs. Search checks owner and completed status. Chat checks the session user and checks repository ownership for creation and questions. Listing filters by user. Live second-account checks returned 403 on three routes. |
| Retention | [Repository deletion](../backend/src/controllers/repositoryController.js) omits chat sessions and messages. History reads check session ownership and can outlive the repository. Delete sensitive chats first. Sync backups retain previous source. |
| Provider boundary | Sensitive-path checks and pattern redaction are best effort. Raw source, questions and responses can remain in MongoDB. Excerpts and queries may leave the machine. Only import code authorized for the configured services. |
| HTTP controls | JWT cookie, CORS, Helmet and an in-process POST limit are present. There is no shared rate-limit store or explicit CSRF token check. Logs omit request bodies in Morgan, but review server errors and npm logs before sharing. Keep the assessment local. |
| Error handling | Some invalid GitHub inputs and Multer failures surface as generic 500 responses. Users may need to check URL format, file type, size and quota separately. |

### Dependency audit

`npm audit --json` against both installed lockfiles included development dependencies. Counts are npm vulnerability entries including transitive relationships. They do not establish exploitability of every application path.

| Package | Moderate | High | Critical | Total |
|---|---:|---:|---:|---:|
| backend | 19 | 1 | 3 | 23 |
| frontend | 3 | 2 | 1 | 6 |

- Backend critical entries include mongodb, mongoose and tar. Review the [MongoDB driver advisory](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) and [tar advisory](https://github.com/advisories/GHSA-23hp-3jrh-7fpw). The high entry is @mapbox/node-pre-gyp.
- Frontend has a [critical Vite advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) and high entries for DOMPurify and react-router. Keep the development server off public interfaces.
- Prioritize compatible fixes, inspect lockfile changes, rerun both audits and repeat regression tests before wider use. No automated dependency fixes were applied.

## Proposed improvements

These are future work. Add explicit chat and backup retention rules, consistent input errors, durable job coordination and rollback, versioned parser invalidation, indexed retrieval for larger corpora, browser tests and a provider-backed evaluation with reviewed answers.

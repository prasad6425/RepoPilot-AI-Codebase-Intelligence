# Code0 development experience

**22 December 2026 · Prasad Anil Pawase · RepoPilot**

Five development investigations ran inside the **CodeZero AI IDE** VS Code panel (extension `frigga.code0` v2.3.6) with **OpenAI Codex** selected as its provider. The ZIP trace ran in its own turn. The other four activities ran as separately numbered requests in a second turn. The CodeZero workspace was Frigga Project, commit `ec4617e`. The separate assessment checkout at `ed03bed` contains newer application features and the submission documentation. Each result below identifies the revision verified.

The activities covered source tracing, regression test design, an implementation comparison, repository maintenance and data retention. The proposed test, ignore rules and retention changes were reviewed without applying them to either checkout. Screenshots show the CodeZero responses with local checkout paths redacted. The activity records preserve the relevant repository-relative references.

## 1. Trace ZIP import through indexing

- **Objective.** Confirm the upload contract, asynchronous job status and embedding failure behavior.
- **CodeZero result.** Traced the dialog through the dashboard hook and Axios service to the authenticated Express route. It identified Multer’s `archive` field, the controller’s 201 response, and the indexing job’s `filesFailed` increment when embedding fails. It proposed a two-file fixture.
- **Relevant files at ec4617e.** `frontend/src/components/ImportZipDialog.jsx:33`, `frontend/src/services/repositoryService.js:21`, `backend/src/middleware/uploadMiddleware.js:34`, `backend/src/controllers/repositoryController.js:125–139`, `backend/src/jobs/indexingJob.js:69–92`.
- **Independent verification.** A live Express run with an isolated MongoDB instance accepted the synthetic ZIP with 201, reported two files, and reached `completed` despite an absent embedding key. Both file-content responses matched the original files. Browser interaction was **Not Run**.
- **Outcome.** Confirmed the core upload contract and expected keyless degradation on `ec4617e`. [CodeZero screenshot](code0-evidence/01-zip-codezero.png)

## 2. Review hybrid retrieval fallback coverage

- **Objective.** Find a regression test worth adding without duplicating the existing keyword-fallback cases.
- **CodeZero result.** Found existing coverage for a vector failure with keyword hits. Proposed a test in which both retrievers reject, `askQuestion` rejects with the keyword error, and the LLM is never called. CodeZero reported that its proposed test passed when injected in memory. It reported a cache-permission issue in its first Jest invocation.
- **Relevant files at ec4617e.** `backend/src/services/chat/chatService.js:10–25` and `backend/tests/chat/chatService.test.js:68–85`.
- **Independent verification.** Ran `npm.cmd test -- --runInBand --runTestsByPath tests/chat/chatService.test.js` on `ec4617e`. All **19 existing tests passed**, including keyword fallback. The suite emitted expected warnings from mocked vector failures. The proposed new test was **Not Run** independently.
- **Outcome.** Kept the existing fallback coverage and recorded the adjacent regression proposal. [CodeZero screenshot](code0-evidence/02-fallback-codezero.png)

## 3. Compare dependency direction and reverse impact by revision

- **Objective.** Confirm edge direction and whether a depth-limited reverse traversal is implemented.
- **CodeZero result.** Found `GET /api/repositories/:id/dependencies` on `ec4617e` and no impact route or reverse breadth-first traversal on that revision. It identified the existing consumer → dependency direction and proposed a three-file fixture for checking reverse traversal. It noted that a computed import can escape static matching.
- **Relevant files.** On `ec4617e`, `backend/src/routes/repositoryRoutes.js:21`, `backend/src/services/dependency/dependencyService.js` and its Jest suite. On `ed03bed`, `backend/src/routes/intelligenceRoutes.js` and `backend/src/services/dependency/intelligence.js`.
- **Independent verification.** Confirmed that only the dependency endpoint exists on `ec4617e`. Its dependency suite passed **34 tests**. Ran a three-file JavaScript fixture directly against the assessment revision’s graph builder and impact function. Depth 1 returned the seed and direct consumer. Depth 2 also returned the indirect consumer.
- **Outcome.** Verified the checkout difference and tested reverse traversal on the revision that implements it. Browser graph interaction was **Not Run**. [CodeZero screenshot](code0-evidence/03-impact-codezero.png)

## 4. Check tracked npm artifacts and proposed ignore rules

- **Objective.** Determine which generated npm files Git tracks and validate patterns that cover them.
- **CodeZero result.** Counted zero tracked npm cache files and debug logs in `ec4617e`. Proposed `.npm/` and `npm-debug.log*` for the root `.gitignore` and recommended verifying with `git check-ignore --no-index -v`.
- **Relevant files.** Root `.gitignore` and the Git index in both checkouts.
- **Independent verification.** Git independently returned **0** for the tracked cache and log paths on `ec4617e` and **1,814** tracked `.npm-cache/` entries, including two debug logs, on `ed03bed`. Added `.npm-cache/` to a temporary excludes file alongside CodeZero’s proposed rules. Verified that all four sample paths matched, including both backend and frontend cache paths.
- **Outcome.** Refined the proposal to cover the assessment revision’s actual cache directory. The temporary rules were used for verification. During submission cleanup, the verified patterns were added to the prepared checkout and the generated cache files were removed from its working tree. [CodeZero screenshot](code0-evidence/04-ignore-codezero.png)

## 5. Verify chat history after repository deletion

- **Objective.** Establish the current retention behavior and define acceptance criteria for a future cleanup change.
- **CodeZero result.** Found that `ec4617e` removes repository files, index jobs and the repository document while retaining chat and chunk data. Chat history uses session ownership. Asking a new question also checks that the linked repository exists, belongs to the caller and is indexed. CodeZero proposed purging formerly linked chunks, chats and messages if repository deletion is intended to remove derived data.
- **Relevant files at ec4617e.** `backend/src/controllers/repositoryController.js:177–183`, `backend/src/controllers/chatController.js:13–44,97–129`.
- **Independent verification.** In a fresh, disposable MongoDB data directory, created a test repository, session and synthetic message. Repository deletion returned 200. Reading the existing message still returned 200, and asking a new question returned 404. Deleting the synthetic session returned 200, removed its messages and caused subsequent history requests to return 404. The future cascade and its cross-account acceptance cases were **Not Run**.
- **Outcome.** Confirmed owner-visible chat retention on the reviewed revision. Kept cleanup as a proposal. [CodeZero screenshot](code0-evidence/05-retention-codezero.png)

## Prompts sent in CodeZero

<details>
<summary>Turn 1 · ZIP import trace</summary>

```text
Use RepoPilot’s CodeZero repository context to trace a ZIP import from ImportZipDialog through the Axios client and Express router to repository persistence and the background indexing job. Cite file paths and line numbers for the multipart field, the 201 response, the operation that marks the repository completed, and where an embedding failure becomes a job issue. Use the graph or feature mapping where it helps. Give me one concise smoke test using a two-file JavaScript ZIP. Read only. Use only tracked application source. Exclude credentials, environment files, and personal data.
```

</details>

<details>
<summary>Turn 2 · Fallback, impact, Git ignore and retention</summary>

```text
Complete four more distinct RepoPilot development activities. These are read-only: do not edit, commit, delete, or open credentials, environment files, logs or personal data. Read only tracked relevant application source and tests. Give four separately titled, concise responses with file:line citations and the exact proposed edits or tests where applicable. Do not claim verification you did not run.

2. Inspect RepoPilot’s retrieveChunks function and the existing chat service tests. Determine whether keyword fallback with a rejected vector branch is already tested with nonempty keyword results. If a gap exists, propose one regression test that verifies keyword mode, degraded=true, a fallback reason and the retained keyword hit. If that exact case is already covered, identify one uncovered adjacent case involving an empty successful branch or a total retrieval failure and explain why it is worth testing. Show a proposed mock-based test and the focused Jest command. Report the actual test result and any existing coverage you reused.

3. Trace RepoPilot’s impact endpoint to its graph builder and reverse breadth-first traversal. Show the direction of each edge using one concrete fixture from the existing graph tests. Identify where depth, the visited set, and the test-path heuristic affect the returned result. Give me a three-file JavaScript example to verify whether a direct consumer and an indirect consumer appear at depths 1 and 2. Cite the code and explain one dynamic call the static analysis could miss. Read only.

4. Review RepoPilot’s Git ignore rules and identify generated npm caches and debug logs already tracked in the index. Report counts and paths only and avoid printing log contents or secret values. Propose the smallest .gitignore change to prevent future npm cache and debug-log additions. Show the proposed .gitignore rule only. Explain how git check-ignore --no-index verifies the new patterns for already tracked paths. Leave the Git index, existing files and history intact.

5. Trace repository deletion and chat deletion in RepoPilot. List the collections each controller removes, explain whether a deleted repository’s chat history remains accessible to its owning user, and show which checks apply when reading history versus asking a new question. Cite file paths and lines. Propose a retention decision and acceptance tests for current behavior and any future cleanup change. Read only. Do not delete data or modify source.
```

</details>

# MongoDB Atlas Search & Vector Search — Setup Guide

RepoPilot requires two indexes on the `codechunks` collection.

---

## Prerequisites

- MongoDB Atlas cluster M10 or higher (Vector Search requires M10+).
- Atlas project with a database named `repopilot` (or whatever `MONGODB_URI` points to).
- The `codechunks` collection must exist (it is created automatically when the
  first repository is indexed).

---

## Index 1 — Atlas Search (BM25 keyword retrieval)

**Index name:** `code_chunks_text`
(matches `ATLAS_SEARCH_INDEX` in `retrievalConfig.js`)

### Steps

1. In the Atlas UI, open your cluster → **Search** tab → **Create Search Index**.
2. Choose **JSON Editor**.
3. Select database `repopilot`, collection `codechunks`.
4. Set the index name to `code_chunks_text`.
5. Paste the definition below and click **Create**.

### Index definition

```json
{
  "mappings": {
    "dynamic": false,
    "fields": {
      "repositoryId": {
        "type": "objectId"
      },
      "content": {
        "type": "string",
        "analyzer": "lucene.standard"
      },
      "symbolName": {
        "type": "string",
        "analyzer": "lucene.standard"
      },
      "filePath": {
        "type": "string",
        "analyzer": "lucene.keyword"
      },
      "chunkType": {
        "type": "string",
        "analyzer": "lucene.keyword"
      }
    }
  }
}
```

### Why these field types

| Field | Type | Reason |
|---|---|---|
| `repositoryId` | `objectId` | Enables the `equals` filter inside `$search` — pushes the repo constraint into the index scorer rather than a post-filter, so only this repo's chunks are scored |
| `content` | `string` / `lucene.standard` | Standard tokeniser: lowercases, removes punctuation, splits on whitespace — good general-purpose BM25 |
| `symbolName` | `string` / `lucene.standard` | Allows matching function/class names in queries |
| `filePath` | `string` / `lucene.keyword` | Exact-path matching; keyword analyser treats the whole path as one token |

---

## Index 2 — Atlas Vector Search (semantic retrieval)

**Index name:** `code_chunks_vector`
(matches `ATLAS_VECTOR_INDEX` in `retrievalConfig.js`)

### Steps

1. In the Atlas UI, open your cluster → **Search** tab → **Create Search Index**.
2. Choose **JSON Editor**.
3. Select database `repopilot`, collection `codechunks`.
4. Set the index name to `code_chunks_vector`.
5. Paste the definition below, **adjusting `numDimensions`** to match your
   `EMBEDDING_MODEL` setting, then click **Create**.

### Index definition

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

### numDimensions by model

| `EMBEDDING_MODEL` env var | `numDimensions` |
|---|---|
| `text-embedding-3-small` (default) | **1536** |
| `text-embedding-ada-002` | **1536** |
| `text-embedding-3-large` | **3072** |

**The index must be recreated if you change the embedding model.**
Vectors produced by different models are not comparable; mixing them in one
index produces meaningless similarity scores.

### Why cosine similarity

Code embeddings are direction-sensitive (the angle between vectors captures
semantic meaning) but not magnitude-sensitive (a longer function does not
produce a "larger" vector). Cosine normalises for magnitude, making it the
correct choice here. Dot-product would require all vectors to be unit-normalised
first; Euclidean distance penalises magnitude differences that carry no meaning.

---

## Environment variables

Add these to `backend/.env`:

```
ATLAS_SEARCH_INDEX=code_chunks_text
ATLAS_VECTOR_INDEX=code_chunks_vector
EMBEDDING_MODEL=text-embedding-3-small
```

If the variables are omitted, `retrievalConfig.js` falls back to the same
default names shown above.

---

## Verifying the indexes

After creation, Atlas shows the index status as **Active** (green) once it has
finished building. You can test immediately with:

```bash
# Keyword search
curl -X POST http://localhost:5000/api/search/keyword \
  -H "Content-Type: application/json" \
  -b "token=<your_jwt>" \
  -d '{"query":"authentication middleware","repositoryId":"<id>"}'

# Semantic search
curl -X POST http://localhost:5000/api/search/semantic \
  -H "Content-Type: application/json" \
  -b "token=<your_jwt>" \
  -d '{"query":"how does login work","repositoryId":"<id>"}'

# Hybrid search
curl -X POST http://localhost:5000/api/search/hybrid \
  -H "Content-Type: application/json" \
  -b "token=<your_jwt>" \
  -d '{"query":"JWT token verification","repositoryId":"<id>","topK":5}'
```

---

## Common errors

| Error | Cause | Fix |
|---|---|---|
| `PlanExecutor error: $vectorSearch is not allowed` | Cluster tier too low | Upgrade to M10+ |
| `index not found: code_chunks_vector` | Index not created or wrong name | Check Atlas UI; verify `ATLAS_VECTOR_INDEX` env var |
| `Vector search failed: could not embed query` | `OPENAI_API_KEY` missing or invalid | Set the key in `.env` |
| `Repository is not fully indexed (status: processing)` | Indexing job still running | Wait for `indexStatus: completed` |
| `206 Partial Content` with `degraded: true` | Vector search failed at query time | Check `reason` field in response; usually an API key or index issue |

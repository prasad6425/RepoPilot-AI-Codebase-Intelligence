const { keywordSearch }        = require('../retrieval/bm25Service');
const { vectorSearch }         = require('../retrieval/vectorService');
const { reciprocalRankFusion } = require('../retrieval/rrfService');
const { RRF_K, DEFAULT_TOP_K } = require('../retrieval/retrievalConfig');
const { chatCompletion }       = require('../llm/llmProvider');
const { LLM_CONFIG, SYSTEM_PROMPT } = require('../llm/llmConfig');

// ── Retrieval ─────────────────────────────────────────────────────────────────

async function retrieveChunks(query, repositoryId, topK) {
  const [keywordResults, vectorOutcome] = await Promise.all([
    keywordSearch(query, repositoryId, { topK: Number(process.env.KEYWORD_TOP_K || 20) }),
    vectorSearch(query, repositoryId, { topK: Number(process.env.VECTOR_TOP_K || 20) }).then(
      (r)   => ({ ok: true,  results: r }),
      (err) => ({ ok: false, error: err.message })
    ),
  ]);

  if (!vectorOutcome.ok) {
    console.warn(`[chatService] vector search degraded: ${vectorOutcome.error}`);
    return { chunks: keywordResults.slice(0, topK), degraded: true };
  }

  const fused = reciprocalRankFusion(
    [keywordResults, vectorOutcome.results],
    { k: RRF_K, topK }
  );
  return { chunks: fused, degraded: false };
}

// ── Prompt assembly ───────────────────────────────────────────────────────────

function buildContextBlock(chunks) {
  if (chunks.length === 0) return '';

  return chunks.map((c, i) => {
    const body = c.content.length > LLM_CONFIG.MAX_CHUNK_CHARS
      ? c.content.slice(0, LLM_CONFIG.MAX_CHUNK_CHARS) + '\n… [truncated]'
      : c.content;

    return (
      `<context index="${i + 1}" file="${c.filePath}" ` +
      `lines="${c.startLine}-${c.endLine}">\n${body}\n</context>`
    );
  }).join('\n\n');
}

function buildMessages(question, contextBlock, history) {
  const maxPairs = LLM_CONFIG.MAX_HISTORY_TURNS;
  const trimmed  = history.slice(-maxPairs * 2);

  const userContent = contextBlock
    ? `${contextBlock}\n\n---\nQuestion: ${question}`
    : `Question: ${question}`;

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...trimmed,
    { role: 'user',   content: userContent },
  ];
}

// ── Citation extraction ───────────────────────────────────────────────────────

/**
 * Parse [filename:startLine-endLine] citations from the reply and
 * cross-reference against actual retrieved chunks.
 * Only citations that match a real chunk are returned — prevents hallucination.
 */
function extractCitations(replyText, chunks) {
  const cited   = new Map();
  const pattern = /\[([^\]]+):(\d+)-(\d+)\]/g;
  let match;

  while ((match = pattern.exec(replyText)) !== null) {
    const [, filePath, startStr, endStr] = match;
    const startLine = parseInt(startStr, 10);
    const endLine   = parseInt(endStr,   10);

    const chunk =
      chunks.find(
        (c) => c.filePath === filePath && c.startLine <= startLine && c.endLine >= endLine
      ) || chunks.find((c) => c.filePath === filePath);

    if (chunk && !cited.has(chunk.chunkId)) {
      cited.set(chunk.chunkId, {
        chunkId:   chunk.chunkId,
        filePath:  chunk.filePath,
        startLine: chunk.startLine,
        endLine:   chunk.endLine,
      });
    }
  }

  // If the model cited nothing, surface the top-3 retrieved chunks implicitly
  if (cited.size === 0 && chunks.length > 0) {
    chunks.slice(0, 3).forEach((c) => {
      cited.set(c.chunkId, {
        chunkId:   c.chunkId,
        filePath:  c.filePath,
        startLine: c.startLine,
        endLine:   c.endLine,
      });
    });
  }

  return [...cited.values()];
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Full RAG pipeline for a single user question.
 *
 * @param {string} question
 * @param {string} repositoryId
 * @param {Array}  history  Prior messages [{role, content}]
 * @returns {Promise<{ answer:string, citations:Array, degraded:boolean }>}
 */
async function askQuestion(question, repositoryId, history = []) {
  const topK = Number(process.env.HYBRID_TOP_K || LLM_CONFIG.MAX_CONTEXT_CHUNKS);

  const { chunks, degraded } = await retrieveChunks(question, repositoryId, topK);

  const contextBlock = buildContextBlock(chunks);
  const messages     = buildMessages(question, contextBlock, history);

  const answer     = await chatCompletion(messages, LLM_CONFIG);
  const citations  = extractCitations(answer, chunks);

  return { answer, citations, degraded };
}

module.exports = { askQuestion };

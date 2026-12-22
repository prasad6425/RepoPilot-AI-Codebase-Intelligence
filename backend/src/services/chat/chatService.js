const { keywordSearch } = require('../retrieval/bm25Service')
const { vectorSearch } = require('../retrieval/vectorService')
const { reciprocalRankFusion } = require('../retrieval/rrfService')
const { DEFAULT_TOP_K, RRF_K, CONTEXT } = require('../retrieval/retrievalConfig')
const { chatCompletion } = require('../llm/llmProvider')
const { LLM_CONFIG, SYSTEM_PROMPT } = require('../llm/llmConfig')
const { redact, sensitivePath } = require('../../utils/sourceSafety')

async function retrieveChunks(query, repositoryId, topK=DEFAULT_TOP_K, k=RRF_K) {
  const started = Date.now()
  const metrics = {}
  const [keyword, semantic] = await Promise.allSettled([
    keywordSearch(query,repositoryId,{metrics}),
    vectorSearch(query,repositoryId,{metrics})
  ])
  const words = keyword.value || []
  const vectors = semantic.value || []
  const reasons = []
  if (semantic.reason) reasons.push(semantic.reason.safe ? semantic.reason.message : 'Semantic retrieval failed. Check indexing health.')
  if (keyword.reason) reasons.push('Keyword retrieval failed. Check the repository index.')
  const mode = vectors.length ? (words.length ? 'hybrid' : 'semantic') : (words.length ? 'keyword' : 'unavailable')
  const fused = reciprocalRankFusion([words,vectors],{k,topK:words.length+vectors.length})
  Object.assign(metrics,{mode,reason:reasons.join(' '),keyword:words.length,semantic:vectors.length,
    fused:fused.length,retrievalMs:Date.now()-started})
  return {chunks:fused.slice(0,topK),degraded:!!reasons.length,retrieval:metrics}
}

function contextFor(chunks) {
  const selected = []
  let budget = CONTEXT*4
  for (const chunk of chunks) {
    if (sensitivePath(chunk.filePath)) continue
    const content = redact(chunk.content).slice(0,Math.min(LLM_CONFIG.MAX_CHUNK_CHARS,budget))
    if (!content.trim()) continue
    const endLine = Math.min(chunk.endLine,chunk.startLine+content.split('\n').length-1)
    selected.push({...chunk,content,endLine})
    budget -= content.length
    if (budget <= 0) break
  }
  return selected
}

function validateAnswer(text,chunks) {
  const citations = new Map()
  const answer = text.replace(/\[([^\]\n]+):(\d+)(?:-(\d+))?\]/g,(marker,path,a,b=a)=>{
    const startLine = Number(a), endLine = Number(b)
    const chunk = chunks.find(c => c.filePath===path && c.startLine<=startLine && startLine<=endLine && endLine<=c.endLine)
    if (!chunk) return ''
    citations.set(marker,{chunkId:chunk.chunkId,filePath:path,startLine,endLine})
    return marker
  })
  return {answer:answer.trim(),citations:[...citations.values()]}
}

async function askQuestion(question, repositoryId, history=[], focus) {
  const start = Date.now()
  const casual = /^(hi|hey|hello|thanks|thank you|good (morning|afternoon|evening)|how are you)( there)?[!.? ]*$/i.test(question.trim())
  const result = casual ? {chunks:[],degraded:false,retrieval:{mode:'conversation'}} :
    await retrieveChunks(focus ? focus+' '+question : question,repositoryId)
  const {degraded,retrieval} = result
  const chunks = contextFor(result.chunks)
  retrieval.context = chunks.map(({content,...info}) => info)
  retrieval.contextTokensEstimate = Math.ceil(chunks.reduce((sum,c)=>sum+c.content.length,0)/4)
  const insufficient = 'I could not find enough evidence in the indexed source. Try a file path or symbol name.'
  if (!casual && !chunks.length) return {answer:insufficient,citations:[],degraded,retrieval:{...retrieval,totalMs:Date.now()-start}}
  const evidence = chunks.map(({filePath,startLine,endLine,content}) =>
    JSON.stringify({filePath,startLine,endLine,content}).replace(/</g,'\\u003c')).join('\n')
  const messages = [
    {role:'system',content:casual ? 'Respond briefly to the greeting without making claims about a repository.' :
      SYSTEM_PROMPT+'\nUse full paths. Cite at least one exact source range for any substantive answer. If unrelated or unsupported, say the evidence is insufficient.'},
    ...history.slice(-LLM_CONFIG.MAX_HISTORY_TURNS*2).map(m=>({role:m.role,content:redact(m.content.slice(0,1500))})),
    {role:'user',content:(casual?'':'<context>\n'+evidence+'\n</context>\n')+redact(question)}
  ]
  const llmStart = Date.now()
  const text = await chatCompletion(messages,{...LLM_CONFIG,metrics:retrieval})
  retrieval.llmMs = Date.now()-llmStart
  retrieval.totalMs = Date.now()-start
  const reply = validateAnswer(redact(text),chunks)
  if (!casual && !reply.citations.length) reply.answer = insufficient
  return {...reply,degraded,retrieval}
}

module.exports = {askQuestion,retrieveChunks,validateAnswer,contextFor}

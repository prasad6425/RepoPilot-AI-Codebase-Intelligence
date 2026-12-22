function setting(name, fallback, max, min = 1) {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback
}
module.exports = {
  DEFAULT_TOP_K:setting('HYBRID_TOP_K',8,50),
  KEYWORD_TOP_K:setting('KEYWORD_TOP_K',20,100),
  VECTOR_TOP_K:setting('VECTOR_TOP_K',20,100),
  RRF_K:setting('RRF_K',60,10000),
  MAX_CHUNKS:setting('LOCAL_SEARCH_MAX_CHUNKS',20000,100000),
  BATCH:setting('VECTOR_BATCH_SIZE',64,1000),
  CONTEXT:setting('CONTEXT_TOKEN_BUDGET',3000,16000)
}

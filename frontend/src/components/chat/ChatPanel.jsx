import { useEffect, useRef, useState } from 'react'
import {
  MessageSquare, Plus, Trash2, Send, Loader2,
  AlertCircle, FileCode2, ChevronRight, Bot, User,
} from 'lucide-react'
import useChat from '../../hooks/useChat'

// ── Markdown-lite: render **bold**, `code`, and code blocks ──────────────────

function renderContent(text) {
  const lines = text.split('\n')
  const out   = []
  let inCode  = false
  let codeBuf = []
  let lang    = ''

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.startsWith('```')) {
      if (!inCode) {
        inCode = true
        lang   = line.slice(3).trim()
        codeBuf = []
      } else {
        out.push(
          <pre key={i} className="my-2 rounded-lg bg-navy-950 border border-navy-600 p-3 overflow-x-auto text-xs font-mono text-slate-200">
            <code>{codeBuf.join('\n')}</code>
          </pre>
        )
        inCode = false
        codeBuf = []
        lang = ''
      }
      continue
    }
    if (inCode) { codeBuf.push(line); continue }

    // Inline formatting
    const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/)
    const spans = parts.map((p, j) => {
      if (p.startsWith('`') && p.endsWith('`'))
        return <code key={j} className="px-1 py-0.5 rounded bg-navy-700 text-accent-cyan text-xs font-mono">{p.slice(1, -1)}</code>
      if (p.startsWith('**') && p.endsWith('**'))
        return <strong key={j} className="text-slate-100">{p.slice(2, -2)}</strong>
      return p
    })

    if (/^#{1,4} /.test(line)) out.push(<h3 className="font-semibold mt-3 text-white" key={i}>{line.replace(/^#+ /,'')}</h3>)
    else if (/^[-*] /.test(line)) out.push(<div key={i} className="pl-3 leading-6">{spans}</div>)
    else out.push(<p key={i} className="leading-relaxed">{spans}</p>)
  }

  if (inCode) out.push(<pre key="tail" className="overflow-auto p-2 bg-navy-950"><code>{codeBuf.join("\n")}</code></pre>)
  return out
}

// ── Citation card ─────────────────────────────────────────────────────────────

function CitationCard({ citation, onJump }) {
  const filename = citation.filePath.split('/').pop()
  return (
    <button
      onClick={() => onJump(citation)}
      className="flex items-center gap-2 px-3 py-2 rounded-lg bg-navy-700/60 border border-navy-600 hover:border-accent-cyan/50 hover:bg-navy-700 transition-colors text-left group"
    >
      <FileCode2 className="w-3.5 h-3.5 text-accent-cyan shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-mono text-slate-200 truncate group-hover:text-accent-cyan transition-colors">
          {filename}
        </p>
        <p className="text-xs text-slate-400">
          lines {citation.startLine}–{citation.endLine}
        </p>
      </div>
      <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-accent-cyan ml-auto shrink-0 transition-colors" />
    </button>
  )
}

// ── Single message bubble ─────────────────────────────────────────────────────

function Retrieval({details:d,onJump}) {
  if(d.mode==='conversation') return null
  return <details className="w-full text-xs text-slate-300 leading-6">
    <summary className="cursor-pointer text-cyan-300">Retrieval details ? {d.mode}</summary>
    <p>{d.keyword} keyword ? {d.semantic} semantic ? {d.fused} fused ? {d.context.length} selected</p>
    <p>Retrieval {d.retrievalMs} ms (embedding {d.embeddingMs ?? '-'} ms) ? LLM {d.llmMs ?? '-'} ms ? Total {d.totalMs} ms</p>
    <p>Estimated source tokens: {d.contextTokensEstimate} / {d.indexTokensEstimate} {d.limitReached?'(scan limit reached)':'indexed'}</p>
    {d.indexTokensEstimate>0 && <p>{(100*(1-d.contextTokensEstimate/d.indexTokensEstimate)).toFixed(1)}% less source context. Billing depends on the full prompt and reply.</p>}
    {d.usage && <p>Provider tokens: {d.usage.prompt_tokens} input, {d.usage.completion_tokens} output</p>}
    {d.context.map(c=><button className="block break-all text-left my-2 text-cyan-200" key={c.chunkId} onClick={()=>onJump(c)}>
      {c.filePath}:{c.startLine}-{c.endLine}<br/>BM25 {c.sourceScores.keyword?.toFixed(3)??'-'} ? cosine {c.sourceScores.vector?.toFixed(3)??'-'} ? RRF {c.fusedScore.toFixed(4)}</button>)}
  </details>
}

function MessageBubble({ message, onJump }) {
  const isUser = message.role === 'user'
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
        isUser ? 'bg-accent-blue/20 text-accent-blue' : 'bg-accent-cyan/10 text-accent-cyan'
      }`}>
        {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
      </div>

      <div className={`flex flex-col gap-2 max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className={`max-w-full break-words px-4 py-3 rounded-2xl text-sm text-slate-200 ${
          isUser
            ? 'bg-accent-blue/20 border border-accent-blue/30 rounded-tr-sm'
            : 'bg-navy-700/60 border border-navy-600 rounded-tl-sm'
        }`}>
          {isUser
            ? <p className="leading-relaxed">{message.content}</p>
            : renderContent(message.content)
          }
        </div>

        {message.degraded && (
          <p className="text-xs text-amber-300 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> {message.retrieval?.reason || 'Semantic search unavailable.'} Try an exact filename or function name.
          </p>
        )}

        {message.retrieval && <Retrieval details={message.retrieval} onJump={onJump}/>}
        {!isUser && message.citations?.length > 0 && (
          <div className="w-full">
            <p className="text-xs text-slate-400 mb-1.5">Sources</p>
            <div className="flex flex-col gap-1.5">
              {message.citations.map((c, i) => (
                <CitationCard key={i} citation={c} onJump={onJump} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Session list item ─────────────────────────────────────────────────────────

function SessionItem({ session, active, onSelect, onDelete }) {
  return (
    <div
      className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
        active
          ? 'bg-accent-blue/15 border border-accent-blue/30 text-slate-100'
          : 'hover:bg-navy-700/50 text-slate-400 hover:text-slate-200'
      }`}

    >
      <MessageSquare className="w-3.5 h-3.5 shrink-0" />
      <button className="text-sm text-left truncate flex-1" onClick={() => onSelect(session._id)}>{session.title}</button>
      <button
        aria-label={'Delete chat ' + session.title} onClick={(e) => { e.stopPropagation(); onDelete(session._id) }}
        className="shrink-0 opacity-70 group-hover:opacity-100 text-slate-400 hover:text-red-400 transition-all"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  )
}

// ── Main ChatPanel ────────────────────────────────────────────────────────────

export default function ChatPanel({ repositoryId, onCitationJump, initialQuestion }) {
  const {
    sessions, activeSessionId, messages,
    sessionsLoading, sending, error,
    newSession, selectSession, removeSession, ask,
  } = useChat(repositoryId)

  const [input,    setInput]    = useState(initialQuestion || '')
  const [showList, setShowList] = useState(true)
  useEffect(()=>{if(initialQuestion)setInput(initialQuestion)},[initialQuestion])
  const inputRef = useRef(null)
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const handleSend = async () => {
    const q = input.trim()
    if (!q || sending) return
    setInput('')

    await ask(q)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
  }

  const handleNewSession = async () => {
    await newSession()
    setShowList(false)
  }

  return (
    <div className="flex flex-col h-full bg-navy-900">
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-navy-700">
        <button
          onClick={() => setShowList((v) => !v)}
          className="flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition-colors"
        >
          <MessageSquare className="w-4 h-4 text-accent-cyan" />
          {activeSessionId
            ? sessions.find((s) => s._id === activeSessionId)?.title || 'Chat'
            : 'AI Assistant'}
        </button>
        <button
          disabled={sending} onClick={handleNewSession}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-accent-cyan transition-colors px-2 py-1 rounded-lg hover:bg-navy-700"
        >
          <Plus className="w-3.5 h-3.5" /> New
        </button>
      </div>

      {/* Session list drawer */}
      {showList && sessions.length > 0 && (
        <div className="shrink-0 border-b border-navy-700 p-2 max-h-40 overflow-y-auto">
          {sessionsLoading
            ? <p className="text-xs text-slate-400 px-2 py-1">Loading…</p>
            : sessions.map((s) => (
                <SessionItem
                  key={s._id}
                  session={s}
                  active={s._id === activeSessionId}
                  onSelect={(id) => { if(sending)return; selectSession(id); setShowList(false) }}
                  onDelete={id=>{if(!sending)removeSession(id)}}
                />
              ))
          }
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-5">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <Bot className="w-10 h-10 text-slate-400 mb-3" />
            <p className="text-slate-400 text-sm font-medium">Ask anything about this codebase</p>
            <p className="text-slate-400 text-xs mt-1">
              Answers are grounded in the indexed source files
            </p>
            {['What does this project do?', 'Where does the application start?'].map(q =>
              <button key={q} className="mt-2 px-3 py-2 border border-navy-600 rounded-lg text-sm text-cyan-200" onClick={() => {setInput(q); inputRef.current?.focus()}}>{q}</button>)}
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={msg._id || i} className="animate-fade-in">
            <MessageBubble
              message={msg.role === 'assistant' && /^(hi|hello|hey|good (morning|afternoon|evening))( there)?[!.? ]*$/i.test(messages[i-1]?.content?.trim()) ? {...msg, citations: []} : msg}
              onJump={(citation) => onCitationJump?.(citation.filePath, citation.startLine, citation.endLine)}
            />
          </div>
        ))}

        {sending && (
          <div className="flex gap-3">
            <div className="shrink-0 w-7 h-7 rounded-full bg-accent-cyan/10 flex items-center justify-center">
              <Bot className="w-3.5 h-3.5 text-accent-cyan" />
            </div>
            <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-navy-700/60 border border-navy-600">
              <Loader2 className="w-4 h-4 text-accent-cyan animate-spin" />
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 p-3 border-t border-navy-700">
        <div className="flex items-end gap-2 bg-navy-800 border border-navy-600 rounded-xl px-3 py-2 focus-within:border-accent-blue/50 transition-colors">
          <textarea ref={inputRef} aria-label="Question about this repository"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about this codebase…"
            rows={1}
            className="flex-1 bg-transparent text-sm text-slate-200 placeholder-slate-500 resize-none focus:outline-none max-h-32 leading-relaxed"
            style={{ fieldSizing: 'content' }}
          />
          <button
            aria-label="Send question" onClick={handleSend}
            disabled={!input.trim() || sending}
            className="shrink-0 w-7 h-7 rounded-lg bg-accent-blue hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
          >
            <Send className="w-3.5 h-3.5 text-white" />
          </button>
        </div>
        <p className="text-xs text-slate-400 mt-1.5 text-center">
          Enter to send · Shift+Enter for new line
        </p>
      </div>
    </div>
  )
}

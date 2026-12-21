import { useState, useCallback, useEffect } from 'react'
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import {
  ArrowLeft, Search, X, Loader2, AlertCircle,
  FileCode2, Github, Archive, ChevronRight, MessageSquare, GitFork,
} from 'lucide-react'
import useRepository from '../hooks/useRepository'
import FileTree from '../components/FileTree'
import StatusBadge from '../components/StatusBadge'
import ChatPanel from '../components/chat/ChatPanel'

const MONACO_LANG = {
  javascript: 'javascript',
  python:     'python',
  unknown:    'plaintext',
}

function Sidebar({ tree, activeFile, fileLoading, onSelect, repoId }) {
  const [query,    setQuery]    = useState('')
  const [results,  setResults]  = useState(null)
  const [searching, setSearching] = useState(false)

  const { search, clearSearch } = useRepository(repoId)

  const handleSearch = useCallback(async (q) => {
    setQuery(q)
    if (!q.trim()) { setResults(null); clearSearch(); return }
    setSearching(true)
    try {
      const { searchRepoFiles } = await import('../services/repositoryService')
      const data = await searchRepoFiles(repoId, q)
      setResults(data)
    } catch {
      setResults([])
    } finally {
      setSearching(false)
    }
  }, [repoId, clearSearch])

  return (
    <aside className="w-64 shrink-0 flex flex-col border-r border-navy-700 overflow-hidden">
      {/* Search */}
      <div className="p-3 border-b border-navy-700">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search files…"
            className="w-full bg-navy-900 border border-navy-600 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-accent-blue transition-colors"
          />
          {query && (
            <button
              onClick={() => handleSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Tree or search results */}
      <div className="flex-1 overflow-y-auto py-2">
        {searching && (
          <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-500">
            <Loader2 className="w-3 h-3 animate-spin" /> Searching…
          </div>
        )}

        {!searching && results !== null && (
          results.length === 0
            ? <p className="text-xs text-slate-500 px-3 py-4 text-center">No files match &ldquo;{query}&rdquo;</p>
            : <div className="animate-fade-in">
                {results.map((f) => (
                  <button
                    key={f._id}
                    onClick={() => onSelect(f.filePath)}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors ${
                      activeFile?.filePath === f.filePath
                        ? 'bg-accent-blue/20 text-accent-cyan'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-navy-700/50'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{f.filePath}</span>
                  </button>
                ))}
              </div>
        )}

        {!searching && results === null && (
          <FileTree
            tree={tree}
            onSelect={onSelect}
            activePath={activeFile?.filePath}
          />
        )}
      </div>
    </aside>
  )
}

function EditorPanel({ activeFile, fileLoading }) {
  if (fileLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-accent-cyan animate-spin" />
      </div>
    )
  }

  if (!activeFile) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
        <FileCode2 className="w-10 h-10 text-slate-600 mb-3" />
        <p className="text-slate-400 text-sm font-medium">Select a file to view</p>
        <p className="text-slate-600 text-xs mt-1">Use the file tree or search to navigate</p>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* File tab */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-navy-700 bg-navy-900/50">
        <FileCode2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span className="text-xs text-slate-300 font-mono truncate">{activeFile.filePath}</span>
        <span className="ml-auto text-xs text-slate-600 shrink-0">
          {(activeFile.size / 1024).toFixed(1)} KB
        </span>
      </div>
      <div className="flex-1">
        <Editor
          height="100%"
          language={MONACO_LANG[activeFile.language] || 'plaintext'}
          value={activeFile.content}
          theme="vs-dark"
          onMount={(editor) => {
            window.__repopilot_revealLine = (line) => {
              editor.revealLineInCenter(line)
              editor.setPosition({ lineNumber: line, column: 1 })
            }
          }}
          options={{
            readOnly:        true,
            minimap:         { enabled: false },
            fontSize:        13,
            lineNumbers:     'on',
            scrollBeyondLastLine: false,
            wordWrap:        'off',
            renderLineHighlight: 'line',
            fontFamily:      '"JetBrains Mono", "Fira Code", monospace',
          }}
        />
      </div>
    </div>
  )
}

export default function RepoPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const { repo, tree, activeFile, loading, fileLoading, error, openFile } = useRepository(id)
  const [chatOpen, setChatOpen] = useState(false)

  // Open file specified in ?file= query param (e.g. from dependency graph node click)
  useEffect(() => {
    const filePath = searchParams.get('file')
    if (filePath && !loading) {
      openFile(filePath)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams])

  const handleCitationJump = useCallback(async (filePath, startLine) => {
    await openFile(filePath)
    // After Monaco mounts the file, reveal the target line
    setTimeout(() => {
      window.__repopilot_revealLine?.(startLine)
    }, 300)
  }, [openFile])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-accent-cyan animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className="card p-8 max-w-md text-center">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <p className="text-slate-300 font-medium mb-1">Failed to load repository</p>
          <p className="text-slate-500 text-sm mb-4">{error}</p>
          <Link to="/dashboard" className="text-accent-cyan hover:underline text-sm">
            ← Back to dashboard
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen flex flex-col">
      {/* Top bar */}
      <header className="shrink-0 h-14 flex items-center gap-3 px-4 border-b border-navy-700 bg-navy-900/80 backdrop-blur-sm">
        <Link
          to="/dashboard"
          className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Dashboard</span>
        </Link>

        <ChevronRight className="w-3.5 h-3.5 text-slate-600" />

        <div className="flex items-center gap-2 min-w-0">
          {repo?.source === 'github'
            ? <Github className="w-4 h-4 text-slate-400 shrink-0" />
            : <Archive className="w-4 h-4 text-slate-400 shrink-0" />}
          <span className="font-semibold text-slate-100 truncate">{repo?.name}</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {repo && <StatusBadge status={repo.indexStatus} />}
          <span className="text-xs text-slate-500 hidden sm:inline">
            {repo?.fileCount} files
          </span>
          {repo?.languages?.map((lang) => (
            <span key={lang} className="text-xs text-slate-500 hidden md:inline">{lang}</span>
          ))}
          {repo?.indexStatus === 'completed' && (
            <Link
              to={`/repositories/${id}/dependencies`}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border bg-navy-800 border-navy-600 text-slate-400 hover:text-slate-200 hover:border-navy-500 transition-colors"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Dependencies</span>
            </Link>
          )}
          {repo?.indexStatus === 'completed' && (
            <button
              onClick={() => setChatOpen((v) => !v)}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                chatOpen
                  ? 'bg-accent-blue/20 border-accent-blue/40 text-accent-cyan'
                  : 'bg-navy-800 border-navy-600 text-slate-400 hover:text-slate-200 hover:border-navy-500'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI Chat</span>
            </button>
          )}
        </div>
      </header>

      {/* Body: sidebar + editor + chat */}
      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          tree={tree}
          activeFile={activeFile}
          fileLoading={fileLoading}
          onSelect={openFile}
          repoId={id}
        />
        <EditorPanel activeFile={activeFile} fileLoading={fileLoading} />
        {chatOpen && (
          <div className="w-96 shrink-0 border-l border-navy-700 flex flex-col overflow-hidden">
            <ChatPanel
              repositoryId={id}
              onCitationJump={handleCitationJump}
            />
          </div>
        )}
      </div>
    </div>
  )
}

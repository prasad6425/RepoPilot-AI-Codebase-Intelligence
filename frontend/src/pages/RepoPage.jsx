import { useState, useCallback, useEffect, useRef } from 'react'
import { useParams, Link, useSearchParams } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import {
  ArrowLeft, Search, X, Loader2, AlertCircle,
  FileCode2, Github, Archive, ChevronRight, MessageSquare, GitFork,
} from 'lucide-react'
import {searchRepoFiles} from '../services/repositoryService'
import useRepository from '../hooks/useRepository'
import FileTree from '../components/FileTree'
import StatusBadge from '../components/StatusBadge'
import {IndexHealth, Summary} from '../components/Intelligence'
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



  const handleSearch = useCallback(async (q) => {
    setQuery(q)
    if (!q.trim()) { setResults(null); return }
    setSearching(true)
    try {
      const data = await searchRepoFiles(repoId, q)
      setResults(data)
    } catch {
      setResults([])
    } finally {
      setSearching(false)
    }
  }, [repoId])

  return (
    <aside className="w-full h-full shrink-0 flex flex-col border-r border-navy-700 overflow-hidden">
      {/* Search */}
      <div className="p-3 border-b border-navy-700">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            aria-label="Search repository files"
            placeholder="Search files…"
            className="w-full bg-navy-900 border border-navy-600 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-accent-blue transition-colors"
          />
          {query && (
            <button
              aria-label="Clear search"
              onClick={() => handleSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Tree or search results */}
      <div className="flex-1 overflow-y-auto py-2">
        {searching && (
          <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-400">
            <Loader2 className="w-3 h-3 animate-spin" /> Searching…
          </div>
        )}

        {!searching && results !== null && (
          results.length === 0
            ? <p className="text-xs text-slate-400 px-3 py-4 text-center">No files match &ldquo;{query}&rdquo;</p>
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

function EditorPanel({ activeFile, fileLoading, recent, select, line, end, editorRef, repo, ask, tree }) {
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
        <FileCode2 className="w-10 h-10 text-slate-400 mb-3" />
        <h1 className="text-2xl font-semibold">{repo.name}</h1>
        <p className="text-sm text-slate-300 mt-2">{repo.description || repo.fileCount+' indexed files'}</p>
        <div className="flex flex-wrap justify-center gap-4 text-cyan-300 my-4 text-sm">
          <Link to={'/repositories/'+repo._id+'/dependencies?mode=Architecture'}>Explore architecture</Link>
          {repo.indexStatus==='completed' && <button onClick={ask}>Ask about the project</button>}
        </div>
        <p className="text-slate-400 text-xs mt-1">Use the file tree or search to navigate</p>
        {Object.entries(tree || {}).filter(([name,f])=>f.__type==='file' && /^(readme|main|app|index|package|requirements)\./i.test(name)).slice(0,4).map(([name,f])=>
          <button key={name} className="text-sm text-cyan-200 mt-2" onClick={()=>select(f.filePath)}>{name}</button>)}
        {recent.length > 0 && <section className="mt-6 max-w-full"><h2 className="text-sm mb-2">Recent files</h2>{recent.map(path => <button key={path} className="block truncate max-w-full text-sm text-cyan-300 py-1" onClick={() => select(path)}>{path}</button>)}</section>}
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* File tab */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-navy-700 bg-navy-900/50">
        <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span className="text-xs text-slate-300 font-mono truncate">{activeFile.filePath}</span>
        <button onClick={ask} className="text-xs text-cyan-300 shrink-0 ml-auto">Ask AI</button>
        <span className="text-xs text-slate-400 shrink-0">
          {(activeFile.size / 1024).toFixed(1)} KB
        </span>
      </div>
      <div className="flex-1">
        <Editor
          height="100%"
          language={MONACO_LANG[activeFile.language] || 'plaintext'}
          value={activeFile.content}
          theme="repo-dark"
          beforeMount={monaco => monaco.editor.defineTheme('repo-dark', {base: 'vs-dark', inherit: true, rules: [], colors: {'editor.background': '#101827', 'editorLineNumber.foreground': '#94a3b8', 'editor.lineHighlightBackground': '#192639'}})}
          onMount={(editor) => {
            editorRef.current = editor
            if (Number.isInteger(line) && line > 0) {
              editor.revealLineInCenter(line)
              const last=Math.min(editor.getModel().getLineCount(),Math.max(line,end || line))
              editor.setSelection({startLineNumber:line,startColumn:1,endLineNumber:last,endColumn:editor.getModel().getLineMaxColumn(last)},'citation')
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

function Divider({ label, width, setWidth, reverse = false }) {
  const adjust = delta => setWidth(Math.max(190, Math.min(480, width + delta)))
  return <div role="separator" aria-label={label} aria-orientation="vertical" aria-valuemin={190} aria-valuemax={480} aria-valuenow={width} tabIndex={0}
    className="pane-divider"
    onKeyDown={e => {
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return
      e.preventDefault()
      adjust((e.key === 'ArrowRight' ? 16 : -16) * (reverse ? -1 : 1))
    }}
    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId) }}
    onPointerMove={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      const rect = e.currentTarget.parentElement.getBoundingClientRect()
      setWidth(Math.max(190, Math.min(480, reverse ? rect.right - e.clientX : e.clientX - rect.left)))
    }} />
}

export default function RepoPage() {
  const { id } = useParams()
  const editorRef = useRef(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const { repo, tree, activeFile, loading, fileLoading, error, openFile } = useRepository(id)
  const [draft,setDraft]=useState(searchParams.get('ask') || '')
  const [chatOpen, setChatOpen] = useState(searchParams.has('ask'))
  const [tab, setTab] = useState('Explorer')

  const [filesOpen, setFilesOpen] = useState(false)
  const [fileWidth, setFileWidth] = useState(248)
  const [chatWidth, setChatWidth] = useState(352)
  const recentKey = 'repopilot:recent:' + id
  const readRecent = () => {
    try { return JSON.parse(sessionStorage.getItem(recentKey) || '[]').filter(p => typeof p === 'string').slice(0,5) } catch { return [] }
  }
  useEffect(() => {
    if (!activeFile) return
    try { sessionStorage.setItem(recentKey, JSON.stringify([activeFile.filePath, ...readRecent().filter(p => p !== activeFile.filePath)].slice(0,5))) } catch {}
  }, [activeFile, recentKey])
  const select = path => { setTab("Explorer"); setFilesOpen(false); setSearchParams({ file: path }, { replace: true }) }
  // Open file specified in ?file= query param (e.g. from dependency graph node click)
  useEffect(() => {
    const filePath = searchParams.get('file')
    if (filePath && !loading) {
      openFile(filePath)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams])

  const handleCitationJump = (file, line, end=line) => {
    setTab('Explorer')
    if (window.innerWidth < 1024) setChatOpen(false)
    if (tab==='Explorer' && activeFile?.filePath === file && searchParams.get('line') === String(line) && !fileLoading && editorRef.current) {
      const model=editorRef.current.getModel()
      if(!model)return
      const last=Math.min(model.getLineCount(),Math.max(line,end))
      editorRef.current.setSelection({startLineNumber:line,startColumn:1,endLineNumber:last,endColumn:model.getLineMaxColumn(last)})
      editorRef.current.revealLineInCenter(line)
      return
    }
    setSearchParams({ file, line: String(line), end:String(end) }, { replace: true })
  }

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
          <p className="text-slate-400 text-sm mb-4">{error}</p>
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
          to="/dashboard" aria-label="Dashboard"
          className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Dashboard</span>
        </Link>

        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />

        <div className="flex items-center gap-2 min-w-0">
          {repo?.source === 'github'
            ? <Github className="w-4 h-4 text-slate-400 shrink-0" />
            : <Archive className="w-4 h-4 text-slate-400 shrink-0" />}
          <span className="font-semibold text-slate-100 truncate">{repo?.name}</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button className="lg:hidden text-sm" aria-expanded={filesOpen} onClick={() => {setTab("Explorer");setFilesOpen(!filesOpen); setChatOpen(false)}}>Files</button>
          {repo && <StatusBadge status={repo.indexStatus} />}
          <span className="text-xs text-slate-400 hidden sm:inline">
            {repo?.fileCount} files
          </span>
          {repo?.languages?.map((lang) => (
            <span key={lang} className="text-xs text-slate-400 hidden md:inline">{lang}</span>
          ))}
          {repo?.indexStatus === 'completed' && (
            <Link
              aria-label="Dependency graph"
              to={`/repositories/${id}/dependencies${activeFile ? '?file=' + encodeURIComponent(activeFile.filePath) : ''}`}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border bg-navy-800 border-navy-600 text-slate-400 hover:text-slate-200 hover:border-navy-500 transition-colors"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Dependencies</span>
            </Link>
          )}
          {repo?.indexStatus === 'completed' && (
            <button
              aria-label="AI chat" aria-expanded={chatOpen} onClick={() => {setTab("Explorer"); setChatOpen(v => !v); setFilesOpen(false)}}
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

      <nav aria-label="Repository tools" className="repo-nav flex overflow-x-auto shrink-0 bg-navy-900 border-b border-navy-700">
        {['Overview','Explorer','Visualization','AI Assistant','Impact Analysis','Documentation','Indexing Health'].map(name=>{
          if(name==='Visualization'||name==='Impact Analysis'){
            const params=new URLSearchParams({mode:name==='Visualization'?'Files':'Impact'})
            if(activeFile)params.set('file',activeFile.filePath)
            return <Link key={name} to={'/repositories/'+id+'/dependencies?'+params}>{name}</Link>
          }
          return <button key={name} aria-current={tab===name?'page':undefined}
            disabled={name==='AI Assistant'&&repo.indexStatus!=='completed'}
            onClick={()=>{setTab(name==='AI Assistant'?'Explorer':name);setChatOpen(name==='AI Assistant');setFilesOpen(false)}}>{name}</button>
        })}
      </nav>
      {tab!=='Explorer'?<div className="rp-panel flex-1 overflow-auto p-6"><div className="mx-auto max-w-4xl">
        {tab==='Indexing Health'?<IndexHealth repo={repo}/>:<Summary key={tab} repo={repo} overview={tab==='Overview'}/>}
      </div></div>:

      <div className="workspace-body relative flex-1 flex overflow-hidden" style={{'--file-width': fileWidth + 'px', '--chat-width': chatWidth + 'px'}}>
        <div className={'file-pane ' + (filesOpen ? 'pane-open' : '')}>
        <Sidebar
          tree={tree}
          activeFile={activeFile}
          fileLoading={fileLoading}
          onSelect={select}
          repoId={id}
        />
        </div>
        <Divider label="File pane width" width={fileWidth} setWidth={setFileWidth} />
        <EditorPanel tree={tree} repo={repo} ask={()=>{setDraft(activeFile?'Explain '+activeFile.filePath+' using source citations.':'What does this project do?');setChatOpen(true)}} end={Number(searchParams.get('end'))} editorRef={editorRef} line={Number(searchParams.get('line'))} recent={readRecent()} select={select} activeFile={activeFile} fileLoading={fileLoading} />
        {chatOpen && (
          <>
          <Divider label="Chat pane width" width={chatWidth} setWidth={setChatWidth} reverse />
          <div className="chat-pane shrink-0 border-l border-navy-700 flex flex-col overflow-hidden">
            <ChatPanel
              repositoryId={id} initialQuestion={draft}
              onCitationJump={handleCitationJump}
            />
          </div></>
        )}
      </div>}
    </div>
  )
}

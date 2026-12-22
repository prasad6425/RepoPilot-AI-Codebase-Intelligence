import {useState,useEffect} from 'react'
import {Link} from 'react-router-dom'
import api from '../services/api'

export function useData(url) {
  const [state,set]=useState({})
  useEffect(()=>{
    let active=true
    set({})
    if(url) api.get(url).then(r=>{if(active)set({data:r.data})})
      .catch(err=>{if(active)set({error:err.message})})
    return ()=>{active=false}
  },[url])
  return state
}

export function IndexHealth({repo}) {
  const url='/repositories/'+repo._id+'/intelligence/'
  const [tick,refresh]=useState(0)
  const [issue,fail]=useState('')
  const [pending,setPending]=useState(false)
  const {data:h,error}=useData(url+'health?v='+tick)
  const busy=!h?.interrupted && ['queued','processing'].includes(h?.status)
  useEffect(()=>{
    if(!busy)return
    const timer=setTimeout(()=>refresh(v=>v+1),2500)
    return ()=>clearTimeout(timer)
  },[busy,tick])
  async function start(action) {
    fail('')
    setPending(true)
    try {
      await api.post(url+'index',{action})
      refresh(v=>v+1)
    } catch(e){fail(e.message)} finally {setPending(false)}
  }
  if(!h)return <p>{error || 'Checking embeddings...'}</p>
  const job=h.last
  return <section className="space-y-5">
    <h1>Indexing health</h1>
    {h.interrupted && <p role="alert">Indexing was interrupted. Repeat sync or re-index stored files.</p>}
    <p>{h.status} · {h.model} · {h.dimensions} dimensions</p>
    <div className="stat-grid">{['total','embedded','missing','invalid','excluded'].map(key=><div key={key}><strong>{h[key]}</strong>{key} chunks</div>)}</div>
    <p className={h.ready?'text-teal-300':'text-amber-200'}>{h.reason || 'Compatible vectors found. Provider access is checked during retrieval.'}</p>
    {job && <div className="space-y-2 text-slate-300">
      <p>Last job · {job.action || 'Import'} · {job.status} · {new Date(job.completedAt || job.startedAt || job.createdAt).toLocaleString()}</p>
      <p>{job.filesProcessed} / {job.filesTotal} files · {job.chunksEmbedded} embedded · {job.filesFailed} failures</p>
      <p>{['added','modified','deleted','reused','durationMs'].filter(k=>job[k]!=null).map(k=>k+' '+job[k]).join(' · ')}</p>
      {job.issue && <p role="alert">{job.issue}</p>}
    </div>}
    <div className="flex flex-wrap gap-3">
      <button disabled={busy||pending||!h.configured} onClick={()=>start('repair')}>Repair embeddings</button>
      <button disabled={busy||pending} onClick={()=>start('reindex')}>Re-index stored files</button>
      {repo.source==='github' && <button disabled={busy||pending} onClick={()=>start('sync')}>Sync repository</button>}
      <button onClick={()=>refresh(v=>v+1)}>Refresh</button>
    </div>
    {issue && <p role="alert">{issue}</p>}
  </section>
}

export function Summary({repo,overview}) {
  const base='/repositories/'+repo._id
  const url=base+'/intelligence/'
  const {data:g,error}=useData(url+'graph')
  const {data:h}=useData(url+'health')
  const [kind,choose]=useState('architecture')
  const [target,select]=useState('')
  const [result,show]=useState(null)
  const [loading,setLoading]=useState(false)
  const [issue,fail]=useState('')
  async function generate(type) {
    setLoading(true)
    fail('')
    show(null)
    try { show((await api.post(url+'documentation',{kind:type,target})).data) }
    catch(e){fail(e.message)} finally {setLoading(false)}
  }
  if(!g)return <p>{error || 'Reading source metadata...'}</p>
  const files=g.nodes.filter(n=>n.type==='file')
  const symbols=g.nodes.filter(n=>n.startLine)
  const stats={
    files:files.length,lines:files.reduce((s,n)=>s+n.lines,0),functions:symbols.filter(n=>n.type!=='class').length,
    classes:symbols.filter(n=>n.type==='class').length,imports:g.edges.filter(e=>e.type==='imports').length,
    external:g.nodes.filter(n=>n.type==='external').length,cycles:g.cycles.length,embedded:h?.embedded ?? '...'
  }
  const ref=(path,line=1)=>base+'?'+new URLSearchParams({file:path,line})
  const scoped=['module','symbol'].includes(kind)
  return <section className="space-y-5">
    <h1>{overview?repo.name:'Documentation'}</h1>
    {overview?<><div className="stat-grid">{Object.entries(stats).map(([k,v])=><div key={k}><strong>{v}</strong>{k}</div>)}</div>
      <p>{[...new Set(files.map(n=>n.language))].join(' · ')} · {repo.description}</p>
      <div className="flex gap-4 flex-wrap"><Link to={base+'/dependencies?mode=Structure'}>Directory structure</Link>
        <Link to={base+'/dependencies?mode=Architecture'}>Architecture</Link></div>
      {files.filter(n=>n.summary||n.setup).slice(0,3).map(n=><section key={n.id}>
        {n.summary&&<p>{n.summary.text} <Link to={ref(n.id,n.summary.line)}>{n.id}:{n.summary.line}</Link></p>}
        {n.setup&&<Link to={ref(n.id,n.setup)}>Installation notes in {n.id}</Link>}
      </section>)}
      <h2>Entry points and manifests</h2>
      {files.filter(n=>/^(main|app|server|index|package|requirements|readme|dockerfile)\b/i.test(n.label)).map(n=><Link className="block" key={n.id} to={ref(n.id)}>{n.id}</Link>)}
      <h2>Modules by definition count</h2>
      {files.filter(n=>n.functions+n.classes).sort((a,b)=>b.functions+b.classes-a.functions-a.classes).slice(0,6).map(n=>
        <Link key={n.id} className="block" to={ref(n.id)}>{n.id} - {n.functions} functions, {n.classes} classes</Link>)}
      <h2>Declared dependencies</h2>
      {files.filter(n=>n.dependencies?.length).map(n=><p key={n.id}><Link to={ref(n.id)}>{n.id}</Link> {n.dependencies.join(', ')}</p>)}
      <h2>Detected endpoints</h2>
      {g.routes.length?g.routes.map((r,i)=><Link className="block" key={i} to={ref(r.filePath,r.line)}>{r.method} {r.path} · {r.filePath}:{r.line}</Link>):'No supported route declarations found.'}
      <p>Static analysis can miss dynamic calls and runtime routes. {g.warnings.length} files had parser errors.</p>
      <h2>Connections</h2>
      {g.edges.filter(e=>['database_access','http_request','websocket','service_dependency'].includes(e.type)&&!e.target.startsWith('symbol:')).slice(0,20).map(e=>
        <Link key={e.id} className="block" to={ref(e.filePath,e.startLine)}>{e.filePath}:{e.startLine} - {e.type} - {e.target} ({e.status})</Link>)}
      <h2>Source summary</h2>
      <button disabled={loading} onClick={()=>generate('overview')}>Generate with configured LLM</button>
    </>:<div className="flex flex-wrap gap-3">
      <select aria-label="Document type" value={kind} onChange={e=>{choose(e.target.value);select('');show(null)}} disabled={loading}>
        {['overview','architecture','module','api','onboarding','symbol','readme'].map(t=><option key={t}>{t}</option>)}
      </select>
      {scoped && <select aria-label="Source" value={target} onChange={e=>{select(e.target.value);show(null)}} disabled={loading}>
        <option value="">Select source</option>
        {(kind==='symbol'?symbols:files).map(n=><option key={n.id} value={n.id}>{n.filePath} {n.name}</option>)}</select>}
      <button disabled={loading || (scoped&&!target)} onClick={()=>generate(kind)}>Generate draft</button>
    </div>}
    <p className="text-xs text-slate-400">Generation sends selected source excerpts to the configured AI provider.</p>
    {loading && <p role="status">Generating from indexed evidence...</p>}
    {issue && <p role="alert">{issue}</p>}
    {result && <>
      <div className="whitespace-pre-wrap leading-7 break-words">{result.answer}</div>
      {result.citations.map((c,i)=><Link className="block" key={i} to={ref(c.filePath,c.startLine)}>{c.filePath}:{c.startLine}-{c.endLine}</Link>)}
      <div className="flex gap-4"><button onClick={()=>navigator.clipboard.writeText(result.answer).catch(()=>fail('Clipboard unavailable. Select and copy the text.'))}>Copy Markdown</button>
      <a download={overview?'overview.md':kind+'.md'} href={'data:text/markdown;charset=utf-8,'+encodeURIComponent(result.answer)}>Export Markdown</a></div>
    </>}
  </section>
}

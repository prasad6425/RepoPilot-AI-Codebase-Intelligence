import {useState,useMemo,useEffect} from 'react'
import {Link,useParams,useSearchParams} from 'react-router-dom'
import ReactFlow,{Controls,MiniMap,Background,MarkerType,useNodesState} from 'reactflow'
import dagre from '@dagrejs/dagre'
import {Folder,FileCode2,Braces,Box} from 'lucide-react'
import 'reactflow/dist/style.css'
import {useData} from '../components/Intelligence'

const modes={Structure:'Repository structure',Files:'File dependencies',Architecture:'System architecture',Symbols:'Symbols and functions',Impact:'Change impact'}
const colors={python:'#22d3ee',javascript:'#60a5fa',unknown:'#94a3b8',folder:'#c4b5fd'}
const severity=['#f87171','#fb923c','#facc15']
const definitions=['function','method','class']
const isFile=n=>n.type==='file'

function groups(g,mode,repo,external) {
  const nodes=[],edges=[],folders=new Map()
  function group(name,parent,label) {
    if(!folders.has(name)){
      const entry={id:'group:'+name,label,type:'folder',count:0}
      nodes.push(entry)
      folders.set(name,entry)
      if(parent) edges.push({source:parent.id,target:entry.id,type:'contains'})
    }
    return folders.get(name)
  }
  const root=group('',null,repo)
  for(const n of g.nodes) {
    if(isFile(n)){
      let parent=root
      root.count++
      if(mode==='Structure'){
        let path=''
        for(const dir of n.id.split('/').slice(0,-1)){
          path+='/'+dir
          parent=group(path,parent,dir)
          parent.count++
        }
      }else if(mode==='Architecture'||(mode==='Files'&&n.isolated)){
        const name=mode==='Files'?'Isolated · '+(n.id.split('/').slice(0,-1).join('/') || 'root'):n.group
        parent=group(name,mode==='Architecture'?root:null,name)
        parent.count++
      }
      if(parent!==root || mode==='Structure') edges.push({source:parent.id,target:n.id,type:'contains'})
      nodes.push(n)
    }else if((mode==='Architecture' && !n.filePath && n.type!=='external') || (external&&n.type==='external') ||
      (['Structure','Symbols'].includes(mode)&&n.startLine)) nodes.push(n)
  }
  const keep={
    Files:['imports'],Architecture:['imports','http_request','websocket','database_access','service_dependency','configuration_reference','contains'],
    Symbols:['contains','calls','inherits'],Structure:['contains']
  }[mode]
  for(const e of g.edges) if(keep.includes(e.type)||(external&&e.type==='package'))edges.push(e)
  return {nodes:nodes.filter(n=>n!==root||mode==='Structure'||mode==='Architecture'),edges}
}

function Canvas({items,edges,horizontal,selected,onPick,distances,connected}) {
  const [nodes,setNodes,onNodesChange]=useNodesState([])
  const [instance,setInstance]=useState(null)
  const graph=useMemo(()=>{
    const layout=new dagre.graphlib.Graph()
    layout.setGraph({rankdir:horizontal?'LR':'TB',nodesep:34,ranksep:68})
    layout.setDefaultEdgeLabel(()=>({}))
    items.forEach(n=>layout.setNode(n.id,{width:216,height:82}))
    edges.forEach(e=>layout.setEdge(e.source,e.target))
    dagre.layout(layout)
    return items.map(n=>{
      const pos=layout.node(n.id)
      return {id:n.id,position:{x:pos.x-108,y:pos.y-41},data:{item:n},sourcePosition:horizontal?'right':'bottom',targetPosition:horizontal?'left':'top'}
    })
  },[items,edges,horizontal])
  useEffect(()=>{
    setNodes(graph)
    const frame=requestAnimationFrame(()=>instance?.fitView({padding:.18,maxZoom:1.2}))
    return ()=>cancelAnimationFrame(frame)
  },[graph,instance,setNodes])
  const rendered=nodes.map(node=>{
    const n=node.data.item
    const Icon=n.type==='folder'?Folder:isFile(n)?FileCode2:n.startLine?Braces:Box
    const color=distances.has(n.id)?severity[Math.min(2,distances.get(n.id))]:colors[n.type]||colors[n.language]||'#94a3b8'
    return {...node,ariaLabel:n.label,style:{width:216,height:82,background:'#142237',color:'#edf4ff',border:'2px solid '+color,
      boxShadow:selected===n.id?'0 0 0 4px #fff':connected.has(n.id)?'0 0 0 2px #38bdf8':'none',borderRadius:10},
      data:{item:n,label:<button className="nodrag block w-full text-left" title={n.filePath||n.label} onClick={event=>{event.stopPropagation();onPick(n)}}>
      <span className="flex gap-2 items-center text-xs" style={{color}}><Icon size={14}/>{isFile(n)?n.language:n.type} {n.count!=null&&n.count+' files'}</span>
      {isFile(n)&&<span className="float-right text-xs">{n.functions} fn / {n.classes} cls</span>}
      <strong className="block truncate text-sm">{n.label}</strong>
      <span className="block truncate text-slate-300">{n.filePath||n.group}</span></button>}}
  })
  return <ReactFlow nodes={rendered} onNodesChange={onNodesChange} nodesConnectable={false} onInit={setInstance}
    onNodeClick={(_,n)=>onPick(n.data.item)} minZoom={0.04}
    edges={edges.map((e,i)=>({id:String(i),source:e.source,target:e.target,label:e.type==='imports'||e.type==='contains'?undefined:e.type,
      labelBgStyle:{fill:'#101827'},labelStyle:{fill:'#cbd5e1'},style:{stroke:e.target===selected||e.source===selected?'#38bdf8':'#64748b',strokeDasharray:e.status==='inferred'?'5 4':undefined},
      markerEnd:{type:MarkerType.ArrowClosed,color:'#94a3b8'}}))}>
    <Background color="#38465c"/><Controls/><MiniMap className="hidden md:block" style={{background:'#172337'}} maskColor="rgba(10,18,32,.7)" nodeColor="#64748b"/>
  </ReactFlow>
}

export default function DependencyPage(){
  const {id}=useParams()
  const [params]=useSearchParams()
  const base='/repositories/'+id
  const url=base+'/intelligence/'
  const {data:g,error}=useData(url+'graph')
  const {data:repo}=useData(base)
  const [mode,setMode]=useState(Object.hasOwn(modes,params.get('mode'))?params.get('mode'):'Files')
  const [target,pick]=useState(params.get('target')||params.get('file')||'')
  const [query,search]=useState('')
  const [language,filter]=useState('')
  const [relation,limit]=useState('')
  const [horizontal,rotate]=useState(false)
  const [external,packages]=useState(false)
  const [isolated,isolate]=useState(true)
  const [depth,changeDepth]=useState(4)
  const [expanded,expand]=useState(new Set(['group:']))
  const [reset,resetLayout]=useState(0)
  const impact=mode==='Impact'
  const {data:report,error:impactError}=useData(impact&&target?url+'impact?'+new URLSearchParams({target,depth}):null)
  const selected=g?.nodes.find(n=>n.id===target)
  const {data:source,error:sourceError}=useData(selected?.filePath?base+'/files/content?path='+encodeURIComponent(selected.filePath):null)
  const view=useMemo(()=>{
    if(!g)return null
    let {nodes,edges}=impact?{nodes:g.nodes.filter(n=>report?.affected.some(a=>a.id===n.id)),edges:g.edges}:groups(g,mode,repo?.name||'Repository',external)
    if(mode==='Structure'&&!query&&!language){
      const visible=new Set(['group:'])
      const children=new Map()
      for(const e of edges) {
        if(!children.has(e.source))children.set(e.source,[])
        children.get(e.source).push(e.target)
      }
      for(const id of visible) if(expanded.has(id))for(const child of children.get(id)||[])visible.add(child)
      nodes=nodes.filter(n=>visible.has(n.id))
    }
    nodes=nodes.filter(n=>(!language||n.language===language||n.filePath?.endsWith(language)) &&
      (mode!=='Files'||isolated||(!n.isolated&&n.type!=='folder')) &&
      (!query||(n.label+' '+(n.filePath||'')).toLowerCase().includes(query.toLowerCase())))
    if(mode==='Symbols'&&nodes.length>200&&!query) nodes=nodes.filter(n=>isFile(n)||expanded.has(n.filePath))
    const shown=nodes.slice(0,250)
    const ids=new Set(shown.map(n=>n.id))
    return {items:shown,total:nodes.length,edges:edges.filter(e=>ids.has(e.source)&&ids.has(e.target)&&(!relation||e.type===relation))}
  },[g,mode,repo,external,expanded,query,language,isolated,relation,report,impact])
  function switchMode(next){
    setMode(next);limit('');filter('');search('');isolate(true)
    if(next==='Impact'&&!selected?.filePath)pick('')
  }
  function toggle(n){
    const next=new Set(expanded)
    if(next.has(n.id))next.delete(n.id)
    else next.add(n.id)
    expand(next)
  }
  function onPick(n){
    if(n.type==='folder'){toggle(n);return}
    if(mode==='Structure'||mode==='Symbols') toggle(n)
    if(!impact || n.filePath)pick(n.id)
  }
  if(!g)return <main className="p-6"><Link to={base}>Back to repository</Link><p>{error||'Analyzing source files...'}</p></main>
  const nodeMap=new Map(g.nodes.map(n=>[n.id,n]))
  const links=g.edges.filter(e=>e.source===target||e.target===target)
  const neighbors=new Set(links.flatMap(e=>[e.source,e.target]))
  const distances=new Map(report?.affected.map(a=>[a.id,a.distance]))
  const open=(n,ask=false)=>base+'?'+new URLSearchParams({file:n.filePath,line:n.startLine||1,end:n.endLine||n.startLine||1,...(ask?{ask:'Explain '+n.label+' in '+n.filePath+' with citations.'}:{})})
  const back=params.get('file')?base+'?file='+encodeURIComponent(params.get('file')):base
  return <main className="graph-page flex flex-col h-dvh bg-navy-950 text-sm">
    <header className="rp-tools flex flex-wrap items-center gap-2 border-b border-navy-700 p-3">
      <Link to={back} className="text-cyan-300 mr-2">Back to repository</Link>
      <select aria-label="Visualization" value={mode} onChange={e=>switchMode(e.target.value)}>{Object.entries(modes).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>
      <input aria-label="Search nodes" placeholder="Find a file or symbol" value={query} onChange={e=>search(e.target.value)}/>
      <select aria-label="Language or type" value={language} onChange={e=>filter(e.target.value)}><option value="">All types</option>
        {['javascript','python','unknown','.css','.json','.md','.yml'].map(t=><option key={t}>{t}</option>)}</select>
      <select aria-label="Relationship" value={relation} onChange={e=>limit(e.target.value)}><option value="">All links</option>
        {[...new Set(['contains',...g.edges.map(e=>e.type)])].map(t=><option key={t}>{t}</option>)}</select>
      {mode==='Files'&&<><label><input type="checkbox" checked={isolated} onChange={e=>isolate(e.target.checked)}/> Isolated</label>
        <label><input type="checkbox" checked={external} onChange={e=>packages(e.target.checked)}/> External / unresolved</label></>}
      <button onClick={()=>rotate(v=>!v)}>{horizontal?'Vertical':'Horizontal'}</button>
      <button onClick={()=>resetLayout(v=>v+1)}>Reset layout</button>
      <button onClick={()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}>Full screen</button>
    </header>
    <div className="flex flex-wrap gap-3 px-4 py-2 text-slate-300 bg-navy-900">
      {impact?<><select className="bg-navy-800 max-w-full" aria-label="Change target" value={target} onChange={e=>pick(e.target.value)}><option value="">Choose target</option>
        {g.nodes.filter(n=>n.filePath).map(n=><option key={n.id} value={n.id}>{n.filePath} {n.name}</option>)}</select>
        <label>Depth <input className="bg-navy-800 w-14" type="number" min="1" max="12" value={depth} onChange={e=>changeDepth(Math.max(1,Math.min(12,+e.target.value)))}/></label>
        <span className="text-red-400">Target</span><span className="text-orange-400">Direct</span><span className="text-yellow-300">Transitive</span></>:
        <><span className="text-cyan-300">Python</span><span className="text-blue-400">JavaScript</span><span>Other</span>
        <span>{mode==='Structure'?'Select folders or files to expand':'Arrows point to dependencies. Dashed links are inferred.'}</span>
        <span>{g.cycles.length} import cycles · {new Set(g.nodes.filter(isFile).map(n=>n.component)).size} components</span></>}
      {view.total>250&&<span>Showing 250 of {view.total}. Narrow the search.</span>}
    </div>
    <div className="flex flex-1 min-h-0 flex-col md:flex-row">
      <div className="relative flex-1 min-h-0 min-w-0">
        {view.items.length?<Canvas key={reset} {...view} selected={target} horizontal={horizontal} onPick={onPick} distances={distances} connected={neighbors}/>:
          <p role="status" className="p-6">{impactError||(impact?(target?'Tracing dependencies...':'Choose a file or symbol to analyze.'):'No matching nodes. Adjust the filters.')}</p>}
      </div>
      {selected&&<aside className="rp-panel max-h-[40vh] md:max-h-none md:w-80 overflow-auto border-l border-navy-700 bg-navy-900 p-4 space-y-3 break-words">
        <button className="float-right" onClick={()=>pick('')}>Close</button>
        <h2>{selected.label}</h2><p>{selected.type} · {selected.language} · {selected.filePath}</p>
        {selected.filePath&&<div className="flex flex-wrap gap-3"><Link to={open(selected)}>Open in editor</Link>
          <Link to={open(selected,true)}>Ask AI</Link><button onClick={()=>switchMode('Impact')}>Analyze impact</button></div>}
        {selected.dependencies?.length>0&&<p>Manifest packages: {selected.dependencies.join(', ')}</p>}
        {selected.entry&&<p>Declared entry: {selected.entry}</p>}
        {selected.exports?.length>0&&<p>Exports: {selected.exports.join(', ')}</p>}
        {sourceError&&<p>{sourceError}</p>}
        {source&&<pre className="text-xs p-3 bg-navy-950 overflow-auto">{source.content.split('\n').slice((selected.startLine||1)-1,(selected.startLine||1)+8).join('\n')}</pre>}
        {report&&impact&&<><h2>Potential impact</h2>
          {report.affected.slice(1).map(a=><div key={a.id}><strong>{nodeMap.get(a.id)?.label} - {a.distance===1?'Direct':'Transitive'} · {a.distance}</strong>
            {a.path.map(e=><Link className="block" key={e.id} to={open({filePath:e.filePath,startLine:e.startLine})}>{nodeMap.get(e.source)?.label} → {e.type} · {e.filePath}:{e.startLine}</Link>)}</div>)}
          {report.affected.length===1&&<p>No resolved dependents.</p>}
          <p>Related tests · {report.tests.join(', ')||'None resolved'}</p><p>{report.verification}</p><p>{report.limitations}</p></>}
        {g.cycles.filter(c=>c.includes(target)).map(c=><p key={c[0]} className="text-amber-300">Cycle members · {c.join(', ')}</p>)}
        {['Incoming','Outgoing'].map(direction=><section key={direction}><h2>{direction}</h2>
          {links.filter(e=>(direction==='Incoming'?e.target:e.source)===target).map(e=>
            <button className="block text-left w-full my-1" key={e.id} onClick={()=>pick(direction==='Incoming'?e.source:e.target)}>
            {e.type} · {nodeMap.get(direction==='Incoming'?e.source:e.target)?.label}<br/>{e.status} · {e.filePath}:{e.startLine}</button>)}</section>)}
        {isFile(selected)&&<><h2>Definitions</h2>{g.nodes.filter(n=>n.filePath===target&&definitions.includes(n.type)).map(n=><button key={n.id} onClick={()=>pick(n.id)}>{n.label} · {n.startLine}</button>)}</>}
      </aside>}
    </div>
  </main>
}

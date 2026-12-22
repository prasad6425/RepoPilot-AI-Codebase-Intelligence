const path = require('path').posix
const {parseFile} = require('../parsers/parserRegistry')
const {resolveJsImport,resolvePyImport} = require('./dependencyService')
const {sensitivePath,redact} = require('../../utils/sourceSafety')

function component(file) {
  if (/docker|compose|nginx|\.ya?ml$/i.test(file)) return 'Infrastructure'
  if (/auth|login|register/i.test(file)) return 'Authentication'
  if (/(^|\/)(ai|ml|inference|training|predict|embedding|llm)(\/|\.|$)/i.test(file)) return 'AI and ML'
  if (/(^|\/)(storage|uploads|assets|static)\//i.test(file)) return 'Storage'
  if (/mongo|database|models?\/|\.sql$/i.test(file)) return 'Data'
  if (/frontend|client|\.jsx?$|\.css$/i.test(file) && !/backend|server/i.test(file)) return 'Client / scripts'
  if (/backend|server|api|app\.py/i.test(file)) return 'Server'
  return 'Other'
}

function aliases(files) {
  const rules = []
  for (const f of files.filter(f => /(^|\/)(ts|js)config\.json$/.test(f.filePath))) {
    try {
      const {baseUrl='.',paths={}} = JSON.parse(f.content).compilerOptions || {}
      for (const [key,values] of Object.entries(paths)) {
        if (typeof baseUrl==='string' && typeof values?.[0]==='string' && key.endsWith('/*') && Array.isArray(values) && values[0]?.endsWith('/*'))
          rules.push({root:path.dirname(f.filePath),prefix:key.slice(0,-1),baseUrl,dest:values[0].slice(0,-1)})
      }
    } catch { /* Unsupported JSONC or malformed configuration. */ }
  }
  return rules
}

async function analyze(input) {
  const files = input.filter(f => !sensitivePath(f.filePath))
  const names = new Set(files.map(f=>f.filePath))
  const rules = aliases(files)
  const nodes = [], edges = [], routes = [], requests = [], warnings = []
  const byFile = new Map(), seen = new Set(), resources = new Map()
  function edge(source,target,type,filePath,line,status='static') {
    const key = JSON.stringify([source,target,type,line])
    if (seen.has(key)) return
    seen.add(key)
    edges.push({id:String(edges.length),source,target,type,filePath,startLine:line,endLine:line,status})
  }
  function resource(type,label) {
    const id = type+':'+label
    resources.set(id,{id,label,type,group:type})
    return id
  }
  for (const {filePath,content,language} of files) {
    const parsed = await parseFile(filePath,content)
    if (parsed.error) warnings.push(filePath)
    const lines = content.split('\n')
    const file = {id:filePath,filePath,label:path.basename(filePath),type:'file',group:component(filePath),
      language:parsed.language==='unknown'?language:parsed.language,lines:lines.length,
      exports:parsed.symbols.filter(s=>s.kind==='export').map(s=>s.name)}
    if (/^readme(\.md|\.rst|\.txt)?$/i.test(file.label)) {
      const evidence=redact(content).split('\n')
      const summary=evidence.findIndex(l=>/^[A-Za-z][^<>]{35,}/.test(l.trim()))
      if(summary>=0)file.summary={line:summary+1,text:evidence[summary].slice(0,500)}
      const setup=evidence.findIndex(l=>/^#+\s+.*(installation|setup|getting started|prerequisites)/i.test(l))
      if(setup>=0) file.setup=setup+1
    }
    if (file.label==='package.json') {
      try {
        const manifest=JSON.parse(content)
        file.dependencies=Object.keys({...manifest.dependencies,...manifest.devDependencies}).slice(0,100)
        file.entry=typeof manifest.main==='string'?manifest.main:null
      } catch {warnings.push(filePath)}
    }
    if (/^requirements.*\.txt$/i.test(file.label))
      file.dependencies=lines.map(l=>l.match(/^[a-zA-Z][\w.-]*(?=[\s<>=!~\[]|$)/)?.[0]).filter(Boolean).slice(0,100)
    nodes.push(file)
    const symbols = parsed.symbols.filter(s=>['class','function'].includes(s.kind)).map((s,i)=>({
      ...s,id:'symbol:'+filePath+':'+i,label:s.name,type:s.kind,filePath,language:file.language,group:file.group
    }))
    for (const sym of symbols) {
      const parent = symbols.find(c=>c.type==='class' && c.startLine<sym.startLine && c.endLine>=sym.endLine)
      if (parent && sym.type==='function') sym.type='method'
      nodes.push(sym)
      edge(parent?.id || filePath,sym.id,'contains',filePath,sym.startLine)
    }
    file.functions=symbols.filter(s=>s.type!=='class').length
    file.classes=symbols.length-file.functions
    byFile.set(filePath,{symbols,links:parsed.links || [],file})
    lines.forEach((line,i)=>{
      if (/^\s*(#|\/\/)/.test(line)) return
      if (/\b(MongoClient|mongoose\.connect|pymongo\.MongoClient)\s*\(/.test(line))
        edge(filePath,resource('database','MongoDB'),'database_access',filePath,i+1,'inferred')
      const config = line.match(/(?:process\.env\.|os\.getenv\(['"]|os\.environ\[['"])([A-Z_]\w*)/)
      if (config) edge(filePath,resource('configuration',config[1]),'configuration_reference',filePath,i+1)
      if (/^FROM\s+\S+/i.test(line) && /Dockerfile/i.test(filePath))
        edge(filePath,resource('image',line.split(/\s+/)[1]),'service_dependency',filePath,i+1)
    })
    if (/compose.*\.ya?ml$/i.test(filePath)) {
      let service, deps=false
      lines.forEach((line,i)=>{
        const match=line.match(/^  ([\w-]+):\s*$/)
        if (match) {service=resource('service',match[1]); edge(filePath,service,'contains',filePath,i+1,'inferred'); deps=false}
        if (/^    \S/.test(line)) deps=/^    depends_on:/.test(line)
        const dep=line.match(/^      - ([\w-]+)\s*$/)
        if (deps && service && dep) edge(service,resource('service',dep[1]),'service_dependency',filePath,i+1,'inferred')
      })
    }
  }

  for (const [filePath,{symbols,links,file}] of byFile) {
    const bindings = new Map()
    const owner = line => symbols.filter(s=>s.startLine<=line && line<=s.endLine)
      .sort((a,b)=>(a.endLine-a.startLine)-(b.endLine-b.startLine))[0]
    for (const link of links.filter(l=>l.kind==='imports')) {
      const {module:spec,line,imported,local} = link
      let dest
      if (file.language==='python') {
        const sub = spec + (spec.endsWith('.')?'':'.') + imported
        dest = (imported && resolvePyImport(sub,filePath,names)) || resolvePyImport(spec,filePath,names)
      } else {
        const rule = rules.find(r=>spec.startsWith(r.prefix) && (r.root==='.' || filePath.startsWith(r.root+'/')))
        dest = rule ? resolveJsImport('./'+path.join(rule.baseUrl,rule.dest,spec.slice(rule.prefix.length)),rule.root+'/config',names)
          : resolveJsImport(spec,filePath,names)
      }
      if (dest && dest!==filePath) {
        edge(filePath,dest,'imports',filePath,line)
        if (local && imported) bindings.set(local,{dest,imported})
      } else if (!dest && !spec.startsWith('.') && !spec.startsWith('/')) {
        edge(filePath,resource('external',spec),'package',filePath,line,'unresolved')
      }
    }
    for (const l of links) {
      if (l.kind==='route') routes.push({...l,filePath,target:owner(l.handler)?.id || filePath})
      if (l.kind==='request') requests.push({...l,filePath})
      if (!['calls','inherits'].includes(l.kind)) continue
      const binding=bindings.get(l.name)
      const pool=binding?byFile.get(binding.dest).symbols:symbols
      const matches=pool.filter(s=>s.name===(binding?.imported || l.name) && s.type!=='method')
      if (matches.length===1) edge(owner(l.line)?.id || filePath,matches[0].id,l.kind,filePath,l.line,'name match')
    }
  }
  for (const req of requests) {
    if (!/^(\/|(?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1)(:|\/))/.test(req.path) || req.path.startsWith('//')) continue
    let pathname
    try { pathname=new URL(req.path,'http://localhost').pathname } catch {continue}
    const matches=routes.filter(r=>r.path===pathname && r.method===req.method)
    if (matches.length===1) {
      const r=matches[0], type=req.method==='WEBSOCKET'?'websocket':'http_request'
      edge(req.filePath,r.filePath,type,req.filePath,req.line,'inferred')
      if (r.target!==r.filePath) edge(req.filePath,r.target,type,req.filePath,req.line,'inferred')
    }
  }
  nodes.push(...resources.values())
  const imports=edges.filter(e=>e.type==='imports')
  const cycles=annotateFiles(nodes.filter(n=>n.type==='file'),imports)
  return {nodes,edges,routes,warnings,cycles}
}

function annotateFiles(files,imports) {
  const adj = new Map(files.map(n=>[n.id,new Set()]))
  const reverse = new Map(files.map(n=>[n.id,new Set()]))
  for (const e of imports) {adj.get(e.source).add(e.target);reverse.get(e.target).add(e.source)}
  const components=new Map(), index=new Map(), low=new Map(), stack=[], active=new Set(), cycles=[]
  function visit(id) {
    index.set(id,index.size); low.set(id,index.get(id)); stack.push(id); active.add(id)
    for (const next of adj.get(id)) {
      if (!index.has(next)) {visit(next); low.set(id,Math.min(low.get(id),low.get(next)))}
      else if (active.has(next)) low.set(id,Math.min(low.get(id),index.get(next)))
    }
    if (low.get(id)===index.get(id)) {
      const group=[]
      let item
      do {item=stack.pop();active.delete(item);group.push(item)} while(item!==id)
      if(group.length>1) cycles.push(group)
    }
  }
  for(const file of files) {
    const id=file.id
    if(!index.has(id)) visit(id)
    if(!components.has(id)) {
      const queue=[id]
      components.set(id,id)
      for(const n of queue) for(const to of [...adj.get(n),...reverse.get(n)]) {
        if(!components.has(to)){components.set(to,id);queue.push(to)}
      }
    }
    Object.assign(file,{component:components.get(id),importCount:adj.get(id).size,importedByCount:reverse.get(id).size,
      isolated:!adj.get(id).size && !reverse.get(id).size})
  }
  return cycles
}

function impact(graph,target,depth=4) {
  const nodes=new Map(graph.nodes.map(n=>[n.id,n]))
  const selected=nodes.get(target)
  if(!selected?.filePath) throw Object.assign(Error('Select an indexed file or symbol'),{status:400})
  const incoming=new Map()
  for(const e of graph.edges) {
    if(!['imports','calls','inherits','http_request','websocket'].includes(e.type)) continue
    if(!incoming.has(e.target)) incoming.set(e.target,[])
    incoming.get(e.target).push(e)
  }
  const queue=[{id:target,distance:0,path:[]}]
  const seen=new Set([target])
  for(const item of queue) {
    if(item.distance>=depth) continue
    const node=nodes.get(item.id)
    const ids=node.type==='file'?graph.nodes.filter(n=>n.filePath===item.id).map(n=>n.id):[item.id]
    for(const id of ids) for(const e of incoming.get(id)||[]) {
      if(seen.has(e.source) || (node.type==='file' && nodes.get(e.source).filePath===item.id)) continue
      seen.add(e.source)
      queue.push({id:e.source,distance:item.distance+1,path:[...item.path,e]})
    }
  }
  const tests=queue.map(i=>nodes.get(i.id).filePath).filter(p=>/(^|\/)tests?\/|test_|[._](spec|test)\./i.test(p))
  return {target,depth,affected:queue,tests:[...new Set(tests)],cycles:graph.cycles.filter(g=>g.some(n=>seen.has(n))),
    limitations:'Potential effects from static references only. Dynamic dispatch, runtime routing and indirect bindings may be missed.',
    verification:'Review the listed callers and consumers, run related tests and check the changed contract at each boundary.'}
}
module.exports={analyze,impact}

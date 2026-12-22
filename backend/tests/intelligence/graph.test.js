const {analyze,impact}=require('../../src/services/dependency/intelligence')
const {changes}=require('../../src/jobs/indexingJob')
const {validVector}=require('../../src/services/embedding/embeddingService')
const {validateAnswer}=require('../../src/services/chat/chatService')
const fixture=require('./fixture')
let graph
beforeAll(async()=>{graph=await analyze(fixture)})
test('resolves package, directory index, stylesheet, reexport and require exactly',()=>{
  const pairs=graph.edges.filter(e=>e.type==='imports').map(e=>[e.source,e.target])
  expect(pairs).toEqual([
    ['pkg/__init__.py','pkg/core.py'],['pkg/api.py','pkg/core.py'],
    ['web/main.jsx','web/net/index.js'],['web/main.jsx','web/style.css'],
    ['a.js','b.js'],['b.js','a.js']
  ])
  expect(graph.cycles[0].sort()).toEqual(['a.js','b.js'])
  expect(impact(graph,'a.js').affected.map(n=>n.id)).toEqual(['a.js','b.js'])
})
test('calls, inheritance, API consumer and reverse paths',()=>{
  const find=name=>graph.nodes.find(n=>n.label===name).id
  const pairs=graph.edges.filter(e=>e.type==='calls').map(e=>[e.source,e.target])
  expect(pairs).toEqual([[find('stream'),find('detect')],[find('count'),find('detect')],[find('start'),find('load')]])
  expect(graph.edges.find(e=>e.type==='inherits').target).toBe(find('Base'))
  expect(graph.edges.filter(e=>e.type==='http_request').map(e=>e.target)).toEqual(['pkg/api.py',find('count')])
  const report=impact(graph,find('detect'),2)
  expect(report.affected.find(n=>n.id==='web/net/index.js').distance).toBe(2)
  expect(report.affected.some(n=>n.id==='notes.md')).toBe(false)
})
test('incremental classification, vector rejection and exact citations',()=>{
  const diff=changes(fixture,[...fixture.slice(1,-1),{filePath:'notes.md',content:'changed'},{filePath:'new',content:'x'}])
  expect([diff.added.length,diff.modified.length,diff.deleted.length,diff.unchanged.length]).toEqual([1,1,1,7])
  for(const v of [null,[],[0,0],[1],[NaN,1]]) expect(validVector(v,2)).toBe(false)
  const result=validateAnswer('[a:2-3] [a:4-3] [a:1-8] [b:2-2]',[{filePath:'a',startLine:2,endLine:5}])
  expect(result.citations).toEqual([expect.objectContaining({startLine:2,endLine:3})])
})

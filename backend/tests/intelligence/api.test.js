const app=require('../../src/app')
const Repo=require('../../src/models/Repository')
const Session=require('../../src/models/ChatSession')
const Message=require('../../src/models/ChatMessage')
const User=require('../../src/models/User')
const {generateToken,COOKIE_NAME}=require('../../src/utils/generateToken')
const {keywordSearch}=require('../../src/services/retrieval/bm25Service')
const {vectorSearch}=require('../../src/services/retrieval/vectorService')
jest.mock('../../src/services/retrieval/bm25Service',()=>({keywordSearch:jest.fn()}))
jest.mock('../../src/services/retrieval/vectorService',()=>({vectorSearch:jest.fn()}))

const repo='0123456789abcdef01234567'
let server,url,cookie
beforeAll(async()=>{
  process.env.JWT_SECRET='temporary-test-only-session-secret'
  generateToken({cookie:(key,value)=>{cookie=COOKIE_NAME+'='+value}},'owner')
  await new Promise(done=>{server=app.listen(0,'127.0.0.1',done)})
  url='http://127.0.0.1:'+server.address().port+'/api'
})
afterAll(()=>new Promise(done=>server.close(done)))
beforeEach(()=>{jest.spyOn(User,'findById').mockReturnValue({select:async()=>({_id:'owner'})})})
afterEach(()=>jest.restoreAllMocks())
test('analysis requires authentication and refuses another owner',async()=>{
  const endpoint=url+'/repositories/'+repo+'/intelligence/graph'
  expect((await fetch(endpoint)).status).toBe(401)
  jest.spyOn(Repo,'findById').mockReturnValue({select:async()=>({owner:'different'})})
  expect((await fetch(endpoint,{headers:{cookie}})).status).toBe(403)
})
test('chat route persists an insufficient evidence result with retrieval diagnostics',async()=>{
  jest.spyOn(Session,'findById').mockResolvedValue({_id:repo,userId:'owner',repositoryId:repo,title:'test'})
  jest.spyOn(Repo,'findById').mockReturnValue({select:async()=>({owner:'owner',indexStatus:'completed'})})
  jest.spyOn(Message,'find').mockReturnValue({sort:()=>({limit:()=>({select:async()=>[]})})})
  const save=jest.spyOn(Message,'create').mockImplementation(async m=>({...m,_id:repo}))
  keywordSearch.mockResolvedValue([])
  vectorSearch.mockRejectedValue(Error('sensitive provider error'))
  const response=await fetch(url+'/chat/sessions/'+repo+'/messages',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({question:'Nonexistent reference'})})
  const body=await response.json()
  expect(response.status).toBe(200)
  expect(body.mode).toBe('unavailable')
  expect(JSON.stringify(body)).not.toContain('sensitive provider error')
  expect(body.message.citations).toEqual([])
  expect(save).toHaveBeenCalledTimes(2)
})

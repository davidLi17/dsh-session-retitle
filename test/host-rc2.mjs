import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
const p=await mkdtemp('/tmp/retitle-rc2-')
for(const v of ['home','run','config','cache','data','dsh']) await mkdir(p+'/'+v)
Object.assign(process.env,{DSH_HOME:p+'/dsh',HOME:p+'/home',XDG_RUNTIME_DIR:p+'/run',XDG_CONFIG_HOME:p+'/config',XDG_CACHE_HOME:p+'/cache',XDG_DATA_HOME:p+'/data',DSH_TELEMETRY_DISABLED:'1'})
const root = join(resolve(process.env.DSH_NODE_MODULES || 'node_modules'), '@deepseek-ai')
const {runProfile}=await import(root+'/dsh/lib/profile-boot.js')
const {loadLayeredEnv}=await import(root+'/dsh-app-boot/lib/index.js')
const {LlmAdapter,createUserMessage}=await import(root+'/dsh-llm/lib/index.js')
const {SessionId}=await import(root+'/dsh-session/lib/index.js')
const {createStatus,retitleOnce}=await import('../lib/index.js')
const {normalizeConfig}=await import('../lib/retitle.js')
const {ctx,shutdown}=await runProfile({environment:loadLayeredEnv('dsh'),profile:'web',patchFiles:[],args:['--host','127.0.0.1','--port','0','--no-open']})
try {
 const routes=[]
 class Adapter extends LlmAdapter {
   async resolveModel(provider,model){return {provider,id:model,name:model}}
   async *stream(o){routes.push(o);const text='新标题';yield {type:'block-start',index:0,blockType:'text'};yield {type:'text-delta',index:0,text};yield {type:'block-end',index:0,block:{type:'text',text}};yield {type:'finish',reason:{kind:'stop'}}}
 }
 ctx.llm.registerAdapter(['retitle-fixture'],new Adapter())
 const id=SessionId(crypto.randomUUID())
 const agent=await ctx.agentLoop.create(id,{provider:'retitle-fixture',model:'fixture-retitle'},{cwd:p})
 agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'保留我的历史内容'}]}))
 await agent.whenIdle()
 const prior=agent.session.snapshotEvents()
 const call=title=>retitleOnce({services:{sessions:ctx.sessions,sessionTitle:ctx.sessionTitle,llm:ctx.llm},sessionId:id,title,config:normalizeConfig(),status:createStatus()})
 await call('手动标题')
 assert.equal(ctx.sessionTitle.get(agent.session).title,'手动标题')
 const previous=routes.length
 const result=await call('')
 assert.equal(result.route.model,'fixture-retitle')
 assert.equal(routes.length,previous+1)
 assert.equal(ctx.sessionTitle.get(agent.session).title,'新标题')
 assert.deepEqual(agent.session.snapshotEvents().slice(0,prior.length),prior)
 assert.ok(JSON.stringify(routes.at(-1).messages).includes('保留我的历史内容'))
 console.log('Verified: official real Session, title service, manual title, session-model AI retitle and preserved historical events.')
} finally {
 await shutdown.shutdown(0)
 await rm(p, { recursive: true, force: true })
}

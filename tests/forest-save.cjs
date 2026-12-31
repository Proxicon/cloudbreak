// Serve two staged builds on different loopback ports. The disposable context
// keeps one origin and one real writer lock across upgrade and rollback.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base=new URL(process.env.GAME),previous=new URL(process.env.PREVIOUS_GAME)
for(const u of [base,previous])assert.equal(u.protocol+'//'+u.hostname,'http://127.0.0.1')
assert.notEqual(base.origin,previous.origin)
base.search='?qa&renderer=native'
const cleared='-159,180',errors=[]

async function run(){
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:980,height:640}})
  let old=true,page
  await ctx.route(base.origin+'/**',async route=>{
   if(!old)return route.continue()
   const url=route.request().url().replace(base.origin,previous.origin)
   try{await route.fulfill({response:await route.fetch({url})})}
   catch{await route.abort().catch(()=>{})}
  })
  async function open(usePrevious){
   if(page)await page.close()
   old=usePrevious
   page=await ctx.newPage()
   page.setDefaultTimeout(90000)
   page.on('pageerror',error=>errors.push(error.message))
   await page.goto(base.href)
   await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
   const state=await page.evaluate(()=>{
    const q=cloudbreakQA,s=q.snapshot()
    return {seed:s.seed,version:s.version,forest:!!q.forestNear,count:s.world.count,
     cleared:s.world.cleared.includes('-159,180'),bundle:document.querySelector('script[src]').src}
   })
   console.log(old?'Previous':'Candidate',state)
   assert.equal(state.forest,!old)
   await page.click('#play')
   return state
  }
  const original=await open(true)
  assert.ok(await page.evaluate(cell=>{
   const q=cloudbreakQA
   q.reset(2841)
   const s=q.snapshot()
   s.world.cleared.push(cell)
   q.restore(s)
   return q.save()
  },cleared))
  const initial=await open(false)
  assert.notEqual(initial.bundle,original.bundle)
  assert.ok(initial.cleared&&initial.seed===2841)
  const target=await page.evaluate(()=>{
   const q=cloudbreakQA,trees=q.forestNear(-634,722,60)
   if(trees.some(t=>t.cell==='-159,180'))throw Error('Old clearing was repopulated')
   const t=trees.find(t=>t.cell==='-156,176')
   q.jumpTo(t.x,q.bedAt(t.x,t.z+14)+1,t.z+14)
   q.frameView([t.x,t.y+5,t.z+14,t.x,t.y+4,t.z])
   return t
  })
  async function visible(expected){
   await page.waitForFunction(({x,z,expected})=>{
    const q=cloudbreakQA
    if(!q.scene.userData.forestStats?.tiles)return false
    const submitted=q.scene.children.some(m=>{
     if(!m.visible||m.userData.treeLevel===undefined)return false
     const a=m.instanceMatrix.array
     for(let i=0;i<m.count*16;i+=16)if(Math.hypot(a[i+12]-x,a[i+14]-z)<.1)return true
    })
    return submitted===expected
   },{...target,expected})
  }
  await visible(true)
  const bed=await page.evaluate(({x,z})=>{
   const q=cloudbreakQA
   q.damage(x,z,9,6)
   return q.bedAt(x,z)
  },target)
  assert.ok(bed<target.y-2)
  await visible(false)
  async function verify(){
   const result=await page.evaluate(({x,z,key})=>{
    const q=cloudbreakQA,trees=q.forestNear(x,z,60)
    return {y:q.bedAt(x,z),empty:!trees.some(t=>t.cell==='-159,180'||t.key===key),near:trees.length}
   },target)
   assert.ok(result.empty&&result.near>0&&Math.abs(result.y-bed)<.001)
  }
  await verify()
  assert.ok(await page.evaluate(()=>cloudbreakQA.save()))
  const restored=await open(false)
  assert.ok(restored.cleared&&restored.count>initial.count&&restored.seed===2841)
  await verify()
  const duplicate=await ctx.newPage()
  await duplicate.goto(base.href)
  await duplicate.waitForFunction(()=>document.querySelector('#render-error').textContent.includes('another tab'))
  await duplicate.close()
  const rollback=await open(true)
  assert.ok(rollback.cleared&&rollback.seed===2841)
  assert.equal(rollback.count,restored.count)
  assert.equal(rollback.version,restored.version)
  assert.equal(rollback.bundle,original.bundle)
  assert.ok(Math.abs(await page.evaluate(({x,z})=>cloudbreakQA.bedAt(x,z),target)-bed)<.001)
  assert.ok(await page.evaluate(()=>cloudbreakQA.save()))
  assert.deepEqual(errors,[])
  console.log('Clearing, visible tree removal, reload, duplicate writer and rollback passed',target.key,bed)
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

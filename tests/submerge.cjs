const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {WWQA,GAME}=process.env
assert(WWQA&&GAME)
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
  const p=await b.newPage({viewport:{width:1360,height:765}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,130))})
  const ready=()=>p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  const sample=async name=>{
   await p.waitForTimeout(950)
   const result=await p.evaluate(()=>{
    const q=cloudbreakQA,s=q.state(),[x,y,z]=s.camera,r=q.audioReport()
    return {pilot:q.trip.state.sea.pilot,y:s.at[1],eye:y,depth:q.ocean.surface(x,z)-y,loops:r.loops,failed:r.failed,renderer:s.pacing.graphics}
   })
   console.log(name,JSON.stringify(result))
   assert.equal(result.pilot,1)
   assert.match(result.renderer,/Gelatin WebGPU/)
   assert.deepEqual(result.failed,[])
   await p.screenshot({path:WWQA+'/bubble-'+name+'.jpg',quality:95})
   return result
  }
  await p.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'ultra',drag:true})))
  await p.goto(GAME+'?qa');await ready();await p.click('#play')
  await p.keyboard.press('Tab');await p.waitForTimeout(170);await p.keyboard.press('2')
  await p.waitForFunction(()=>cloudbreakQA.trip.state.sea.pilot===1)
  const start=await sample('start')
  await p.keyboard.down('q')
  await p.waitForFunction(()=>cloudbreakQA.state().at[1]<8,null,{timeout:10000})
  await p.keyboard.up('q')
  const deep=await sample('dive')
  assert(deep.depth>0&&deep.y<start.y)
  assert(deep.loops.includes('dive')&&deep.loops.includes('sub'))
  assert(await p.evaluate(()=>cloudbreakQA.save()))
  await p.reload();await ready();await p.click('#play')
  const after=await sample('reload')
  assert(Math.abs(after.y-deep.y)<.1&&after.depth>0)
  await p.keyboard.down('Space')
  await p.waitForFunction(y=>cloudbreakQA.state().at[1]>=y-.01,start.y,{timeout:10000})
  await p.keyboard.up('Space')
  const surfaced=await sample('surface')
  assert(surfaced.depth<0)
  assert.deepEqual(errors,[])
  console.log('Bubble launch, dive, underwater camera and sound, depth on reload and resurfacing PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

process.env.WWQA ||= 'planning/phase-6/local-checks';require('node:fs').mkdirSync(process.env.WWQA,{recursive:true})
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:960,height:600}})
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 const file=process.env.WWQA+'/'+(process.argv[2]||'soak')+'.json'
 try{
 await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa')
 await p.waitForFunction(()=>window.cloudbreakQA,null,{timeout:60000});await p.click('#play')
 const start=Date.now(),rows=[]
 const span=Number(process.env.MINUTES||30)*60000
 for(let i=1;i<=10;i++){
  const value=await p.evaluate(async i=>{
    const q=cloudbreakQA,t=q.trip
    function warp(k){if(!t.state.ride)t.key('KeyY');t.state.flight='hover';t.ship.y=1650;t.key('KeyT');t.key('Digit'+(k+1));if(t.planet!==k)throw Error('warp failed')}
    warp(6)
    const old=t.state.visit.seed
    if(i===1)q.damage(42,270,19,8)
    warp(0)
    if(i===1)q.damage(680,55,55,8)
    const at=performance.now(),saved=await q.save(),duration=performance.now()-at
    return {i,old,saved,duration,bytes:JSON.stringify(q.snapshot()).length,backend:q.state().backend,mem:q.state().memory,heap:performance.memory?.usedJSHeapSize,cells:q.snapshot().world.flood.cells.length/2,render:q.state().render,build:document.querySelector('script[src]').src}
  },i)
  assert(value.saved)
  rows.push(value)
  fs.writeFileSync(file,JSON.stringify({elapsed:Date.now()-start,rows,errors},null,2))
  await p.waitForTimeout(Math.max(10,start+span*i/10-Date.now()))
 }
 assert.equal(errors.length,0);fs.writeFileSync(file,JSON.stringify({elapsed:Date.now()-start,rows,errors,complete:true},null,2))
 }finally{await b.close()}
})()

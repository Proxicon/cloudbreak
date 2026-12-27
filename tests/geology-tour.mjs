// GAME and WWQA must point to a matching staged build and private evidence.
import {strict as assert} from 'node:assert'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {chromium} from 'playwright'
import {lithicForms} from '../src/outcrop-data.js'

registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,ctx)
  }
})
const {TerrainData}=await import('../src/terrain-data.ts')
const {Outcrops}=await import('../src/outcrops.ts')
const {GAME,WWQA}=process.env
assert(GAME&&WWQA,'Set GAME and WWQA')
mkdirSync(WWQA,{recursive:true})
const renderer=process.argv[2]||'native',quality=process.argv[3]||'balanced'
const names=['gate','bridge','graniteTor','corridor','organ','tafoni','seaArch']
const browser=await chromium.launch({channel:'msedge'})
const errors=[],reports=[]
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)})
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,200))})
  await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true,fog:25})),quality)
  await page.goto(GAME+'?qa&renderer='+renderer+(process.env.FULL_PIXELS?'&nativePixels':''))
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
  await page.click('#play')
  const worlds=process.env.WORLDS?.split(',').map(Number)??names.map((_,id)=>id)
  for(const id of worlds){
    const seed=await page.evaluate(id=>{
      const q=cloudbreakQA,t=q.trip
      document.querySelector('#run-clock').checked=false
      if(id!==t.planet){
        if(!t.planet)t.board()
        const random=Math.random
        Math.random=()=>{Math.random=random;return .02841}
        try{t.travel(id)}finally{Math.random=random}
      }
      if(t.planet!==id)throw Error('Travel failed')
      q.setTime(12.6);q.weatherTime(0)
      return id?q.snapshot().expedition.visit.seed:q.state().seed
    },id)
    const data=new TerrainData(seed,new Float32Array(289*265))
    const rocks=new Outcrops({data:()=>data})
    const sites=rocks.nearby(890,-440,id===6?4400:2200).filter(s=>lithicForms[s.form].name===names[id]&&
      (id||Math.max(Math.abs(s.x),Math.abs(s.z))>750))
    const candidates=sites.map(s=>{
      const {x,y,z,yaw,height,scale}=s
      const offset=([u,h,v])=>[x+scale*(u*Math.cos(yaw)+v*Math.sin(yaw)),y+h,
        z+scale*(v*Math.cos(yaw)-u*Math.sin(yaw))]
      const camera=offset(id===3?[9,2,1.4]:id===5?[2,2.8,9]:[3,height*.48+1,14])
      const [a,b,c]=camera
      const room=Math.min(...[.25,.5,.75,1].map(t=>y+t*(b-y)-data.height(x+t*(a-x),z+t*(c-z))))
      const score=room<.4?room-50:-Math.abs(data.height(a,c)-y)*.25-(id===6?y:0)
      return {site:s,view:[...camera,x,y+height*.43,z],score}
    }).sort((a,b)=>b.score-a.score)
    const target=candidates[0]
    assert(target,'No '+names[id]+' on seed '+seed)
    const {site:{x,y,z,form},view}=target
    await page.evaluate(({id,view,x,y,z})=>{
      const q=cloudbreakQA,t=q.trip
      if(id){
        t.ship.set(x+24,Math.max(y+45,55),z+18)
        Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
      }else q.jumpTo(x+18,q.bedAt(x+18,z+16)+1,z+16)
      q.frameView(view)
    },{id,view,x,y,z})
    const name='Prospecting · rock '+lithicForms[form].name+' '
    await page.waitForFunction(({x,z,name})=>cloudbreakQA.scene.children.some(m=>{
      if(!m.visible||!m.name.startsWith(name))return false
      const a=m.instanceMatrix.array
      for(let i=0;i<m.count*16;i+=16)if(Math.hypot(a[i+12]-x,a[i+14]-z)<.01)return true
      return false
    }),{x,z,name},{timeout:30000})
    await page.waitForTimeout(2400)
    await page.evaluate(()=>cloudbreakQA.frames(true))
    await page.waitForTimeout(1200)
    const report=await page.evaluate(()=>{
      const q=cloudbreakQA,s=q.state(),a=q.frames(true).sort((a,b)=>a-b)
      return {backend:s.backend,quality:s.quality,scale:s.pixelRatio,frames:a.length,
        fps:1000*a.length/a.reduce((t,n)=>t+n,0),p95:a[Math.floor(.95*a.length)],triangles:s.render.triangles}
    })
    assert(report.frames>0)
    assert.equal(report.quality,quality)
    const file=renderer+'-'+quality+'-'+id+'-'+names[id]
    await page.screenshot({path:WWQA+'/'+file+'.jpg',quality:92,timeout:50000})
    reports.push({id,seed,file,view,x,y,z,...report})
    console.log(file,JSON.stringify(reports.at(-1)))
    writeFileSync(WWQA+'/'+renderer+'-'+quality+'.json',JSON.stringify(reports,null,2))
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}

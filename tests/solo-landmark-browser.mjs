// Isolated Edge profile. Stage one ATV per seeded approach, then use the
// real keyboard and game clock for the entire crossing, brake and return.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {routes} from './landmark-routes.mjs'
import {lithicForms} from '../src/outcrop-data.js'

const {GAME,WWQA,WORLDS}=process.env
assert(GAME&&WWQA,'Set GAME and WWQA for a disposable playthrough')
mkdirSync(WWQA,{recursive:true})
const url=new URL(GAME)
url.searchParams.set('qa','')
url.searchParams.set('renderer',process.argv[2]||process.env.RENDERER||'native')
const selected=WORLDS?.split(',').map(Number)
const browser=await chromium.launch({channel:'msedge'})
const reports=[],errors=[]
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.on('pageerror',error=>{console.error(error.message);errors.push(error.message)})
  page.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text());errors.push(msg.text())}})
  await page.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:25})))
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
  await page.click('#play')
  const shot=name=>page.screenshot({path:join(WWQA,name+'.jpg'),quality:92,timeout:30000})
  for(const {id,seed,arch} of routes){
    if(selected&&!selected.includes(id))continue
    const start=await page.evaluate(({id,seed,arch})=>{
      const q=cloudbreakQA,t=q.trip
      document.querySelector('#run-clock').checked=false
      q.frameView(null)
      if(t.planet!==id){
        q.jumpTo(42,q.sample(42,62),62)
        t.board()
        const random=Math.random
        Math.random=()=>{Math.random=random;return (-seed-id-5)/1e8}
        try{t.travel(id)}finally{Math.random=random}
      }
      t.state.ride=''
      t.state.sea.pilot=-1
      q.setTime(12.6);q.weatherTime(0)
      const {x,z,yaw}=arch,c=Math.cos(yaw),s=Math.sin(yaw)
      const a=x+13*s,b=z+13*c,h=q.sample(a,b)
      q.jumpTo(a,h,b)
      t.state.sea.atvs[0]=id
      q.mount(0);q.syncBay()
      if(!q.roads.move(a,h,b,yaw+Math.PI))throw Error('ATV missing from approach')
      const state=q.state()
      return {planet:t.planet,seed:id?t.state.visit?.seed:state.seed,mode:state.mode,backend:state.backend,quality:state.quality}
    },{id,seed,arch})
    assert.equal(start.planet,id)
    assert.equal(start.seed,seed)
    assert.equal(start.mode,'atv')
    const report={...start,arch,passes:[]}
    reports.push(report)
    const save=()=>writeFileSync(join(WWQA,'solo-arch-routes.json'),JSON.stringify(reports,null,2))
    for(const dir of [1,-1]){
      const name='solo-'+id+'-'+arch.form+(dir>0?'-through':'-return')
      // A fixed roadside camera observes both the vehicle and the rock. It
      // never writes a vehicle transform or changes which keys are pressed.
      const frame=await page.evaluate(({arch,dir})=>{
        const q=cloudbreakQA,{x,z,yaw}=arch,c=Math.cos(yaw),s=Math.sin(yaw)
        const a=x+dir*(13*s+3.5*c),b=z+dir*(13*c-3.5*s)
        const bed=q.bedAt(x,z)
        q.frameView([a,Math.max(bed+3,q.bedAt(a,b)+2),b,x,bed+3.35,z,58])
        return q.state().renderCount
      },{arch,dir})
      const prefix='Prospecting · rock '+arch.form+' '
      const rock=await page.waitForFunction(({arch,prefix,frame})=>{
        const q=cloudbreakQA
        if(q.state().renderCount<frame+20)return false
        for(const m of q.scene.children)if(m.visible&&m.name.startsWith(prefix)){
          const a=m.instanceMatrix.array
          for(let i=0;i<16*m.count;i+=16){
            if(Math.hypot(a[i+12]-arch.x,a[i+14]-arch.z)<.01)
              return {name:m.name,y:a[i+13],scale:Math.hypot(a[i],a[i+2])}
          }
        }
      },{arch,prefix,frame},{timeout:40000})
      const mesh=await rock.jsonValue()
      await rock.dispose()
      const boxes=lithicForms.find(f=>f.name===arch.form).boxes
      const roof=mesh.y+mesh.scale*Math.min(...boxes.filter(b=>Math.abs(b[0])<=b[3]+.02).map(b=>b[1]-b[4]))
      assert(Number.isFinite(roof))
      const key=dir>0?'w':'s',trace=[]
      const pass={name,mesh,roof,trace}
      report.passes.push(pass)
      let throttle=false,captured=false
      const limit=Date.now()+22000
      try{
        while(Date.now()<limit){
          const obs=await page.evaluate(arch=>{
            const q=cloudbreakQA,body=q.roads.active(),o=q.roads.root(),state=q.state()
            if(body?.kind!=='ATV'||state.mode!=='atv'||!o.visible)throw Error('Lost mounted ATV')
            const u=body.x-arch.x,v=body.z-arch.z,c=Math.cos(arch.yaw),s=Math.sin(arch.yaw)
            const p=o.position.clone().setFromMatrixPosition(o.matrixWorld)
            const error=Math.hypot(p.x-body.x,p.z-body.z)
            p.y+=1
            p.project(q.camera)
            return {frame:state.renderCount,x:body.x,y:body.y,z:body.z,speed:body.speed,
              progress:-u*s-v*c,side:u*c-v*s,grounded:body.grounded,error,
              onScreen:Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1}
          },arch)
          trace.push(obs)
          const progress=dir*obs.progress
          if(progress>=11)break
          const gas=dir*obs.speed<(throttle?7:5)
          if(gas!==throttle){
            if(gas)await page.keyboard.down(key)
            else await page.keyboard.up(key)
            throttle=gas
          }
          if(!captured&&progress>=-1.3){
            await shot(name)
            captured=true
          }
          const next=await page.waitForFunction(frame=>cloudbreakQA.state().renderCount>frame,obs.frame,{timeout:5000})
          await next.dispose()
        }
      }finally{
        await page.keyboard.up(key)
        await page.keyboard.down('Space')
        try{await page.waitForFunction(()=>Math.abs(cloudbreakQA.roads.active()?.speed)<.35,null,{timeout:4500})}
        finally{await page.keyboard.up('Space')}
        save()
      }
      const cross=trace.filter(p=>Math.abs(p.progress)<=1.5)
      const first=trace[0],last=trace.at(-1)
      console.log(name,start.backend,first.progress.toFixed(2),last.progress.toFixed(2),'centre samples',cross.length)
      if(!captured||last.progress*dir<11)await shot(name+'-blocked')
      assert.ok(first.progress*dir<=-10&&last.progress*dir>=11,name+' did not cross')
      assert.ok(captured&&cross.some(p=>p.onScreen&&p.grounded&&dir*p.speed>0),name+' no visible crossing')
      assert.ok(cross.every(p=>Math.abs(p.side)<1.6&&p.y+2.1<roof),name+' passage clearance')
      assert.ok(trace.every(p=>p.error<.05&&Number.isFinite(p.progress)),name+' detached ATV')
    }
  }
  assert.ok(reports.length>0)
  assert.deepEqual(errors,[])
}finally{await browser.close()}

// Run one isolated 60 second route. Repeat the camera pass with the same
// viewport and settings against a baseline build for a matched comparison.
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {routeTiming} from './route-timing.mjs'

const label=process.argv[2]||'camera',drive=process.argv.includes('--drive')
const {GAME,WWQA}=process.env
assert(GAME&&WWQA)
mkdirSync(WWQA,{recursive:true})
const viewport={width:1280,height:720}
const browser=await chromium.launch({channel:'msedge'})
try{
  const page=await browser.newPage({viewport,deviceScaleFactor:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:35}))
  })
  await page.addInitScript({content:'window.routeTiming='+routeTiming.toString()})
  await page.goto(GAME+'?qa&renderer=native')
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  await page.evaluate(()=>{
    const q=cloudbreakQA
    q.setTime(11)
    document.querySelector('#run-clock').checked=false
    q.jumpTo(245,q.sample(245,69),69)
    q.mount(0)
    const o=q.atvs[0].root
    o.position.set(245,q.sample(245,69),69)
    o.rotation.y=Math.PI/2
    q.roads?.move(245,o.position.y,69,Math.PI/2)
  })
  await page.waitForTimeout(4400)
  const camera=await page.evaluate(async()=>{
    const q=cloudbreakQA
    if(!q.camera||!q.roads)return 'baseline'
    const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const lens=q.camera.fov,shot=[0,2,5,0,2,0]
    try{
      q.frameView([...shot,38]);await wait()
      const point=q.camera.position.clone().set(0,2,0).project(q.camera)
      const forward=q.camera.getWorldDirection(point.clone())
      const narrow=q.camera.projectionMatrix.clone()
      q.frameView([...shot,80]);await wait()
      if(narrow.equals(q.camera.projectionMatrix))return false
      q.frameView([...shot,38]);await wait()
      return q.roads.view('missing')===false&&Math.hypot(point.x,point.y)<1e-6&&
        forward.z<-.99999&&narrow.equals(q.camera.projectionMatrix)
    }finally{
      q.frameView(null)
      if(q.camera.fov!==lens)throw Error('Camera lens not restored')
    }
  })
  assert(camera,'camera calibration failed')
  const result=await page.evaluate(async drive=>{
    const q=cloudbreakQA
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    const sample=window.routeTiming(),state=q.state(),marks=[]
    // Closed, smooth path around the Home trail. Values are eye, then target.
    const knots=[[250,7,77,245,2,69],[270,14,64,236,3,66],[275,21,40,241,3,56],
      [206,18,39,225,4,70],[218,8,60,245,3,69],[233,5,79,245,2,69],[254,4,73,245,2,69]]
    function view(t){
      const f=t/60*knots.length,i=Math.floor(f),s=f-i
      const point=n=>knots[(i+n+knots.length)%knots.length]
      return point(0).map((b,j)=>{
        const a=point(-1)[j],c=point(1)[j],d=point(2)[j]
        return b+.5*s*((c-a)+s*((2*a-5*b+4*c-d)+s*(3*(b-c)+d-a)))
      })
    }
    const pressed=new Set()
    function key(code,down){
      if(down===pressed.has(code))return
      if(down)pressed.add(code)
      else pressed.delete(code)
      window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    }
    function input(t){
      const phase=t%12
      key('KeyW',phase<4)
      key('KeyD',phase>=1.2&&phase<1.75)
      key('KeyA',phase>=2.4&&phase<3)
      key('Space',phase>=4&&phase<6.5||phase>=10.5)
      key('KeyS',phase>=6.5&&phase<10.5)
    }
    let longTasks=0,longest=0
    const observer=new PerformanceObserver(list=>{
      for(const task of list.getEntries()){longTasks++;longest=Math.max(longest,task.duration)}
    })
    try{
      if(!drive){
        for(let i=0;i<100;i++){q.frameView(view(i*.6));await frame()}
        q.frameView(view(0))
      }
      await frame();await frame()
      observer.observe({entryTypes:['longtask']})
      let last=await frame(),t=0
      const start=last
      while(t<60){
        if(drive)input(t)
        else q.frameView(view(t))
        const now=await frame()
        t=(now-start)/1000
        if(t>.5)sample.frame(now-last,t)
        last=now
        if(t>=marks.length){
          const s=q.state(),d=q.roads?.active()
          marks.push({t,eye:s.camera,at:s.at,speed:s.speed,contacts:d?.contacts,draws:s.render.calls,memory:s.memory})
        }
      }
      const report=sample.report()
      if(!drive&&report.worstAt!=null){q.frameView(view(report.worstAt));await frame();await frame()}
      return {...report,longTasks,longest,marks,seed:state.seed,actual:state.pacing.graphics,
        quality:state.quality,revision:1,drive,duration:t,initial:state.memory,final:q.state().memory}
    }finally{
      observer.disconnect()
      for(const code of pressed)key(code,false)
      if(!drive)q.frameView(null)
    }
  },drive)
  writeFileSync(join(WWQA,label+'.json'),JSON.stringify({...result,viewport,errors}))
  await page.screenshot({path:join(WWQA,label+'.jpg'),quality:88})
  console.log(label,result.actual,result.fps,result.wall,result.gpu)
  assert.equal(result.seed,2841)
  assert.ok(result.duration>=60&&result.wall.count>600&&!result.overflow)
  assert.equal(result.quality,'balanced')
  if(drive)assert.ok(result.marks.some(m=>m.speed>10)&&result.marks.some(m=>m.speed< -2))
  assert.deepEqual(errors,[])
}finally{await browser.close()}

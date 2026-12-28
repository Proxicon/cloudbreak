import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {fields,slot} from '../src/asteroids.js'

const {GAME,WWQA,ORBIT_RENDERER,ORBIT_QUALITY='balanced'}=process.env
assert.ok(GAME&&WWQA,'Set GAME and WWQA for the disposable render run')
await mkdir(WWQA,{recursive:true})
const browser=await chromium.launch({channel:'msedge'})
const b=fields(0)[0].rocks[0]
try{
  for(const renderer of ORBIT_RENDERER?[ORBIT_RENDERER]:['native','compat','webgl']){
    const page=await browser.newPage({viewport:{width:1280,height:720}})
    const errors=[],report=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,210))})
    await page.addInitScript(quality=>localStorage.setItem('gelatin-preferences-v1',
      JSON.stringify({quality,drag:true})),ORBIT_QUALITY)
    await page.goto(GAME+'?qa&renderer='+renderer)
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:150000})
    await page.click('#play')
    for(const pose of ['ignition','distant','approach','landing','cavern']){
      await page.evaluate(({pose,b,slot})=>{
        const q=cloudbreakQA,t=q.trip
        document.querySelector('#run-clock').checked=false
        q.setTime(12)
        const y=b.y+b.r*slot.top
        if(pose==='ignition'){
          t.board()
          Object.assign(t.state,{flight:'cruise',yaw:0,view:0,pitch:0,velocity:390,dock:-1})
          t.ship.set(b.x,y+150,b.z+22000)
        }else if(pose==='cavern'){
          t.key('KeyE')
          q.jumpTo(b.x+b.r*.13,b.y+b.r*slot.bed,b.z,Math.PI/2,.03)
        }else{
          Object.assign(t.state,{flight:'hover',pitch:pose==='distant'?0:-.18,velocity:0})
          t.ship.set(b.x,y+100,b.z+(pose==='distant'?10000:pose==='approach'?1150:0))
          if(pose==='landing')t.key('KeyL')
        }
      },{pose,b,slot})
      if(pose==='ignition')await page.waitForFunction(()=>cloudbreakQA.trip.state.sky.afterburner>.85)
      if(pose==='landing')await page.waitForFunction(()=>cloudbreakQA.trip.state.flight==='park')
      const data=await page.evaluate(async()=>{
        const q=cloudbreakQA,start=q.state().renderCount,time=performance.now()
        // Empty batch bounds once made the compatibility projection shift
        // every rock and crystal by 115 m. Capture the actual draw transform.
        const batches=q.scene.getObjectByName('Orbital mining').children
        const previous=batches.map(o=>o.onBeforeRender)
        let drift=null
        batches.forEach((o,i)=>{o.onBeforeRender=function(...args){
          previous[i].apply(this,args)
          drift=Math.max(drift,Math.hypot(...this.matrixWorld.elements.slice(12,15)))
        }})
        while(q.state().renderCount<start+7)await new Promise(requestAnimationFrame)
        batches.forEach((o,i)=>{o.onBeforeRender=previous[i]})
        const msPerFrame=(performance.now()-time)/(q.state().renderCount-start)
        const {backend,adapter,quality,at,camera}=q.state()
        const shell=q.scene.getObjectByProperty('isPoints',true)
        const stars=[]
        q.scene.traverseVisible(o=>{if(o.isPoints&&o.geometry.attributes.position.count===2700)
          stars.push(o.geometry.boundingSphere?.radius??o.geometry.attributes.position.getY(0))})
        return {backend,adapter,quality,at,camera,fog:q.scene.fog.density,far:q.camera.far,
          stars,boost:q.trip.state.sky.afterburner,hasPoints:!!shell,drift,msPerFrame}
      })
      console.log(renderer,pose,data.backend,data.at,data.fog,data.boost)
      report.push({pose,...data})
      await page.screenshot({path:WWQA+'/'+renderer+'-'+pose+'.jpg',quality:94,timeout:60000})
      await writeFile(WWQA+'/'+renderer+'.json',JSON.stringify({report,errors},null,2))
      assert.equal(data.quality,ORBIT_QUALITY)
      assert.equal(data.backend,{native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'}[renderer])
      if(pose==='cavern'&&renderer!=='native')assert.equal(data.drift,0)
      assert.ok(data.fog<.000025&&data.stars.length>0&&data.stars.every(d=>d<data.far))
    }
    await page.close()
    assert.deepEqual(errors,[])
  }
}finally{await browser.close()}

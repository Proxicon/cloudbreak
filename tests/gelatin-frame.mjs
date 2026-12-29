// Run separately from throughput tests. Observe the actual browser queue.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

const {GAME,WWQA,BROWSER_CHANNEL='msedge'}=process.env
assert(GAME && WWQA,'Set GAME and WWQA to the staged build and an empty evidence directory')
mkdirSync(WWQA,{recursive:true})
const browser=await chromium.launch({channel:BROWSER_CHANNEL})
try{
  for(const renderer of process.argv.length>2?process.argv.slice(2):['native','compat','webgl']){
    const page=await browser.newPage({viewport:{width:1152,height:648}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{
      if(m.type()==='error'||/validation error|invalid command|Gelatin WebGPU unavailable/i.test(m.text()))errors.push(m.text().slice(0,280))
    })
    await page.addInitScript(()=>{
      localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true}))
      if(!window.GPUQueue)return
      const proto=GPUCommandEncoder.prototype
      const render=proto.beginRenderPass,submit=GPUQueue.prototype.submit
      const set=GPUComputePassEncoder.prototype.setPipeline
      window.framesSent=[]
      let sun=0,ocean=0
      proto.beginRenderPass=function(desc){
        if(desc.label==='Cloudbreak sun depth')sun++
        return render.apply(this,arguments)
      }
      GPUComputePassEncoder.prototype.setPipeline=function(pipe){
        if(pipe.label==='WateryJS east')ocean++
        return set.apply(this,arguments)
      }
      GPUQueue.prototype.submit=function(){
        framesSent.push({sun,ocean})
        sun=ocean=0
        return submit.apply(this,arguments)
      }
    })
    await page.goto(GAME+'?qa&renderer='+renderer)
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
    await page.click('#play')
    const actual=await page.evaluate(()=>cloudbreakQA.state().backend)
    assert.equal(actual,({native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'})[renderer])
    const shot=name=>page.screenshot({path:WWQA+'/'+renderer+'-'+name+'.jpg',quality:88})
    await page.evaluate(()=>{
      const q=cloudbreakQA
      q.setTime(12)
      q.jumpTo(48,q.bed(48,40)+1,40,0,-.4)
    })
    await page.keyboard.press('b')
    await page.waitForFunction(()=>cloudbreakQA.state().mode==='build')
    for(const [i,piece] of ['ramp','lookout','lamp'].entries()){
      await page.keyboard.press(String(i+1))
      await page.waitForFunction(i=>{
        const model=cloudbreakQA.scene.getObjectByName('Build preview').children[i]
        return model.visible&&model.children.some(o=>o.isLineSegments&&o.geometry.index.count===8)
      },i)
      await shot(piece)
    }
    await page.keyboard.press('b')
    await page.evaluate(()=>{
      const q=cloudbreakQA
      q.jumpTo(2391,3.2,3535)
      q.frameView([2400,2.2,3547,2450,1,3590])
    })
    for(const preset of ['balanced','low','high','ultra']){
      await page.evaluate(preset=>{
        const quality=document.querySelector('#quality')
        quality.value=preset
        quality.dispatchEvent(new Event('change',{bubbles:true}))
        document.querySelector('#run-clock').checked=preset==='balanced'
      },preset)
      await page.waitForFunction(preset=>cloudbreakQA.state().quality===preset,preset)
      if(renderer==='native')await page.waitForFunction(()=>cloudbreakQA.state().render.ocean>0)
      await page.waitForTimeout(1100)
      const result=await page.evaluate(async()=>{
        const q=cloudbreakQA
        q.frames(true)
        if(window.framesSent)framesSent.length=0
        const from=q.state().renderCount,start=performance.now()
        for(let i=0;i<35;i++)await new Promise(requestAnimationFrame)
        const s=q.state(),times=q.frames(true).sort((a,b)=>a-b)
        const frames=s.renderCount-from
        return {backend:s.backend,preset:s.quality,ocean:s.render.ocean,frames,
          submittedFps:Math.round(1000*frames/(performance.now()-start)),callbackP95:times[Math.floor(times.length*.95)],
          submits:window.framesSent?.length,transforms:window.framesSent?.filter(x=>x.ocean===1).length,
          shadows:window.framesSent?.filter(x=>x.sun===1).length}
      })
      console.log(JSON.stringify(result))
      assert(result.frames>0)
      if(renderer==='native'){
        assert.equal(result.submits,result.frames,'one queue submission per ocean frame')
        assert.equal(result.shadows,preset==='low'?0:result.frames,'moving shadows should refresh even with a stopped sky')
        assert(result.transforms>0,'offshore transform must run')
      }
      await shot(preset+'-shore')
    }
    await page.evaluate(()=>cloudbreakQA.frameView([0,20000,0,0,0,-4000]))
    if(renderer==='native')await page.waitForFunction(()=>cloudbreakQA.state().render.ocean===0)
    await page.waitForTimeout(1400)
    await shot('20km')
    await page.evaluate(()=>cloudbreakQA.frameView([2400,4,3547,2450,1,3590]))
    if(renderer==='native')await page.waitForFunction(()=>cloudbreakQA.state().render.ocean>0)
    await page.waitForTimeout(600)
    await shot('return')
    if(renderer==='native'){
      // Keep the two real submissions in flight until after a paused redraw.
      // The next request must survive the busy queue with the clock stopped.
      await page.evaluate(()=>{
        const proto=GPUQueue.prototype,done=proto.onSubmittedWorkDone
        const wait=new Promise(resolve=>{window.releaseFrames=()=>{proto.onSubmittedWorkDone=done;resolve()}})
        window.held=0
        proto.onSubmittedWorkDone=function(){
          window.held++
          return done.call(this).then(()=>wait)
        }
      })
      await page.waitForFunction(()=>window.held>=2)
      await page.keyboard.press('Escape')
      await page.waitForFunction(()=>cloudbreakQA.state().paused)
      const last=await page.evaluate(()=>{
        document.querySelector('#run-clock').checked=false
        cloudbreakQA.setTime(8)
        return cloudbreakQA.state().renderCount
      })
      await page.waitForTimeout(200)
      assert.equal(await page.evaluate(()=>cloudbreakQA.state().renderCount),last)
      await page.evaluate(()=>window.releaseFrames())
      await page.waitForFunction(n=>cloudbreakQA.state().renderCount>n,last,{timeout:5000})
      assert.equal(await page.evaluate(()=>cloudbreakQA.state().paused),true)
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}

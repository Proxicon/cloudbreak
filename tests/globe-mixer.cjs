const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const p=await browser.newPage({viewport:{width:960,height:480}})
 const qa=f=>p.evaluate(f),wait=ms=>p.waitForTimeout(ms)
 const errors=[]
 p.on('pageerror',e=>errors.push(String(e)))
 await p.addInitScript(()=>{
   // Tap only the output of this game's final compressor in the disposable test page.
   const connect=AudioNode.prototype.connect
   window.samples=[]
   AudioNode.prototype.connect=function(dest,...args){
     if(dest===this.context.destination&&this instanceof DynamicsCompressorNode&&!window.tap){
       const node=this.context.createScriptProcessor(4096,2,1)
       const skip=Math.max(1,Math.floor(this.context.sampleRate/16000))
       window.hz=Math.round(this.context.sampleRate/skip)
       node.onaudioprocess=e=>{
         if(!window.capture)return
         const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.getChannelData(1)
         for(let i=0;i<a.length-skip;i+=skip){
           let v=0
           for(let j=0;j<skip;j++)v+=a[i+j]+b[i+j]
           window.samples.push(Math.round(Math.max(-1,Math.min(1,v/(2*skip)))*32767))
         }
       }
       window.tap=node;connect.call(this,node);connect.call(node,dest)
     }
     return connect.call(this,dest,...args)
   }
 })
 await p.goto(process.env.GAME+'?qa&renderer=webgl')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await p.click('#play');await wait(1600)
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip
   const parts=[0,2,1,1,1,4].map((k,i)=>({k,r:Math.max(0,i-2),x:996,y:-12,z:5700,hp:100,open:false,fill:0}))
   q.habitat.restore(parts)
   t.state.ride='';q.jumpTo(996,-11.8,5700)
 })
 const logs=[]
 async function sample(label){
   await wait(1850)
   await qa(()=>{window.capture=true})
   await wait(2100)
   const value=await qa(()=>{window.capture=false;const q=cloudbreakQA,a=q.audioReport();return {size:window.samples.length,loops:a.loops,theme:a.theme,at:q.state().at,failed:a.failed}})
   console.log(label,value);logs.push(value)
   assert.deepEqual(value.failed,[]);assert.equal(value.loops.length,new Set(value.loops).size)
 }
 await sample('sealed')
 await qa(()=>{const q=cloudbreakQA;const m=q.habitat.save();m.at(-1).open=true;m[0].fill=6;q.habitat.restore(m)})
 await sample('flooded')
 await qa(()=>{const q=cloudbreakQA;q.habitat.restore([]);q.jumpTo(996,-10,5700);const t=q.trip;t.board();t.ship.set(996,22,5700);t.state.flight='hover'})
 await sample('hover')
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.y=21000;t.key('KeyF')})
 await sample('cruise')
 await p.keyboard.press('Escape');await wait(700)
 assert.equal(await qa(()=>cloudbreakQA.audioReport().voices),0)
 await p.click('#resume');await wait(750)
 await qa(()=>{const t=cloudbreakQA.trip;t.travel(6);t.ship.y=100})
 await sample('after travel')
 const {hz,samples}=await qa(()=>({hz:window.hz,samples:window.samples}))
 const n=samples.length*2,b=Buffer.alloc(44+n)
 b.write('RIFF');b.writeUInt32LE(n+36,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(hz,24);b.writeUInt32LE(hz*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40)
 samples.forEach((v,i)=>b.writeInt16LE(v,44+2*i))
 fs.writeFileSync(process.env.WWQA+'/mixer.wav',b)
 assert.ok(samples.length>hz*5&&samples.some(v=>Math.abs(v)>30))
 assert.ok(!logs[0].loops.includes('dive')&&logs[1].loops.includes('dive'))
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

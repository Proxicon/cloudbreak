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

 if(process.env.WEATHER_AUDIO){
   await qa(()=>{const q=cloudbreakQA;q.jumpTo(662,16,-780);q.weatherTime(150);window.capture=true})
   await wait(3100)
   const loops=await qa(()=>cloudbreakQA.audioReport().loops)
   await qa(()=>cloudbreakQA.weatherTime(15.6))
   await wait(6400)
   const result=await qa(()=>{window.capture=false;const a=cloudbreakQA.audioReport()
     return {events:a.events.map(e=>e.key),failed:a.failed}})
   console.log({loops,...result})
   assert.ok(loops.includes('rain'))
   assert.equal(result.events.filter(k=>k==='thunder').length,1)
   assert.deepEqual(result.failed,[])
 }else{
 await qa(()=>{const t=cloudbreakQA.trip;t.board();t.ship.set(2600,215,1300);t.state.pitch=-1.25;t.state.flight='hover';t.state.velocity=0})
 await wait(2000)
 await qa(()=>{window.capture=true;cloudbreakQA.trip.drop()})
 await wait(1060)
 await qa(()=>cloudbreakQA.trip.drop())
 await wait(3800)
 await qa(()=>{window.capture=false})
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(42,18400,-50);t.state.pitch=-.15;t.state.velocity=0;t.key('KeyM');for(let i=0;i<550;i++)t.step(.04,new Set())})
 await wait(900)
 await qa(()=>{window.capture=true})
 await wait(2100)
 await qa(()=>{const t=cloudbreakQA.trip;window.capture=false;t.state.sky.shipBay=false;t.state.flight='hover';t.ship.set(42,3000,1000);t.state.pitch=0})
 await wait(1200)
 const report=await qa(()=>{
   const q=cloudbreakQA,at=q.trip.ship.clone()
   window.capture=true
   q.sound.play('blast','combat',.75,1,at.clone().addScalar(8000),600)
   setTimeout(()=>q.sound.play('blast','combat',.75,1,at.clone().addScalar(147),600),1050)
   setTimeout(()=>q.sound.play('blast','combat',.75,1,at.clone().addScalar(9),600),2200)
   return [q.state().terrain,q.trip.planet,q.audioReport().failed]
 })
 console.log('active planet',report[1],report[2])
 await wait(3800)
 await qa(()=>{window.capture=false})
 assert.deepEqual(report[2],[])
 if(process.env.ICE_AUDIO){
   await qa(()=>{
     const q=cloudbreakQA,t=q.trip
     t.travel(2)
     const z=650
     let x=0
     while(x<8000&&(q.ice.top(x,z)<1||q.bedAt(x,z)>-60))x+=10
     if(x===8000)throw Error('No suitable test site')
     t.ship.set(x,67,z)
     Object.assign(t.state,{ride:'ship',deep:true,dock:-1,flight:'hover',pitch:-1.1})
     q.frameView([x,24,z+39,x,0,z])
   })
   await wait(1500)
   await qa(()=>{window.samples=[];window.capture=true;cloudbreakQA.trip.drop()})
   await wait(6400)
   const result=await qa(()=>{window.capture=false;const q=cloudbreakQA
      return {hit:q.snapshot().expedition.visit.count,events:q.audioReport().events.map(e=>e.key),failed:q.audioReport().failed}})
   console.log(result)
   assert.equal(result.hit,1)
   assert.deepEqual(result.failed,[])
   assert(result.events.includes('debris')&&result.events.includes('blast'))
 }
 }
 const {hz,samples}=await qa(()=>({hz:window.hz,samples:window.samples}))
 const n=samples.length*2,b=Buffer.alloc(44+n)
 b.write('RIFF');b.writeUInt32LE(n+36,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(hz,24);b.writeUInt32LE(hz*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40)
 samples.forEach((v,i)=>b.writeInt16LE(v,44+2*i))
 fs.writeFileSync(process.env.WWQA+(process.env.WEATHER_AUDIO?'/weather.wav':process.env.ICE_AUDIO?'/ice.wav':'/field.wav'),b)
 assert.ok(samples.length>hz*5&&samples.some(v=>Math.abs(v)>30))
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

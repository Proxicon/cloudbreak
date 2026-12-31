// Capture just the game's own canvas and master sound, with no HUD overlays.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const {WWQA,GAME}=process.env
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[]
 try{
 const p=await b.newPage({viewport:{width:1536,height:768},deviceScaleFactor:1})
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'||/validation error|analytic swell/.test(m.text()))errors.push(m.text().slice(0,180))})
 await p.addInitScript(()=>{
   localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'high',drag:true}))
   const connect=AudioNode.prototype.connect
   AudioNode.prototype.connect=function(to,...args){
     if(to===this.context.destination&&!window.mix){
       window.mix=this.context.createMediaStreamDestination()
       connect.call(this,window.mix)
     }
     return connect.call(this,to,...args)
   }
 })
 await p.goto(GAME+'?qa')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:85000})
 await p.click('#play')
 await p.evaluate(()=>{const q=cloudbreakQA;q.reset(2841);q.trip.board();document.querySelector('#run-clock').checked=false})
 for(const [key,view] of [['swell',[0,4.4,5010,100,-20,5130]],['surf',[2400,2.3,3563,2470,1,3610]],['calving',[894,7,942,888,13,1014]]]){
   await p.evaluate(({key,view})=>{
    const q=cloudbreakQA,t=q.trip,rand=Math.random
    if(key==='calving')try{Math.random=()=>.4000552;t.travel(2)}finally{Math.random=rand}
    Object.assign(t.state,{ride:'ship',dock:-1,flight:'hover',velocity:0})
    t.state.sky.shipBay=false
    t.ship.set(view[0]+40,80,view[2]+30)
    q.setTime(11);q.frameView(view)
   },{key,view})
   await p.waitForTimeout(4400)
   const out=await p.evaluate(async key=>{
    const q=cloudbreakQA,canvas=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width-a.width)[0]
    if(!q.state().render.ocean)throw Error('no ocean')
    const stream=canvas.captureStream(30)
    if(window.mix)stream.addTrack(window.mix.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:9800000}),chunks=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
    recorder.start()
    if(key==='calving'){await wait(1400);q.ice.cut(888,1014,50);await wait(6650)}
    else await wait(6900)
    await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop()})
    stream.getVideoTracks()[0].stop()
    const payload=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(chunks))})
    return {key,width:canvas.width,height:canvas.height,audio:stream.getAudioTracks().length,payload}
   },key)
   const {payload,...record}=out
   console.log({...record,bytes:payload.length*.75})
   assert(payload.length>350000)
   fs.writeFileSync(WWQA+'/'+key+'.webm',Buffer.from(payload,'base64'))
 }
 assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

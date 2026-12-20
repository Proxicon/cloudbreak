// Capture only Cloudbreak's own master in an empty profile. Exercise ten real
// mixer starts per family without requiring 50 terrain changes in a test world.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
const out=process.env.WWQA||'planning/phase-7/7.4/evidence'
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 const p=await b.newPage({viewport:{width:860,height:510}}),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'low',drag:true,volume:.55}))
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(to,...args){
   if(to===this.context.destination&&!window.tap){
    const c=this.context,node=c.createScriptProcessor(4096,2,2)
    connect.call(this,node);connect.call(node,c.destination)
    const tap=window.tap={data:[],on:false,rate:c.sampleRate}
    node.onaudioprocess=e=>{
     if(!tap.on)return
     const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.getChannelData(1)
     const mono=new Int16Array(a.length)
     for(let i=0;i<a.length;i++)mono[i]=Math.round(Math.max(-1,Math.min(1,(a[i]+b[i])*.5))*32767)
     tap.data.push(btoa(String.fromCharCode(...new Uint8Array(mono.buffer))))
    }
   }
   return connect.call(this,to,...args)
  }
 })
 try{
  await p.goto(process.env.GAME+'?qa')
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await p.click('#play')
  const keys=['wingorb','railorb','fortorb','titanorb','anchororb']
  await p.evaluate(keys=>cloudbreakQA.sound.warm(keys),keys)
  await p.waitForTimeout(1550)
  for(const key of keys){
   const result=await p.evaluate(async key=>{
    const q=cloudbreakQA,a=window.tap,wait=t=>new Promise(r=>setTimeout(r,t))
    a.on=true
    for(let i=0;i<10;i++){
     q.sound.play(key,'combat',.78,.95+i*.009)
     await wait(820)
    }
    await wait(540);a.on=false
    const {events,peak,failed}=q.audioReport()
    return {data:a.data.splice(0),rate:a.rate,n:events.filter(e=>e.key===key&&e.bus==='combat').length,peak,failed}
   },key)
   const {data,rate,...stats}=result
   console.log(key,stats)
   assert.equal(stats.n,10);assert(stats.peak<=32);assert.deepEqual(stats.failed,[])
   const pcm=Buffer.concat(data.map(s=>Buffer.from(s,'base64'))),h=Buffer.alloc(44)
   assert(pcm.length>rate*10)
   h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16)
   h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28)
   h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40)
   fs.writeFileSync(path.join(out,key+'.wav'),Buffer.concat([h,pcm]))
  }
  assert.deepEqual(errors,[])
 }finally{await b.close()}
})()

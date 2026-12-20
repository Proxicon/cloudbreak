// Cross the atmospheric boundary, visit each score, force a missing cue and check actual browser decodes.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const out=path.resolve(process.env.WWQA||'planning/phase-7/evidence')
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:960,height:600}})
 const ev=(f,v)=>p.evaluate(f,v),until=(f,v)=>p.waitForFunction(f,v,{timeout:90000})
 const errors=[],route=[]
 p.on('pageerror',e=>errors.push(String(e)))
 const url=process.env.GAME||'http://127.0.0.1:4173/index.html'
 const origin=new URL(url).origin
 await p.route('**/*',r=>{
  const u=r.request().url()
  if(u.startsWith(origin+'/')||!u.startsWith('http'))return r.continue()
  errors.push(u);return r.abort()
 })
 const open=async()=>{
  await p.goto(url+'?qa&renderer=webgl')
  await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await p.click('#play')
 }
 const log=async theme=>{
  await until(t=>cloudbreakQA.audioReport().theme===t,theme)
  const {events,...report}=await ev(()=>cloudbreakQA.audioReport())
  console.log(theme,report.peakBytes,report.peak)
  route.push(report)
  assert(report.bytes<=96*1048576&&report.peak<=32)
  assert.deepEqual(report.failed,[])
  if(report.world!==0)assert(!report.loops.some(k=>['rail','river','fortress','factory','pump','spill','sluice'].includes(k)))
 }
 try{
  await open()
  await log('home')
  await ev(()=>{const t=cloudbreakQA.trip;t.key('KeyY');t.state.flight='hover';t.ship.y=1650})
  await log('orbit')
  const themes=['home','ember','frost','lumina','inferno','verdara','ocean']
  for(const n of [1,2,3,4,5,6,0,3,6,0]){
   await ev(n=>{
    const t=cloudbreakQA.trip;t.ship.y=1650;t.state.flight='hover'
    if(!t.menu)t.key('KeyT')
    t.key('Digit'+(n+1))
    if(t.planet!==n)throw Error('wrong planet')
    t.ship.y=115
   },n)
   await log(themes[n])
  }
  const decodes=await ev(async()=>{
    const base='./audio/phase-7/',bank=await (await fetch(base+'bank.json')).json()
    const ctx=new AudioContext({sampleRate:44100}),files=[]
    for(const [key,entry] of Object.entries(bank.cues))for(const f of entry.files){
      const res=await fetch(base+f)
      if(res.headers.get('Content-Type')!=='audio/ogg')throw Error(f)
      const b=await ctx.decodeAudioData(await res.arrayBuffer())
      const channels=[]
      for(let i=0;i<b.numberOfChannels;i++){
        const a=b.getChannelData(i)
        let peak=0,energy=0;for(const x of a){peak=Math.max(peak,Math.abs(x));energy+=x*x}
        if(!(peak>0&&peak<1&&energy>0))throw Error(f+' peak '+peak)
        channels.push({peak,rms:Math.sqrt(energy/a.length),edge:entry.loop?Math.abs(a[0]-a[a.length-1]):0})
      }
      files.push({key,f,channels,duration:b.duration})
    }
    await ctx.close()
    return files
  })
  fs.writeFileSync(path.join(out,'browser-decodes.json'),JSON.stringify(decodes,null,1))
  await p.route('**/menu-0.ogg',r=>r.abort())
  await open();await until(()=>cloudbreakQA.audioReport().failed.includes('menu-0.ogg'))
  await ev(()=>cloudbreakQA.sound.play('menu'))
  await until(()=>cloudbreakQA.audioReport().events.some(e=>e.file.startsWith('click-')&&e.key==='menu'))
  assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'audio-tour.json'),JSON.stringify({route,decodes:decodes.length,errors,missingMenu:'click fallback'},null,1))
  console.log('PASS',decodes.length,'browser decodes, isolated missing menu, ten trips')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

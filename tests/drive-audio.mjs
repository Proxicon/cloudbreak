// Capture game output AFTER the master limiter. A fresh context and a disposable
// server keep the real mix, storage and family world out of this recording.
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {run,firstWorld} from '../dist-server/index.mjs'
import {token,pinHash,store} from '../server/storage.mjs'
import {freshGeology} from '../src/geology.js'

const out=process.env.WWQA,game=process.env.GAME
assert(out&&game,'Point WWQA at an evidence folder and GAME at the staged index URL')
mkdirSync(out,{recursive:true})
const family=process.argv.includes('family')
const fires=process.argv.includes('--fires')
const rocks=process.argv.includes('--rocks')
const obstacles=process.argv.includes('--obstacles')
assert(!(obstacles&&rocks),'Use separate captures for Ember and Home')
// Ember -2001 has two rocks under the +X tyre line near Z = 7 and 9.
const lane={x:167.65,z:-1}
// Start south of these natural Home obstacles, nose pointing along +Z.
const oak={x:-798.79646,z:296.57,cue:'trunkhit',ms:3650}
const birch={x:-733.937405,z:356.44,cue:'sapling',ms:2900} // stop before the next oak
const ledge={x:852.70,z:477,cue:'boulder',ms:3450}
const errors=[],stats=[],graphics=[],packets=[]
const browser=await chromium.launch({channel:'msedge'})
let server,dir
try{
  const page=await browser.newPage({viewport:{width:1000,height:600}})
  page.on('websocket',socket=>socket.on('framereceived',()=>packets.push(performance.now())))
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true}))
    const connect=AudioNode.prototype.connect
    window.audioTap=[]
    window.intervals=[]
    let last=0
    function measure(now){
      if(last&&window.listen)window.intervals.push(now-last)
      last=now
      requestAnimationFrame(measure)
    }
    requestAnimationFrame(measure)
    AudioNode.prototype.connect=function(dest,...args){
      if(dest===this.context.destination&&this instanceof DynamicsCompressorNode){
        const capture=this.context.createScriptProcessor(2048,2,1)
        window.outputRate=this.context.sampleRate
        capture.onaudioprocess=e=>{
          if(!window.listen)return
          const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.getChannelData(1)
          for(let i=0;i<a.length;i++)window.audioTap.push((a[i]+b[i])*.5)
        }
        connect.call(this,capture)
        connect.call(capture,dest)
      }
      return connect.call(this,dest,...args)
    }
  })
  const key=page.keyboard,ev=(fn,arg)=>page.evaluate(fn,arg),wait=ms=>page.waitForTimeout(ms)
  async function capture(label,ms,expected,impact){
    packets.length=0
    await ev(()=>{window.audioTap=[];window.intervals=[];window.listenFrom=performance.now();window.listen=true})
    await page.waitForFunction(duration=>window.audioTap.length>=window.outputRate*duration/1000,ms,
      {polling:45,timeout:20000})
    const data=await ev(keys=>{
      window.listen=false
      const a=window.crewReport?.().audio??cloudbreakQA.audioReport()
      const s=window.audioTap,r=window.outputRate
      let energy=0,peak=0
      const pcm=new Int16Array(s.length)
      for(let i=0;i<s.length;i++){
        energy+=s[i]*s[i];peak=Math.max(peak,Math.abs(s[i]))
        pcm[i]=Math.max(-32767,Math.min(32767,Math.round(s[i]*32767)))
      }
      let raw=''
      const view=new Uint8Array(pcm.buffer)
      for(let j=0;j<view.length;j+=8192)raw+=String.fromCharCode(...view.subarray(j,j+8192))
      return {raw:btoa(raw),intervals:window.intervals,r,rms:Math.sqrt(energy/s.length),peak,events:a.events.map(x=>x.key),
        strikes:a.events.filter(x=>keys.includes(x.key)&&x.time>=window.listenFrom)
          .map(x=>({key:x.key,file:x.file,bus:x.bus,ms:x.time-window.listenFrom})),
        failed:a.failed,loops:a.loops.map(k=>k.split('-').at(-1)),theme:a.theme}
    },obstacles?['trunkhit','boulder','sapling']:['tyrerock'])
    const {raw,r,intervals,...state}=data
    const quantiles=a=>{
      a.sort((a,b)=>a-b)
      return {count:a.length,p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)]}
    }
    const frames=quantiles(intervals)
    const fps=1000*frames.count/intervals.reduce((a,b)=>a+b,0)
    const gaps=quantiles(packets.slice(1).map((t,i)=>t-packets[i]))
    graphics.push({label,fps,frames,gaps})
    const samples=Buffer.from(raw,'base64')
    const wav=Buffer.alloc(44)
    wav.write('RIFF');wav.writeUInt32LE(samples.length+36,4);wav.write('WAVEfmt ',8)
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
    wav.writeUInt32LE(r,24);wav.writeUInt32LE(2*r,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34)
    wav.write('data',36);wav.writeUInt32LE(samples.length,40)
    writeFileSync(join(out,label+'.wav'),Buffer.concat([wav,samples]))
    stats.push({label,...state})
    console.log(label,state.rms.toFixed(4),state.loops.join(' '))
    if(label.endsWith('-music'))assert.ok(state.theme)
    else assert.equal(state.theme,undefined)
    if(obstacles){
      assert.ok(state.strikes.every(x=>x.bus==='vehicles'))
      assert.ok(!state.loops.some(k=>['trunkhit','boulder','sapling'].includes(k)))
      if(impact){
        const hits=state.strikes.filter(x=>x.key===impact)
        if(impact==='boulder'){
          assert.equal(hits.length,3,'each Pangolin axle hits the ledge once')
          assert.equal(new Set(hits.map(hit=>hit.file)).size,2,'alternate boulder takes')
        }else assert.equal(hits.length,1,'one '+impact+' during '+label)
      }
      if(expected==='empty'||expected==='silent')assert.deepEqual(state.strikes,[])
    }
    if(rocks){
      assert.ok(!state.loops.includes('tyrerock'))
      assert.ok(state.strikes.every(x=>x.bus==='vehicles'))
      if(label.startsWith('rocks-'))assert.ok(state.strikes.length,'no tyre impact during '+label)
      if(expected==='empty'||expected==='silent')assert.equal(state.strikes.length,0)
    }
    assert.deepEqual(state.failed,[])
    assert.ok(samples.length>r*ms/1000)
    assert.ok(state.peak<1)
    if(expected==='silent')assert.ok(state.rms<.0001)
    else assert.ok(state.rms>.0001)
    if(expected==='empty')assert.ok(!state.loops.includes('motor'))
    else if(expected&&expected!=='silent'){
      assert.ok(state.events.includes(expected),expected+' missing from '+label)
      if(expected.endsWith('drive')||expected==='quadload')assert.ok(state.loops.includes('motor'))
    }
  }
  if(!family){
    await page.goto(game+'?qa&renderer='+(process.env.RENDERER||'native'))
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
    await page.click('#play')
    await page.waitForFunction(()=>cloudbreakQA.audioReport().state==='running'&&cloudbreakQA.audioReport().loops.length>0)
  }
  if(fires&&!family){
    const state=()=>ev(()=>cloudbreakQA.state())
    await ev(()=>{
      const q=cloudbreakQA
      q.jumpTo(1050,q.sample(1050,625)+.2,625,0,-.32)
      q.setTime(19.6)
    })
    await wait(840);await key.press('1')
    assert.ok(await ev(()=>cloudbreakQA.trip.state.laser))
    const shot=capture('weapon',5100,'firecatch')
    await wait(200)
    await page.mouse.click(500,300)
    await page.waitForFunction(()=>cloudbreakQA.state().fires.active>0,null,{timeout:4800})
      .catch(async e=>{await shot;throw e})
    const burning=await state()
    const b=burning.impacts[0]
    assert.ok(Math.abs(b.end-b.start-3)<1e-6)
    console.log('burn',b.kind,b.grass,b.x,b.z)
    await wait(710)
    await page.screenshot({path:join(out,'shot.jpg')})
    await shot
    await page.waitForFunction(()=>cloudbreakQA.state().fires.active===0)
    assert.ok(stats.at(-1).events.includes('fireout'))
    assert.ok(!stats.at(-1).loops.includes('ground brush'))
    const cooled=await state()
    assert.equal(cooled.fires.active,0)
    assert.ok(cooled.fires.marks>0)
    await page.screenshot({path:join(out,'cooled.jpg')})
    const arc=capture('brush',2700,'firebrush')
    await wait(180)
    await ev(()=>{const q=cloudbreakQA;q.fires.arc(1053,q.bedAt(1053,623),623)})
    await arc
    assert.ok(stats.at(-1).loops.includes('ground brush'))
    await key.press('m');await wait(410);await capture('muted',560,'silent')
    await key.press('m');await wait(390);await capture('resumed',680,'firebrush')
    await key.press('Escape');await wait(310)
    assert.equal(await ev(()=>cloudbreakQA.audioReport().active),false)
    await page.click('#resume')
    await page.waitForFunction(()=>cloudbreakQA.audioReport().active)
    await wait(410)
    const quench=capture('steam',2100,'firequench')
    await wait(160)
    await ev(()=>{const q=cloudbreakQA;q.fires.ice(1050,q.bedAt(1050,624),624)})
    await quench
    await ev(()=>{const q=cloudbreakQA;q.jumpTo(210,q.sample(210,95),95)})
    await wait(640)
    await capture('distant',600,'empty')
    assert.ok(!stats.at(-1).loops.includes('ground brush'))
    await ev(()=>cloudbreakQA.save())
    await page.reload()
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
    assert.equal((await state()).impacts.length,0)
  }else if(!family&&obstacles){
    await ev(()=>{const q=cloudbreakQA;q.jumpTo(210,q.sample(210,95),95)})
    await wait(620)
    assert(await ev(()=>cloudbreakQA.roads.call('Pangolin')))
    await page.waitForFunction(()=>cloudbreakQA.roads.fleet().some(v=>v.kind==='Pangolin'&&v.body))
    assert(await ev(()=>cloudbreakQA.roads.mount('Pangolin')))
    for(const [i,course] of [oak,birch,ledge,oak].entries()){
      if(i===2){
        await key.press('k')
        await ev(()=>cloudbreakQA.sound.set('music',.45))
        await page.waitForFunction(()=>!!cloudbreakQA.audioReport().theme)
      }
      await ev(({x,z})=>cloudbreakQA.roads.move(x,cloudbreakQA.sample(x,z),z,0),course)
      await wait(580)
      await key.down('w')
      try{await capture(course.cue+(i<2?'-chase':'-cab-music'),course.ms,'pangodrive',course.cue)}
      finally{await key.up('w')}
    }
  }else if(!family&&rocks){
    await ev(()=>{
      const q=cloudbreakQA,random=Math.random
      q.trip.board()
      Math.random=()=>{Math.random=random;return .00001995}
      try{q.trip.travel(1)}finally{Math.random=random}
      q.trip.state.ride=''
      q.jumpTo(100,q.sample(100,-225),-225)
    })
    await wait(1250)
    assert.equal(await ev(()=>cloudbreakQA.trip.state.visit.seed),-2001)
    assert(await ev(()=>cloudbreakQA.roads.call('Kudu')))
    await page.waitForFunction(()=>cloudbreakQA.roads.fleet().some(v=>v.kind==='Kudu'&&v.body))
    assert(await ev(()=>cloudbreakQA.roads.mount('Kudu')))
    for(const label of ['rocks-chase','rocks-cab-music']){
      if(label.endsWith('-music')){
        await key.press('k')
        await ev(()=>cloudbreakQA.sound.set('music',.45))
        await page.waitForFunction(()=>!!cloudbreakQA.audioReport().theme)
      }
      await ev(({x,z})=>cloudbreakQA.roads.move(x,cloudbreakQA.sample(x,z),z,0,4),lane)
      await key.down('w')
      try{await capture(label,2850,'kududrive')}finally{await key.up('w')}
      assert.ok((await ev(()=>cloudbreakQA.roads.active().rock))>0)
    }
  }
  if(fires&&!family){
    assert.equal((await ev(()=>cloudbreakQA.state())).fires.ports,0)
  }else if(!family&&(rocks||obstacles)){
    await ev(()=>cloudbreakQA.sound.set('music',0))
    await key.press('m');await wait(400)
    await capture('muted',530,'silent')
    await key.press('m');await wait(320)
    await capture('resumed',640,obstacles?'pangodrive':'kududrive')
    await ev(destination=>{
      const q=cloudbreakQA
      q.jumpTo(100,q.sample(100,-225),-225)
      q.trip.board()
      q.trip.travel(destination)
    },obstacles?1:0)
    await wait(800)
    await capture('travel',1100,'empty')
    await key.press('Escape');await wait(310)
    assert.equal(await ev(()=>cloudbreakQA.audioReport().active),false)
    await page.reload()
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
    await page.click('#play');await wait(800)
    await capture('reload',1100,'empty')
  }else if(!family){
    const cues={Kudu:'kududrive',Springbok:'bokdrive',Pangolin:'pangodrive',ATV:'quadload'}
    for(const [i,kind] of Object.keys(cues).entries()){
      const x=210+i*48,z=95
      await ev(([x,z])=>{const q=cloudbreakQA;q.jumpTo(x,q.sample(x,z),z)},[x,z])
      await wait(620)
      if(kind==='ATV'){
        await ev(([x,z])=>{const q=cloudbreakQA;q.mount(0);q.roads.move(x,q.sample(x,z),z,0)},[x,z])
      }else{
        assert(await ev(k=>cloudbreakQA.roads.call(k),kind),'call '+kind)
        if(!i){
          await page.waitForFunction(()=>cloudbreakQA.roads.state().pending?.stage==='approach'&&cloudbreakQA.roads.state().pending.elapsed>=2.55)
          await capture('bay-lock',1700,'baylink')
        }
        await page.waitForFunction(k=>cloudbreakQA.roads.fleet().some(v=>v.kind===k&&v.body),kind)
        assert(await ev(k=>cloudbreakQA.roads.mount(k),kind))
      }
      await key.down('w')
      await capture(kind+'-load',2170,cues[kind])
      await key.up('w')
      if(!i){
        await ev(()=>cloudbreakQA.roads.view('seat'))
        const toggle=capture('light-switch',860,'roadlight')
        await wait(180);await key.press('l');await toggle
        assert.equal(stats.at(-1).events.filter(k=>k==='roadlight').length,1)
        await ev(()=>{const q=cloudbreakQA,b=q.roads.active();q.roads.move(b.x,b.y+4,b.z,b.yaw,8)})
        await capture('Kudu-landing',2260,'axlehit')
        await ev(()=>cloudbreakQA.roads.view(null))
        await key.press('m');await wait(400)
        await capture('muted',530,'silent')
        await key.press('m');await wait(320)
        await capture('resumed',640,cues[kind])
      }
      await key.down('Space');await wait(900);await key.up('Space')
      await ev(()=>cloudbreakQA.jumpTo(210,cloudbreakQA.sample(210,95),95))
      await capture(kind+'-stop',1140,'empty')
    }
    await ev(()=>cloudbreakQA.relocateFortress(235,95,0))
    await key.down('w');await wait(380)
    await capture('tracks',1570,'trackload')
    await key.up('w')
    await key.down('Space')
    await capture('track-stop',3400,'trackbrake')
    await key.up('Space')
    await ev(()=>cloudbreakQA.sound.set('music',.45))
    await page.waitForFunction(()=>!!cloudbreakQA.audioReport().theme)
    await key.press('Escape');await wait(310)
    assert.equal(await ev(()=>cloudbreakQA.audioReport().active),false)
  }else{
    dir=mkdtempSync(join(tmpdir(),'ford-sound-'))
    const password=token(),port=+(process.env.FAMILY_PORT||4893),origin='http://127.0.0.1:'+port
    const world=firstWorld(),planet=rocks?1:0
    if(rocks)world.planets[1]={id:1,seed:-2001,geology:freshGeology(),changes:[],buildings:[],
      ice:structuredClone(world.planets[0].ice),revision:0}
    const db=store(dir,{admin:await pinHash(password),world});db.close()
    server=await run(dir,port,origin,{dist:'dist'})
    const g=server.game,quality=process.env.FAMILY_QUALITY||'balanced'
    await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||'native')+'&quality='+quality)
    await page.click('#manage');await page.fill('#pass',password);await page.fill('#callsign','Station')
    await page.click('#parent .launch')
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Ready')
    await page.selectOption('#command','create');await page.fill('#callsign','Echo')
    const pin=String(Math.floor(1000+Math.random()*8999))
    await page.fill('#newpin',pin);await page.click('#parent .launch')
    await page.waitForFunction(()=>document.querySelector('#records').textContent.includes('Echo'))
    await page.click('#back');await page.getByRole('button',{name:'Echo',exact:true}).click()
    await page.fill('#pin',pin);await page.click('#join')
    await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fps)
    const settings=await ev(()=>{const {backend,low}=crewReport();return {backend,low}})
    assert.equal(settings.low,quality==='low')
    graphics.push(settings)
    const p=Object.values(g.s.players)[0],other=g.create('Ridge','#99aa88',1)
    g.connect(other.id)
    const locate=(pilot,x,z)=>Object.assign(pilot,{x,y:g.world(planet).floor(x,z),z,vy:0,planet})
    if(rocks){
      p.visits.push(1);other.visits.push(1)
      locate(p,92,-225);locate(other,100,-225)
    }else{locate(p,210,95);locate(other,216,95)}
    let seq=0
    const act=(op,args={})=>g.action(other.id,{op,seq:++seq,epoch:g.s.fleet[other.seat]?.epoch,seat:other.seat,planet,...args})
    await wait(1600)
    const kind=obstacles?'Pangolin':'Kudu',motor=obstacles?'pangodrive':'kududrive'
    act('groundCall',{kind})
    const end=Date.now()+25000
    while(g.s.groundCalls?.[other.id]&&Date.now()<end)await wait(100)
    assert(!g.s.groundCalls?.[other.id],'Kestrel delivery did not finish')
    const v=Object.values(g.s.fleet).find(v=>v.kind===kind)
    assert(v,'remote arrival')
    function lineUp({x,z}=lane){
      Object.assign(v,{x,y:g.world(planet).floor(x,z),z,yaw:Math.PI})
      delete v.road
      g.carry(v)
    }
    if(rocks){lineUp();locate(p,lane.x-7,7);await wait(450)}
    if(obstacles){lineUp(oak);locate(p,oak.x-7,oak.z+12);await wait(650)}
    await capture('remote-empty',1280,'empty')
    await page.screenshot({path:join(out,'arrival.jpg')})
    locate(other,v.x+3,v.z)
    act('board',{target:v.id})
    async function drive(label,ms,impact,expected=motor){
      act('resume')
      const input=setInterval(()=>act('input',{move:1,strafe:0,lift:0,yaw:0,pitch:0}),130)
      try{await capture(label,ms,expected,impact)}finally{clearInterval(input);act('hold')}
    }
    if(obstacles)await drive('trunk-remote',oak.ms,oak.cue)
    else await drive(rocks?'rocks-remote':'remote-drive',rocks?2350:2150)
    if(rocks){assert.ok(v.road.rock>0);lineUp()}
    if(obstacles)lineUp(oak)
    locate(p,v.x+300,v.z)
    await wait(950)
    if(obstacles){
      await drive('trunk-far',3200,undefined,'empty')
      assert.equal(v.road.trunk,1,'distant vehicle hit the tree')
    }else await capture('remote-far',940,'empty')
    locate(p,v.x-5,v.z)
    await wait(990)
    await capture('remote-near',1030,motor)
    await page.waitForFunction(kind=>document.querySelector('#help').textContent.includes(kind),kind)
    await key.press('e')
    await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Passenger'))
    assert.ok(p.seat===v.id)
    await key.press('k')
    await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
    if(obstacles){
      const music=level=>ev(value=>{
        const slider=document.querySelector('#mix-music')
        slider.valueAsNumber=value
        slider.dispatchEvent(new Event('input'))
      },level)
      await music(45)
      await page.waitForFunction(()=>!!crewReport().audio.theme)
      for(const course of [ledge,birch,oak]){
        lineUp(course);await wait(640)
        await drive(course.cue+'-family-cabin-music',course.ms,course.cue)
      }
      await music(0)
    }else await drive(rocks?'rocks-family-cabin':'family-cabin',2320)
    await page.screenshot({path:join(out,'cabin.jpg')})
    await wait(450)
    await key.press('e');await wait(620)
    act('exit')
    await capture('remote-stop',1530,'empty')
    if(fires){
      // The Kudu still belongs to the other pilot. Use the listener's
      // own ground vehicle for the driver-only switch and cabin mix.
      const quad=g.s.fleet[p.id+'-ATV']
      Object.assign(quad,{x:250,y:g.world(0).floor(250,105),z:105,yaw:0,carrier:null})
      locate(p,247,105)
      g.board(p,quad)
      await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('ATV'))
      assert.equal(quad.driver,p.id)
      const light=capture('family-switch',1150,'roadlight')
      await wait(280);await key.press('l');await light
      assert.equal(stats.at(-1).events.filter(k=>k==='roadlight').length,1)
      if(await ev(()=>document.querySelector('canvas').dataset.view!=='cabin'))await key.press('k')
      await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
      await ev(()=>{
        const slider=document.querySelector('#mix-music')
        slider.valueAsNumber=45;slider.dispatchEvent(new Event('input'))
      })
      await page.waitForFunction(()=>!!crewReport().audio.theme)
      const mix=capture('family-fire-music',3100,'firebrush')
      const land=g.world(0)
      await wait(320);land.fires.arc(246,land.floor(246,100),100)
      await mix
      assert.ok(stats.at(-1).loops.includes('ground brush'))
    }
    console.log(await ev(()=>crewReport().backend))
  }
  assert.deepEqual(errors,[])
}finally{
  writeFileSync(join(out,family?'family.json':'solo.json'),JSON.stringify({stats,graphics,errors},null,2))
  await browser.close()
  if(server)await server.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}

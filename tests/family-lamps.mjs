// One renderer, three active disposable pilots. Use FAMILY_BASE to replay the
// same poses and inputs against an earlier checkout without shared lighting.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {pinHash,store,token} from '../server/storage.mjs'

const base=process.env.FAMILY_BASE
const root=resolve(base||'.'),dist=process.env.FAMILY_DIST||join(root,'dist')
const {run,Game,firstWorld}=await import(pathToFileURL(join(root,'dist-server/index.mjs')))
const dir=mkdtempSync(join(tmpdir(),'ford-helmet-')),port=+(process.env.FAMILY_PORT||4313)
const origin='http://127.0.0.1:'+port,device=token(),pin=String(1000+Math.floor(Math.random()*9000))
const backend=process.env.FAMILY_RENDERER||'',quality=process.env.FAMILY_QUALITY||'balanced'
const out=process.env.FAMILY_EVIDENCE
const gameState=new Game(firstWorld())
const ids=[['Observer','#3399dd'],['Scout','#eb6438'],['Ranger','#2fb99e']].map(([name,color],i)=>{
  const p=gameState.create(name,color,i%2)
  if(i){p.x+=i===1?.42:-.42;p.z-=3.5}
  return p.id
})
const db=store(dir,{admin:await pinHash(token()),world:gameState.s})
try{
  db.approve(device,'Temporary')
  db.save(gameState.s,{id:ids[0],pin:await pinHash(pin)})
}finally{db.close()}
let browser,server
const results=[],errors=[]
try{
  server=await run(dir,port,origin,{dist})
  const game=server.game
  const [observer,a,b]=ids.map(id=>game.s.players[id])
  // Extra server pilots avoid consuming two more browser GPU budgets.
  const act=(p,op,data)=>game.action(p.id,{seq:game.active.get(p.id).seq+1,op,...data})
  const arrive=p=>{game.connect(p.id);act(p,'resume')}
  const aim=(p,torch,yaw=0,pitch=-.17)=>act(p,'input',{torch,yaw,pitch,planet:p.planet,move:0,strafe:0,lift:0})
  arrive(a);arrive(b)
  aim(a,false,Math.PI);aim(b,false)
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200))})
  page.on('console',m=>{if(m.type()==='error'&&/GPU validation|shader error|Invalid BindGroup|Invalid CommandBuffer/i.test(m.text()))errors.push(m.text().slice(0,200))})
  await page.goto(origin+'/?qa&renderer='+backend+'&quality='+quality)
  await page.getByRole('button',{name:'Observer',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  // Startup compilation can briefly reduce the adaptive scale. Do not
  // change the preset to reach the target or discard a slower device.
  if(quality!=='low')await page.waitForFunction(()=>crewField().quality>=.999,null,{timeout:15000}).catch(()=>{})
  const snap=async label=>{
    const wall=label==='cave-off'||label==='cave-shared'
    if(!out&&!wall)return
    if(out)mkdirSync(out,{recursive:true})
    const bytes=await page.screenshot({path:out&&join(out,label+'.png'),style:'#hud,#capture,#tags{visibility:hidden!important}'})
    if(wall)return page.evaluate(async bytes=>{
      const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      const ctx=new OffscreenCanvas(60,50).getContext('2d')
      ctx.drawImage(bitmap,610,225,60,50,0,0,60,50)
      const data=ctx.getImageData(0,0,60,50).data
      let sum=0
      for(let i=1;i<data.length;i+=4)sum+=data[i]
      return +(sum/3000).toFixed(2)
    },Uint8Array.from(bytes))
  }
  const wait=async(remote,local)=>{
    await page.waitForFunction(([count,lit])=>{
      const data=crewField().scene.userData
      return data.subBeam.on===lit&&(count===null||data.crewBeams.filter(p=>p.on).length===count)
    },[base?null:remote,local],{timeout:10000})
    assert.deepEqual(errors,[])
  }
  const test=async label=>{
    await page.waitForTimeout(1000)
    const sample=await page.evaluate(duration=>new Promise(done=>{
      const times=[]
      let start,prev
      function step(now){
        start??=now
        if(prev)times.push(now-prev)
        prev=now
        if(now-start<duration){requestAnimationFrame(step);return}
        const {backend,position,fires}=crewReport(),{scene,quality,render,memory}=crewField()
        const {subBeam,crewBeams}=scene.userData
        const canvas=document.querySelector('canvas')
        const geometry=new Set(),buffers=new Set()
        let meshes=0
        scene.traverseVisible(o=>{
          if(!o.isMesh)return
          meshes++
          geometry.add(o.geometry)
        })
        for(const g of geometry){
          for(const attr of Object.values(g.attributes))buffers.add(attr.array.buffer)
          if(g.index)buffers.add(g.index.array.buffer)
        }
        times.sort((a,b)=>a-b)
        const p=q=>+times[Math.ceil(q*times.length)-1].toFixed(2)
        done({backend,quality,size:[canvas.width,canvas.height],position,frames:times.length,fires,
          fps:+(times.length*1000/(now-start)).toFixed(2),median:p(.5),p95:p(.95),max:p(1),
          calls:render?.calls,triangles:render?.triangles,geometries:memory?.geometries,
          sceneMeshes:meshes,sceneGeometry:geometry.size,meshBytes:[...buffers].reduce((n,b)=>n+b.byteLength,0),
          local:subBeam.on,remote:crewBeams?.filter(b=>b.on).map(b=>b.gain)})
      }
      requestAnimationFrame(step)
    }),+(process.env.FAMILY_SAMPLE_MS||3000))
    // Capture one complete frame outside the timing interval, including
    // shadow passes. Earlier builds do not expose renderer counters.
    if(out)sample.draws=await page.evaluate(async()=>{
      const gpu=crewReport().backend==='Gelatin WebGPU'
      const proto=gpu?GPURenderPassEncoder.prototype:WebGL2RenderingContext.prototype
      const keys=gpu?['draw','drawIndexed','drawIndirect','drawIndexedIndirect']:
        ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']
      const saved=keys.map(k=>proto[k])
      let calls=0
      await new Promise(requestAnimationFrame)
      try{
        keys.forEach((k,i)=>{proto[k]=function(...args){calls++;return saved[i].apply(this,args)}})
        await new Promise(requestAnimationFrame)
      }finally{keys.forEach((k,i)=>{proto[k]=saved[i]})}
      return calls
    })
    sample.wallGreen=await snap(label)
    console.log(label,JSON.stringify(sample))
    results.push({label,...sample})
    return sample
  }
  const camera=async view=>{
    await page.keyboard.press('k')
    await page.waitForFunction(v=>document.querySelector('canvas').dataset.view===v,view)
  }
  const verify=async(jets=false)=>{
    if(base)return
    const result=await page.evaluate(()=>{
      const {scene}=crewField(),{subBeam,crewBeams}=scene.userData
      const lenses=[],spots=[],paint=new Set(),ports=[]
      scene.traverseVisible(o=>{
        if(o.name.endsWith(' · lamps')&&o.material.isMeshBasicMaterial){
          // Independent estimate of each lens centre from the visible LED vertices.
          const attr=o.geometry.attributes.position
          for(const side of [-1,1]){
            const v=o.position.clone().setScalar(0)
            let count=0
            for(let i=0;i<attr.count;i++)if(side*attr.getX(i)>0){
              v.x+=attr.getX(i);v.y+=attr.getY(i);v.z+=attr.getZ(i);count++
            }
            lenses.push(v.divideScalar(count).applyMatrix4(o.matrixWorld))
          }
        }
        if(o.name.endsWith(' · enamel'))paint.add(o.material.color.getHexString())
        if(o.name==='Plasma flight pack · shell'){
          const attr=o.geometry.attributes.position
          for(const flame of o.parent.children){
            if(!flame.visible||flame.children[0]?.material?.userData.surface!==22)continue
            // Find the titanium outlet ring in the posed pack, independently
            // of the transform used to place the fire.
            const v=flame.position.clone().setScalar(0)
            let count=0
            for(let i=0;i<attr.count;i++){
              if(Math.abs(attr.getY(i)-.025)>.0001||attr.getX(i)*flame.position.x<=0)continue
              v.x+=attr.getX(i);v.y+=attr.getY(i);v.z+=attr.getZ(i);count++
            }
            ports.push(v.divideScalar(count).applyMatrix4(o.matrixWorld)
              .distanceTo(v.clone().setFromMatrixPosition(flame.matrixWorld)))
          }
        }
        if(o.isSpotLight&&o.intensity>0)spots.push(o.position)
      })
      const emitters=[subBeam,...crewBeams].filter(p=>p.on)
        .flatMap(p=>[-1,1].map(side=>p.origin.clone().addScaledVector(p.offset,side)))
      const error=points=>Math.max(...emitters.map(x=>Math.min(...points.map(y=>x.distanceTo(y)))))
      return {points:lenses.length,paint:[...paint],lensError:error(lenses),spotError:spots.length?error(spots):0,ports}
    })
    console.log('alignment',result)
    assert.equal(result.points,6)
    assert.ok(result.lensError<.008)
    assert.ok(result.spotError<.00001)
    assert.equal(result.paint.length,3)
    if(jets){
      assert.equal(result.ports.length,6)
      assert.ok(result.ports.every(d=>Number.isFinite(d)&&d<.01))
    }
  }
  await test('deck-front')
  await camera('chase')
  await wait(0,false);await test('deck-off')
  // Exercise real moving deck support during the overlapping lamp sample.
  const alpha=game.s.fleet.alpha
  const before=alpha.z
  const drive=setInterval(()=>{
    const prior={...alpha}
    alpha.z-=.06
    game.moveDeck(prior,alpha)
  },50)
  await page.keyboard.press('l')
  aim(a,true,Math.PI);aim(b,true)
  try{
    await wait(2,true)
    await test('deck-on');await verify()
    assert.ok(before-alpha.z>1&&Math.abs(observer.z-alpha.z-34)<.05)
  }finally{clearInterval(drive)}
  await page.keyboard.press('j')
  act(a,'jet');act(b,'jet')
  await test('deck-jet');await verify(true)
  await page.keyboard.press('j')
  act(a,'jet');act(b,'jet')
  await page.keyboard.press('l')
  aim(a,false);aim(b,false)
  await wait(0,false)
  // Cut a dry chamber under a Home hillside, leaving room behind the camera.
  const cells=[]
  for(let x=447;x<453;x++)for(let z=-1078;z<-1060;z++)for(let y=4;y<6;y++)cells.push([x,y,z,-10000])
  game.world(0).append(cells)
  for(const [i,p] of [observer,a,b].entries())Object.assign(p,{x:1800+(i?i===1?-.96:.96:0),y:16,z:i?-4304:-4300,yaw:0,jet:false,vy:0})
  await page.waitForFunction(()=>crewReport().position[0]>1790&&crewReport().cells>0)
  await page.waitForTimeout(1800)
  const dark=await test('cave-off')
  aim(a,true,.08);aim(b,true,-.08)
  await wait(2,false)
  const lit=await test('cave-shared')
  if(!base)assert.ok(lit.wallGreen>dark.wallGreen+10,'Other pilots did not illuminate the rock')
  await page.keyboard.press('l')
  await wait(2,true);await test('cave-on');await verify()
  await page.keyboard.press('j')
  act(a,'jet');act(b,'jet')
  await test('cave-jet');await verify(true)
  await camera('eyes')
  await wait(2,true);await snap('cave-eyes')
  if(!base){
    assert.ok(await page.evaluate(()=>crewField().scene.userData.subBeam.offset.length()>.17))
    aim(a,true,Math.PI,.32);aim(b,false)
    await wait(1,true)
    await page.waitForFunction(()=>crewField().scene.userData.crewBeams[0].direction.y>.29)
    observer.z=-4271
    await page.waitForFunction(()=>{const b=crewField().scene.userData.crewBeams[0];return b.gain>.35&&b.gain<.65})
    observer.z=-4258
    await wait(0,true)
    await page.waitForTimeout(250)
    await snap('cave-far')
    assert.ok(await page.evaluate(()=>{
      let lit=0
      crewField().scene.traverseVisible(o=>{if(o.name.endsWith(' · lamps')&&o.material.isMeshBasicMaterial)lit++})
      return lit===1
    }))
    observer.z=-4300
    await wait(1,true)
    game.disconnect(a.id)
    await wait(0,true)
    arrive(a)
    await page.waitForTimeout(300)
    await wait(0,true)
    aim(a,true)
    await wait(1,true)
    await page.keyboard.press('l')
    await wait(1,false)
    aim(a,false)
    await wait(0,false)
    // Swim towards Bubble. A pilot boarding it must leave no helmet beam
    // behind, and the craft must retain its own wide pair of spotlights.
    const sub=game.s.fleet[a.id+'-Bubble']
    Object.assign(sub,{x:70,y:-20,z:4091,yaw:0,carrier:null,lamps:true})
    for(const [i,p] of [observer,a,b].entries()){
      Object.assign(p,{x:70+(i?i===1?-.9:.9:0),y:-20,z:i?4097:4100,yaw:0,swim:true,jet:false,vy:0})
    }
    aim(a,true,0,-.3)
    await page.waitForFunction(()=>crewReport().position[1]<-18)
    await wait(1,false)
    await page.waitForTimeout(1800)
    await snap('swim-remote')
    game.board(a,sub)
    await wait(0,false)
    await page.keyboard.press('l')
    await wait(0,true)
    await snap('swim-helmet')
    game.board(observer,sub)
    await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Bubble')&&
      crewField().scene.userData.subBeam.offset.length()>1.6)
    await wait(0,true)
    await snap('bubble')
    if(process.env.ROAD_LIGHTS){
      const land=game.world(0)
      Object.assign(land.p.sky,{paused:true,hour:0})
      const quads=[observer,a,b].map((p,i)=>{
        if(p.seat)game.exit(p,game.s.fleet[p.seat],true)
        const car=game.s.fleet[p.id+'-ATV'],x=[250,246,255][i],z=[105,94,91][i]
        Object.assign(car,{x,y:land.floor(x,z),z,yaw:0,carrier:null})
        Object.assign(p,{x,y:car.y,z,swim:false,jet:false,vy:0})
        game.board(p,car)
        return car
      })
      await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('ATV'))
      if(await page.evaluate(()=>document.querySelector('canvas').dataset.view!=='chase'))await camera('chase')
      await page.waitForFunction(()=>{
        const {roadLights:f,subBeam}=crewField().scene.userData
        return !subBeam.on&&f[3]&&f[23]&&(crewReport().backend!=='Gelatin WebGPU'||f[43])
      })
      await test('night-convoy')
      const brake=()=>act(a,'input',{seat:quads[1].id,epoch:quads[1].epoch,planet:0,brake:true,move:0,lift:0,strafe:0,yaw:0})
      const pedal=setInterval(brake,100)
      try{
        await page.waitForFunction(()=>crewField().scene.userData.roadLights[31]===1)
        await snap('night-remote-brake')
      }finally{clearInterval(pedal)}
      // Match the same convoy with six Flame Arc contacts on dry soil.
      // Keep the real server support queries, clock and replication path.
      const hits=[[246,100],[253,99],[249,96],[244,90],[252,90],[257,97]]
      const ignite=()=>{for(const [x,z] of hits)land.fires.arc(x,land.floor(x,z),z)}
      ignite()
      const sustain=setInterval(ignite,3000)
      try{
        await page.waitForFunction(()=>crewReport().fires.active>=4)
        const lit=await test('night-convoy-fire')
        assert.ok(lit.fires.active>=4)
      }finally{clearInterval(sustain)}
      game.disconnect(a.id)
      game.disconnect(b.id)
      await page.keyboard.press('l')
      await page.waitForFunction(()=>crewField().scene.userData.roadLights[18]>0)
      await snap('night-roof-flood')
      await page.waitForTimeout(120)
      await page.keyboard.press('l')
      await page.waitForFunction(()=>crewField().scene.userData.roadLights.every(n=>!n))
      await page.waitForFunction(()=>!crewReport().fires.active)
      await test('night-parked')
    }
  }
  assert.deepEqual(errors,[])
  if(out)writeFileSync(join(out,'timings.json'),JSON.stringify(results,null,2))
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}

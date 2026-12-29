// Run after pnpm run build. FAMILY_RENDERER selects the backend and FAMILY_EVIDENCE saves PNGs.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomInt} from 'node:crypto'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const dir=mkdtempSync(join(tmpdir(),'ford-waterline-'))
const port=+(process.env.FAMILY_PORT||4326),origin='http://127.0.0.1:'+port
const device=token(),pin=String(randomInt(1000,10000)),out=process.env.FAMILY_EVIDENCE
async function seed(){
  const state=firstWorld()
  for(const [id,seed] of [[2,-40005532],[6,-28436]]){
    state.planets[id]={...structuredClone(state.planets[0]),id,seed,hydro:undefined}
  }
  const game=new Game(state),p=game.create('Scout','#6599aa',0)
  const v=game.s.fleet[p.id+'-Kestrel']
  const site={planet:2,x:332,z:1488,y:68,yaw:0}
  Object.assign(v,site,{air:true,spool:1,last:p.id})
  Object.assign(p,site,{seat:v.id,visits:[0,2,6]})
  const db=store(dir,{admin:await pinHash(token()),world:game.s})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  return p.id
}

let server,browser
try{
  const id=await seed()
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const game=server.game,p=game.s.players[id],ship=game.s.fleet[id+'-Kestrel']
  const frost=game.world(2),home=game.world(0),sea=game.world(6)
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  const errors=[],checks=[],wetEdits=new Set()
  let frostEdit
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)})
  page.on('console',m=>{
    if(m.type()==='error'&&/Invalid BindGroup|Invalid CommandBuffer|shader error|GPU validation/i.test(m.text()))
      errors.push(m.text().slice(0,240))
  })
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const f=JSON.parse(payload)
    if(f.error)errors.push(f.error)
    // A missing packet would also leave the old ocean uncut. Require
    // actual wet cells at both edit sites before accepting the picture.
    if(f.planet===2&&!frostEdit)return
    const [x,z]=f.planet===2?frostEdit:[810,860]
    if(f.fluids?.water[0].some(([u,v,bed,h])=>h>0&&bed<0&&Math.hypot(x-u,z-v)<10))wetEdits.add(f.planet)
  }))
  await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||''))
  await page.getByRole('button',{name:'Scout',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  const snap=async label=>{
    const view=await page.evaluate(()=>{const {backend,eye,ray,cells,frame}=crewReport()
      const clouds=crewField().scene.getObjectByName('Regional cloud layers').visible
      return {backend,eye,ray,cells,frame,clouds,fps:document.querySelector('canvas').dataset.fps}})
    console.log(label,view)
    assert.equal(view.clouds,!label.endsWith('-under'),label+' cloud visibility')
    if(!out)return
    mkdirSync(out,{recursive:true})
    await page.screenshot({path:join(out,label+'.png')})
  }
  // The detailed ocean is staged over several frames after travel. A
  // distant grid may cover the same x/z without the nearby cut mask.
  const focus=()=>page.waitForFunction(()=>{
    const [x,,z]=crewReport().position
    let ready=false
    crewField().scene.traverseVisible(o=>{
      if(!o.userData.sea)return
      const p=o.geometry.attributes.position,i=p.count>>1
      if(Math.abs(p.getX(i)-x)<28&&Math.abs(p.getZ(i)-z)<28)ready=true
    })
    return ready
  })
  async function sample(label,x,z,expected='sea'){
    const owners=await page.evaluate(({x,z})=>{
      const sites=[]
      // Probe just off the grid diagonals to miss shared edges.
      for(const u of [-8,0,8])for(const v of [-8,0,8])sites.push({x:Math.round(x)+u+.137,z:Math.round(z)+v+.583,hits:[]})
      crewField().scene.traverseVisible(o=>{
        if(!o.userData.sea&&!['Runoff and trapped pools','Flooded passages'].includes(o.name))return
        const {attributes:{position:p},index,drawRange}=o.geometry
        const end=Math.min(drawRange.start+drawRange.count,index?.count??p.count)
        for(let i=drawRange.start;i<end;i+=3){
          const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2
          const ax=p.getX(a),az=p.getZ(a),bx=p.getX(b)-ax,bz=p.getZ(b)-az,cx=p.getX(c)-ax,cz=p.getZ(c)-az
          const area=bx*cz-bz*cx
          if(!area)continue
          for(const q of sites){
            const u=((q.x-ax)*cz-(q.z-az)*cx)/area,v=(bx*(q.z-az)-bz*(q.x-ax))/area
            if(u<0||v<0||u+v>1)continue
            const h=p.getY(a)*(1-u-v)+p.getY(b)*u+p.getY(c)*v
            if(Math.abs(h-.6)<4)q.hits.push(o.userData.sea?'sea':o.name)
          }
        }
      })
      return sites.map(q=>q.hits.join('+'))
    },{x,z})
    console.log(label,owners)
    checks.push({label,owners,expected})
  }
  async function tilt(pitch){
    await page.evaluate(pitch=>{
      const movementY=Math.round((Math.asin(crewReport().ray[1])-pitch)/.0025)
      document.dispatchEvent(new MouseEvent('mousemove',{movementY}))
    },pitch)
    await page.waitForFunction(pitch=>Math.abs(Math.asin(crewReport().ray[1])-pitch)<.02,pitch)
  }
  async function move(site){
    Object.assign(p,site,{swim:site.y<0,jet:site.y>0,vy:0,yaw:0})
    await page.waitForFunction(({x,y,z})=>{
      const [u,h,v]=crewReport().position
      return Math.hypot(u-x,h-y,v-z)<1
    },site)
    await focus()
    await page.waitForTimeout(800)
  }
  await page.mouse.click(640,360)
  await page.waitForFunction(()=>document.pointerLockElement)
  await page.keyboard.press('k')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
  await focus()
  await tilt(-.78)
  await page.waitForFunction(()=>+document.querySelector('canvas').dataset.fps>0,null,{timeout:60000})
  await snap('frost-before')
  await page.mouse.click(640,360)
  // Track an actual moving crest across frames, not a single flash.
  await page.waitForFunction(()=>{
    let reach=-Infinity
    crewField().scene.traverseVisible(o=>{
      if(o.renderOrder!==3||!o.geometry?.attributes.foamFade)return
      const {position,foamFade}=o.geometry.attributes
      for(let i=0;i<position.count;i++)if(foamFade.getX(i)>.02)reach=Math.max(reach,position.getX(i))
    })
    if(!Number.isFinite(reach))return false
    const samples=window.foamFront??=[]
    if(!samples.length||reach>samples.at(-1)+.03)samples.push(reach)
    return samples.length>=4&&reach-samples[0]>.8
  },null,{timeout:10000}).catch(async error=>{
    console.error('Ice shot',frost.p.ice.cuts.length,'cuts',await page.evaluate(()=>({
      samples:window.foamFront?.length,locked:!!document.pointerLockElement,fps:document.querySelector('canvas').dataset.fps
    })),errors.slice(0,3))
    throw error
  })
  await snap('frost-impact')
  await page.waitForTimeout(800)
  await snap('frost-wave')
  await page.waitForTimeout(2400)
  const [x,z,r]=frost.p.ice.cuts[0]
  console.log({x,z,r,water:frost.local.water.size})
  assert.ok(r>=40)
  assert.equal(frost.local.lid(x,z,true),-Infinity)
  assert.equal(frost.water(x,z),.6)
  assert.equal(frost.local.water.size,0,'opening deep ice must not seed a snow runoff grid')
  await snap('frost-above')
  await sample('frost-above',x,z)
  // This deep-water site has only sea, pack ice and drifting floes.
  assert.equal(await page.evaluate(()=>crewField().scene.getObjectByName('Runoff and trapped pools').visible),false)
  // Separately cut the sea bed. This edit requires a finite pressure
  // column and a real wet packet even on a fresh snow-free save.
  frostEdit=[x,z]
  assert.ok(frost.dig(x,z,12,5))
  for(let i=0;i<100&&!wetEdits.has(2);i++)await page.waitForTimeout(50)
  assert.ok(wetEdits.has(2),'missing Frostfall seabed update')
  game.exit(p,ship)
  await move({planet:2,x,y:-22,z:z+19})
  await tilt(.89)
  await snap('frost-under')
  await sample('frost-under',x,z)

  // A sea-fed gallery with a solid ceiling and air above the waterline.
  const rows=[]
  for(let i=2542;i<2554;i++)for(let k=905;k<933;k++)for(let j=-5;j<3;j++)
    if(4*j<home.terrain.height(i*4+2,k*4+2))rows.push([i,j,k,j<=0?.6:-10000])
  // Preserve a dry, sealed room in the same grid, separated by rock.
  for(let i=2556;i<2564;i++)for(let k=909;k<917;k++)for(let j=-2;j<3;j++)rows.push([i,j,k,-10000])
  home.append(rows)
  await move({planet:0,x:10192,y:-12,z:3672})
  await tilt(.73)
  assert.equal(await page.evaluate(()=>crewReport().cells),rows.length)
  await snap('home-under')
  await sample('home-under',10192,3652)
  const room=home.passage(10192,0,3652)
  assert.ok(room.top===12&&Math.abs(room.water-.6)<.01)
  assert.equal(home.passage(10192,8,3652).water,-10000)
  assert.equal(home.passage(10240,0,3652).water,-10000)
  await sample('home-dry',10240,3652,'')
  await move({planet:0,x:10192,y:6,z:3672})
  await tilt(-.4)
  await snap('home-above')
  await sample('home-above',10192,3652)

  const cutTick=game.s.tick
  assert.ok(sea.dig(810,860,40,26))
  await move({planet:6,x:810,y:50,z:914})
  // The 26 m seabed cut displaces the free surface by more than the
  // four-metre ownership probe. Let the surge pass before sampling the
  // datum. Require real pressure updates and keep all nine probes.
  await page.waitForFunction(cutTick=>{
    const w=crewField().world
    return crewReport().tick>=cutTick+200&&[-8,0,8].every(i=>[-8,0,8].every(j=>{
      const c=w.fluids().lookup(810+i,860+j)
      return c&&c.h>0&&Math.abs(c.bed+c.h-.6)<1.5
    }))
  },cutTick)
  await tilt(-.76)
  await snap('ocean-above')
  await sample('ocean-above',810,860)
  await move({planet:6,x:810,y:-19,z:884})
  await tilt(.72)
  await snap('ocean-under')
  await sample('ocean-under',810,860)
  assert.deepEqual(wetEdits,new Set([2,6]))
  for(const {label,owners,expected} of checks)assert.deepEqual(owners,Array(9).fill(expected),label)
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{force:true,recursive:true})
}

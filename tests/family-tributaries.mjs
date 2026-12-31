// Run after pnpm run build. Use FAMILY_RENDERER and FAMILY_EVIDENCE for captures.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomInt} from 'node:crypto'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const dir=mkdtempSync(join(tmpdir(),'beacon-cut-'))
const port=+(process.env.FAMILY_PORT||4397),origin='http://127.0.0.1:'+port
const device=token(),pin=String(randomInt(1000,10000)),out=process.env.FAMILY_EVIDENCE
const x=1464,z=-2672
async function seed(){
  const game=new Game(firstWorld()),p=game.create('Scout','#6599aa',0)
  const ship=game.s.fleet[p.id+'-Kestrel']
  const site={planet:0,x:x-52,z,y:129,yaw:-Math.PI/2}
  Object.assign(ship,site,{air:true,spool:1,last:p.id})
  Object.assign(p,site,{seat:ship.id})
  const w=game.world(0)
  for(let i=0;i<500;i++)w.step()
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
}
let server,browser
try{
  await seed()
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const w=server.game.world(0)
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error'&&/Invalid BindGroup|Invalid CommandBuffer|shader error|GPU validation/i.test(m.text()))errors.push(m.text().slice(0,240))
  })
  const url=origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||'')+'&quality='+(process.env.FAMILY_QUALITY||'balanced')
  async function enter(){
    await page.goto(url)
    await page.getByRole('button',{name:'Scout',exact:true}).click()
    await page.fill('#pin',pin);await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
    await page.mouse.click(640,360)
    await page.waitForFunction(()=>document.pointerLockElement)
    if(await page.evaluate(()=>document.querySelector('canvas').dataset.view==='chase'))await page.keyboard.press('k')
    await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
    await page.evaluate(()=>{
      const movementY=Math.round((Math.asin(crewReport().ray[1])+.84)/.0025)
      document.dispatchEvent(new MouseEvent('mousemove',{movementY}))
    })
    await page.waitForTimeout(2000)
  }
  async function sample(label){
    const v=await page.evaluate(({x,z})=>{
      const {backend,eye,ray,cells}=crewReport(),fps=document.querySelector('canvas').dataset.fps
      const hits=[]
      crewField().scene.traverseVisible(o=>{
        if(!['Beacon • flowing tributaries','Flooded passages'].includes(o.name)&&!o.userData.flowing)return
        const {attributes:{position:p},index,drawRange}=o.geometry
        const end=Math.min(drawRange.start+drawRange.count,index?.count??p?.count??0)
        for(let j=drawRange.start;j<end;j+=3){
          const a=index?index.getX(j):j,b=index?index.getX(j+1):j+1,c=index?index.getX(j+2):j+2
          const ax=p.getX(a),az=p.getZ(a),bx=p.getX(b)-ax,bz=p.getZ(b)-az,cx=p.getX(c)-ax,cz=p.getZ(c)-az
          const area=bx*cz-bz*cx
          if(!area)continue
          const u=((x-ax)*cz-(z-az)*cx)/area,v=(bx*(z-az)-bz*(x-ax))/area
          if(u>=0&&v>=0&&u+v<=1)hits.push([o.name,p.getY(a)*(1-u-v)+p.getY(b)*u+p.getY(c)*v])
        }
      })
      return {backend,eye,ray,cells,fps,hits}
    },{x:x+1.4,z:z+1.8})
    console.log(label,v)
    if(out){mkdirSync(out,{recursive:true});await page.screenshot({path:join(out,label+'.png')})}
    return v.hits
  }
  await enter()
  const before=await sample('before')
  assert.equal(before.length,1)
  assert.ok(Math.abs(before[0][1]-w.water(x+1.4,z+1.8))<.1)
  const rows=[]
  for(let i=-3;i<4;i++)for(let j=-5;j<5;j++){
    const a=x+4*i,b=z+4*j,h=Math.floor(w.terrain.height(a+2,b+2)/4)
    for(let y=h-8;y<=h;y++)rows.push([a/4,y,b/4,-10000])
  }
  w.append(rows);w.collapse(rows)
  await page.waitForTimeout(4500)
  const inside=await sample('cut')
  assert.equal(inside.length,1)
  assert.equal(inside[0][0],'Flooded passages')
  assert.ok(before[0][1]-inside[0][1]>15)
  await page.waitForTimeout(5000)
  const later=await sample('filling')
  assert.equal(later.length,1)
  assert.ok(later[0][1]>inside[0][1])
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{force:true,recursive:true})
}

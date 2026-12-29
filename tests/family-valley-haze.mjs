// Run against a release build. Use FAMILY_DIST for the comparison build
// and WWQA for captures. Never attach a real pilot or storage directory.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const port=Number(process.env.FAMILY_PORT||4896),origin='http://127.0.0.1:'+port
const renderer=process.env.FAMILY_RENDERER||'native',quality=process.env.FAMILY_QUALITY||'balanced'
const dir=mkdtempSync(join(tmpdir(),'ford-valley-')),out=process.env.WWQA
const device=token(),pin=String(randomInt(1000,10000))
// Look along the former cuts in world space, across the river, its
// banks and the distant canopy, with the pilot well below the cloud deck.
const sites=[
  {name:'Coast',x:1100,z:2740,yaw:1.877},
  {name:'Reservoir',x:200,z:-2120,yaw:-1.264}
]

// Exercise the shared mesh and tree-card function on the GPU without
// depending on the exact location of an animated cloud or a tree trunk.
async function checkMist(page){
  const shader=readFileSync(new URL('../src/meridian.wgsl',import.meta.url),'utf8')
  const helper=shader.match(/fn valleyMist\([\s\S]*?\n\}/)?.[0]
  assert(helper)
  const values=await page.evaluate(async helper=>{
    const device=await (await navigator.gpu.requestAdapter()).requestDevice()
    try{
      const code=`
        struct Frame {flags:vec4f,eye:vec4f,haze:vec4f}
        var<private> f:Frame;
        @group(0) @binding(0) var<storage,read_write> samples:array<f32>;
        ${helper}
        @compute @workgroup_size(1)
        fn check(@builtin(global_invocation_id) index:vec3u){
          let z=select(2800.,-2180.,index.x==1u);
          f.eye=vec4f(0.,169.,z+select(-60.,60.,index.x==1u),0.);
          f.haze.w=.00023;
          let base=1.-exp(-pow(650.*f.haze.w,1.55));
          let i=index.x*5u;
          samples[i]=valleyMist(base,650.,z-.5);
          samples[i+1u]=valleyMist(base,650.,z+.5);
          samples[i+2u]=valleyMist(base,650.,z+select(500.,-500.,index.x==1u));
          f.haze.w=0.;
          samples[i+3u]=valleyMist(0.,650.,z);
          f.haze.w=.00023;
          f.flags.w=2.;
          samples[i+4u]=valleyMist(.02,650.,z);
        }`
      const pipeline=await device.createComputePipelineAsync({layout:'auto',
        compute:{module:device.createShaderModule({code}),entryPoint:'check'}})
      const output=device.createBuffer({size:40,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
      const read=device.createBuffer({size:40,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:[{binding:0,resource:{buffer:output}}]}))
      pass.dispatchWorkgroups(2)
      pass.end()
      encoder.copyBufferToBuffer(output,0,read,0,40)
      device.queue.submit([encoder.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const result=Array.from(new Float32Array(read.getMappedRange()))
      read.unmap()
      return result
    }finally{device.destroy()}
  },helper)
  for(const i of [0,5]){
    assert(Math.abs(values[i]-values[i+1])<.001,'Visible mist step across one metre')
    assert(values[i]>.02&&values[i+2]>values[i],'Retain the distant haze')
    assert.equal(values[i+3],0,'Zero atmosphere')
    assert.equal(values[i+4],Math.fround(.02),'Other planets')
  }
  console.log('Mist samples',JSON.stringify(values))
}
async function seed(){
  const game=new Game(firstWorld())
  Object.assign(game.world(0).p.sky,{hour:12,paused:true,wind:0})
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{
    db.approve(device,'Disposable')
    for(const [i,{name,x,z,yaw}] of sites.entries()){
      const pilot=game.create(name,'#6397aa',i),ship=game.s.fleet[pilot.id+'-Kestrel']
      const pose={planet:0,x,y:169,z,yaw}
      Object.assign(ship,pose,{air:true,spool:1,last:pilot.id})
      Object.assign(pilot,pose,{seat:ship.id})
      db.save(game.s,{id:pilot.id,pin:await pinHash(pin)})
    }
  }finally{db.close()}
}

let server,browser
try{
  await seed()
  if(out)mkdirSync(out,{recursive:true})
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  for(const {name,x,z} of sites){
    const page=await browser.newPage({viewport:{width:1912,height:948},deviceScaleFactor:1})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{
      if(m.type()==='error'&&/GPU validation|shader error|Invalid BindGroup|Invalid CommandBuffer|WebGLProgram/i.test(m.text()))
        errors.push(m.text().slice(0,200))
    })
    await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
    await page.goto(origin+'/?qa&nativePixels&resolution=full&quality='+quality+'&renderer='+renderer)
    await page.getByRole('button',{name,exact:true}).click()
    await page.fill('#pin',pin)
    await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&+document.querySelector('canvas')?.dataset.fps>0,null,{timeout:90000})
    await page.mouse.click(956,474)
    await page.waitForFunction(()=>document.pointerLockElement)
    await page.keyboard.press('k')
    await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
    for(const [pitch,fog,angle] of [[-.16,22,'horizon'],[-.73,76,'bank']]){
      await page.evaluate(({pitch,fog})=>{
        const input=document.querySelector('#fog')
        input.valueAsNumber=fog
        input.dispatchEvent(new Event('input'))
        const movementY=Math.round((Math.asin(crewReport().ray[1])-pitch)/.0025)
        document.dispatchEvent(new MouseEvent('mousemove',{movementY}))
      },{pitch,fog})
      await page.waitForFunction(p=>Math.abs(Math.asin(crewReport().ray[1])-p)<.025,pitch)
      await page.waitForTimeout(1800)
      await page.waitForFunction(()=>+document.querySelector('canvas').dataset.fps>0,null,{timeout:60000})
      const view=await page.evaluate(()=>{
        const {backend,eye,ray,hour}=crewReport(),{preset,pixelRatio}=crewField()
        return {backend,eye,ray,hour,preset,pixelRatio,fps:+document.querySelector('canvas').dataset.fps}
      })
      console.log(name,angle,JSON.stringify(view))
      assert.equal(view.backend,renderer==='native'?'Gelatin WebGPU':'WebGL 2')
      assert.equal(view.preset,quality)
      assert.equal(view.pixelRatio,1)
      assert(Math.hypot(view.eye[0]-x,view.eye[1]-169,view.eye[2]-z)<25)
      assert(view.fps>0)
      if(out)await page.screenshot({path:join(out,[renderer,quality,name,angle].join('-')+'.png'),
        style:'#hud,#capture,#tags{visibility:hidden!important}'})
    }
    if(name==='Coast'&&renderer==='native'&&!process.env.BASELINE)await checkMist(page)
    assert.deepEqual(errors,[])
    await page.context().close()
  }
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}

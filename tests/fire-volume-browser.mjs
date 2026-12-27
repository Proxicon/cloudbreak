// Isolated optical tests. No game data, cached pilots or running server required.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {createServer} from 'vite'

// Dispatch the production WGSL functions against the worked volume case.
async function probe(device,source){
  const module=device.createShaderModule({code:source+`
    @group(0) @binding(14) var<storage,read_write> check:array<f32>;
    @compute @workgroup_size(1) fn optics(){
      let left=fireResponse(-.04,.02);
      let right=fireResponse(.04,.02);
      let sheet=fireSheet(.08,right.x-left.x,right.y,.02);
      check[0]=fireAge(.5);
      check[1]=sheet;
      check[2]=fireAbsorption(1./118.,1.29*sheet,1.);
      let span=fireInterval(.1/5.,.1/5.,.1/4.8,.9);
      check[3]=(span.y-span.x)*10.;
      check[4]=fireAbsorption(.2,2.,0.);
      check[5]=fireSheet(0.,0.,right.y,.02);
      let wall=fireInterval(.1/5.,.1/5.,.1/3.,.9);
      check[6]=max(0.,wall.y-wall.x);
    }`})
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'optics'}})
  const size=28
  const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
  const read=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
  const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass()
  pass.setPipeline(pipeline)
  pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:14,resource:{buffer}}]}))
  pass.dispatchWorkgroups(1)
  pass.end()
  encoder.copyBufferToBuffer(buffer,0,read,0,size)
  device.queue.submit([encoder.finish()])
  await read.mapAsync(GPUMapMode.READ)
  const values=[...new Float32Array(read.getMappedRange())]
  read.unmap();read.destroy();buffer.destroy()
  return values
}

const html=`<body style="margin:0"><link rel="icon" href="data:,"><script type="module">
  import * as T from 'three'
  import {WebGPURenderer} from 'three/webgpu'
  import {createCinema} from '/src/gelatin.js'
  import {createFireVolume} from '/src/fire-volume.ts'
  import meridian from '/src/meridian.wgsl?raw'
  import fire from '/src/fire-volume.wgsl?raw'
  import {seaShaders} from '/vendor/wateryjs/src/offshore/swell-shader.js'
  const mode=location.search.slice(1),modern=mode==='compat'
  const renderer=mode==='native'?await createCinema():modern?new WebGPURenderer({forceWebGL:true}):new T.WebGLRenderer()
  if(modern)await renderer.init()
  renderer.setSize(500,320)
  document.body.append(renderer.domElement)
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,500/320,.1,400000)
  scene.userData.nativeOcean=!!renderer.engine
  camera.position.set(0,1.25,3.4)
  camera.lookAt(0,.7,0)
  const floor=new T.Mesh(new T.BoxGeometry(7,.02,5),new T.MeshBasicMaterial({color:0x2d2d2d}))
  const wall=new T.Mesh(new T.BoxGeometry(.55,1.8,.05),new T.MeshBasicMaterial({color:0x667085}))
  floor.position.y=-.01
  wall.position.set(1.22,.8,.65)
  scene.add(floor,wall)
  const volume=createFireVolume(scene,modern)
  const roots=[-1,0,1].map(i=>({x:i*1.45,y:0,z:0,width:1.2,height:1.85,gain:i<0?.55:1,seed:(i+1)*11+2,dx:i<0?.25:0}))
  window.draw=async(time,low)=>{
    volume.update(time<0?[]:roots,Math.max(0,time),{x:1.4,z:.3},low,false)
    renderer.render(scene,camera)
    if(renderer.engine)await renderer.engine.device.queue.onSubmittedWorkDone()
    await new Promise(requestAnimationFrame)
  }
  window.optics=()=>(${probe.toString()})(renderer.engine.device,[meridian,seaShaders().shade.wgsl,fire].join('\\n'))
</script></body>`

const cacheDir=mkdtempSync(join(tmpdir(),'cloudbreak-fire-'))
const server=await createServer({configFile:false,cacheDir,server:{host:'127.0.0.1',port:0,hmr:false},
  plugins:[{name:'fire-test',configureServer(s){
    s.middlewares.use('/favicon.ico',(_,res)=>{res.writeHead(204);res.end()})
    s.middlewares.use('/fire.html',async(req,res)=>{
      res.setHeader('Content-Type','text/html')
      res.end(await s.transformIndexHtml('/fire.html',html))
    })
  }}]})
const out=process.env.WWQA
if(out)mkdirSync(out,{recursive:true})
let browser
try{
  await server.listen()
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium'),
    args:['--enable-unsafe-swiftshader','--enable-unsafe-webgpu']})
  for(const mode of ['webgl','compat','native']){
    const page=await browser.newPage({viewport:{width:500,height:320}})
    const errors=[]
    page.on('response',r=>{if(!r.ok())errors.push(r.url()+' returned '+r.status())})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.goto(server.resolvedUrls.local[0]+'fire.html?'+mode)
    await page.waitForFunction(()=>!!window.draw)
    if(mode==='native'){
      const values=await page.evaluate(()=>window.optics())
      const expected=[.404609,.447214,.030663,.6,0,.089443,0]
      values.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<(i===2?2e-6:1e-5),i+' gave '+v))
    }
    for(const [label,time] of [['off',-1],['on',1],['moving',1.3],['low',1.3],['cleared',-1]]){
      await page.evaluate(([time,low])=>window.draw(time,low),[time,label==='low'])
      const png=await page.screenshot({path:out?join(out,'volume-'+mode+'-'+label+'.png'):undefined})
      const [flame,hidden,motion]=await page.evaluate(async data=>{
        const image=new Image()
        image.src='data:image/png;base64,'+data
        await image.decode()
        const canvas=document.createElement('canvas')
        canvas.width=image.width;canvas.height=image.height
        const ctx=canvas.getContext('2d')
        ctx.drawImage(image,0,0)
        const current=ctx.getImageData(0,0,canvas.width,canvas.height).data
        const base=window.base??=current,prev=window.prev??current
        let flame=0,hidden=0,motion=0
        for(let y=70;y<215;y++)for(let x=200;x<410;x++){
          const i=(y*canvas.width+x)*4
          if(x<300&&current[i]-base[i]>24)flame++
          if(x<300&&Math.abs(current[i]-prev[i])>24)motion++
          if(x>380&&Math.abs(current[i]-base[i])>14)hidden++
        }
        window.prev=current
        return [flame,hidden,motion]
      },png.toString('base64'))
      assert.equal(hidden,0,mode+' leaked through wall')
      if(time>=0)assert(flame>400,mode+' lost the flame')
      else assert.equal(flame,0)
      if(label==='moving')assert(motion>100,mode+' stopped moving')
    }
    assert.deepEqual(errors,[])
    await page.close()
    console.log(mode,'fire, motion, low detail, occlusion and cleanup passed')
  }
}finally{
  await browser?.close()
  await server.close()
  rmSync(cacheDir,{recursive:true,force:true})
}

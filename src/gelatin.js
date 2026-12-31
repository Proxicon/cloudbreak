import {flightProjection} from './projection'
import {grassSlots,grassSlotSize} from './grass'
// Gelatin owns the canvas, camera projection, sky, HDR frame graph and GPU submission.
// The existing procedural assemblies are retained as CPU geometry and pose data.
import * as T from 'three'
import {WebGpuCinemaRenderer} from '@gelatin/engine/gpu'
import {OrbitCameraController} from '@gelatin/engine/viewer'
import {createScene} from '@gelatin/engine/core'
import {reliefMap,mipTexture} from './relief.js'
import {makeWaterGrain} from '../vendor/wateryjs/src/microstructure.js'
import {createOceanSpectrum} from '../vendor/wateryjs/src/offshore/spectrum.js'
import {createOceanTransform} from '../vendor/wateryjs/src/offshore/transform.js'
import {seaShaders} from '../vendor/wateryjs/src/offshore/swell-shader.js'
import meridian from './meridian.wgsl?raw'
import impostorShader from './impostor.wgsl?raw'
import {firePass} from './fire-pass.js'
import {createRiverPass} from './river-pass.js'
import riverShader from './river-grid.wgsl?raw'
import orbitalShader from './orbital.wgsl?raw'
const wgsl=meridian+'\n'+seaShaders().shade.wgsl+'\n'+orbitalShader

const vertexBuffers=[
  ...[0,1,2].map(shaderLocation=>({arrayStride:12,attributes:[{shaderLocation,format:'float32x3',offset:0}]})),
  {arrayStride:96,stepMode:'instance',attributes:Array.from({length:6},(_,i)=>({shaderLocation:3+i,format:'float32x4',offset:i*16}))},
  {arrayStride:12,attributes:[{shaderLocation:9,format:'float32x3',offset:0}]}
]
const blend={color:{operation:'add',srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'}}
const additive={color:{...blend.color,dstFactor:'one'},alpha:{operation:'add',srcFactor:'zero',dstFactor:'one'}}
export async function createCinema(compiledPass){
  const canvas=document.createElement('canvas')
  const query=new URLSearchParams(location.search)
  const timestampQueries=location.hostname==='127.0.0.1'&&query.has('qa')&&query.has('gpuTimings')
  const engine=new WebGpuCinemaRenderer({powerPreference:'high-performance',msaa:1,ssao:false,ssgi:false,ssr:false,taa:false,shadows:false,pbrTexSize:256,timestampQueries})
  const adapter=await engine.init(canvas)
  await engine.setScene(createScene({preset:'coastal',exposure:1.04,bloomStrength:.06}))
  const device=engine.device,queue=device.queue
  const riverReady=createRiverPass(device,riverShader).catch(error=>{
    console.warn('Using CPU river geometry',error)
    return null
  })
  const camera=new OrbitCameraController()
  const orbitalOffset=340+12*8
  const surfaceOffset=orbitalOffset+4
  const frame=new Float32Array(surfaceOffset+16)
  const uniform=device.createBuffer({size:frame.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  // One immutable destination per swath, shared across tiles, views and shadows.
  // Keep the standard vertex layout for all geometry, including non-grass.
  const grassTargets=device.createBuffer({size:Object.keys(grassSlots).length*grassSlotSize*48,
    usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
  const depth=device.createTexture({size:[1536,1536],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING}).createView()
  const sampler=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'})
  const module=device.createShaderModule({code:wgsl})
  const [compiled,river]=await Promise.all([module.getCompilationInfo(),riverReady])
  const messages=compiled.messages.filter(x=>x.type==='error')
  if(messages.length)throw Error(messages.map(x=>x.lineNum+' '+x.message).join('\n'))
  const shadow=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs_shadow',buffers:vertexBuffers},
    depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less',depthBias:2,depthBiasSlopeScale:1.8}})
  // The same wind and leaf cutout as the visible mesh. Other shadow casters
  // keep their vertex-only pass and require no texture bindings.
  const treeShadow=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs_tree_shadow',buffers:vertexBuffers},
    fragment:{module,entryPoint:'fs_tree_shadow',targets:[]},
    depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less',depthBias:2,depthBiasSlopeScale:1.8}})
  // Only draw the spectral bands at sea. The shared metre-scale crest drives
  // the surface, hull, wake and camera even while the compute passes warm up.
  const calm=device.createTexture({size:[1,1,9],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING}).createView({dimension:'2d-array'})
  const relief=reliefMap(device),grain=mipTexture(device,256,makeWaterGrain(),'WateryJS microstructure')
  const oceanSampler=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat'})
  let spectrum=null,resolution=0,loading=null
  // Supply Open Sea's nine displacement, gradient and foam-history layers
  // directly to the game's existing render pass. No framebuffer copy.
  async function seaState(size){
    if(size===resolution)return
    loading?.abort()
    resolution=size
    spectrum?.sim.dispose()
    spectrum?.texture.destroy()
    spectrum=null
    if(!size)return
    loading=new AbortController()
    const signal=loading.signal
    const texture=device.createTexture({label:'WateryJS Open Sea',size:[size,size,9],
      format:'rgba16float',mipLevelCount:1+Math.log2(size),
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING})
    try{
      const sim=await createOceanTransform(device,createOceanSpectrum({n:size}),texture,{signal})
      if(signal.aborted){sim.dispose();texture.destroy();return}
      spectrum={size,sim,texture,view:texture.createView({dimension:'2d-array'})}
    }catch(e){
      texture.destroy()
      if(!signal.aborted)console.warn('Using analytic swell',e)
    }
  }
  const volume=device.createTexture({size:[128,32,128],dimension:'3d',format:'rgba8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  const cloudView=volume.createView()
  const weatherMap=device.createTexture({size:[64,64],format:'rgba8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  const weatherView=weatherMap.createView()
  let cloudSource,weatherVersion
  const emptyColor=device.createTexture({size:[1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING}).createView()
  const bind=(pipeline,frameOnly=false,color=emptyColor,bed=depth)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:{buffer:uniform}},{binding:11,resource:{buffer:grassTargets}},...(frameOnly?[]:[{binding:1,resource:depth},{binding:2,resource:sampler},
    {binding:3,resource:spectrum?.view??calm},{binding:4,resource:grain},{binding:5,resource:oceanSampler},{binding:6,resource:relief},{binding:7,resource:color},{binding:8,resource:bed},{binding:9,resource:cloudView},{binding:10,resource:weatherView}])]})
  const shadowGroup=bind(shadow,true),lightCam=new T.OrthographicCamera(-100,100,100,-100,1,601)
  // Automatic layouts omit the grass storage buffer in both tree passes.
  const bindTrees=pipeline=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}}]})
  const treeShadowGroup=bindTrees(treeShadow),treeCasters=[],cards=[]
  lightCam.coordinateSystem=T.WebGPUCoordinateSystem; lightCam.updateProjectionMatrix()
  const frustum=new T.Frustum(),vp=new T.Matrix4(),shadowVP=new T.Matrix4()
  const trackBounds=new T.Sphere()
  const tmp=new T.Matrix4(),mat=new T.Matrix4(),target=new T.Vector3(),dir=new T.Vector3(),up=new T.Vector3()
  const solid=[],land=[],sky=[],glass=[],casters=[],lights=[],lines=[],points=[],bolts=[]
  let records=new Float32Array(24*8192),instances,used=0,ratio=1,width=1,height=1,raf,loop,serial=0
  const cache=new Map(),unit=new T.Color(),quad=new T.PlaneGeometry()
  const info={render:{calls:0,triangles:0,river:river?.stats},memory:{geometries:0,textures:1}}
  if(timestampQueries)Object.defineProperty(info.render,'timings',{enumerable:true,get:()=>engine.getTimings()})
  const upload=(prev,typed,index=false,prefix=0)=>{
    const size=(typed.byteLength+3)&~3
    if(!prev||prev.size<size){
      prev?.destroy()
      prev=device.createBuffer({size:Math.max(size,4),usage:GPUBufferUsage.COPY_DST|(index?GPUBufferUsage.INDEX:GPUBufferUsage.VERTEX)})
    }
    if(prefix)queue.writeBuffer(prev,0,typed,0,prefix)
    else if(size>0)queue.writeBuffer(prev,0,size===typed.byteLength?typed:new Uint32Array(typed))
    return prev
  }
  function releaseGeometry({target:g}){
    const entry=cache.get(g)
    if(!entry)return
    g.removeEventListener('dispose',releaseGeometry)
    cache.delete(g)
    entry.river?.dispose()
    entry.buffers.forEach(b=>b.destroy())
  }
  function geometry(g){
    let data=cache.get(g)
    if(!data){data={buffers:[],stamp:[],attrs:[]};cache.set(g,data);g.addEventListener('dispose',releaseGeometry)}
    if(data.frame===serial)return data
    data.frame=serial
    const at=g.attributes
    const capacity=at.position.count,count=g.userData.liveVertices??capacity
    const dynamic=g.userData.liveVertices!==undefined
    const grew=dynamic&&count>(data.used??0)
    data.used=count
    if(at.grassPosition&&!data.grass){
      if(count>grassSlotSize)throw Error('Grass destination exceeds its slot')
      // WGSL arrays of three vec3f fields use a 16-byte stride per field.
      const packed=new Float32Array(count*12)
      for(const [field,a] of [at.grassPosition,at.grassNormal,at.grassColor].entries()){
        for(let i=0;i<count;i++)packed.set(a.array.subarray(i*3,i*3+3),i*12+field*4)
      }
      queue.writeBuffer(grassTargets,g.userData.grassSlot*grassSlotSize*48,packed)
      data.grass=true
    }
    const grid=river&&g.userData.riverGrid
    if(grid)river.stage(g,data,count)
    else if(data.river){
      // A new drop can turn an ordinary grid into a refined waterfall.
      // Repopulate the same three streams with the new CPU attributes.
      data.river.dispose()
      data.river=undefined
      data.attrs.fill(undefined,0,3)
    }
    const list=[at.position,at.normal,at.color,g.index]
    for(let i=grid?3:0;i<4;i++){
      const a=list[i]
      if(i===3&&!a)continue
      if(!grew&&data.attrs[i]===a&&data.stamp[i]===(a?.version??-1)&&
         !(dynamic&&i===3&&g.drawRange.count>data.indexUsed))continue
      let array=a?.array
      if(i!==3){
        if(!a)array=new Float32Array(capacity*3).fill(i===2?1:0)
        else if(a.itemSize!==3||a.isInterleavedBufferAttribute||!(array instanceof Float32Array)){
          array=dynamic?(data.packed??=new Float32Array(capacity*3)):new Float32Array(capacity*3)
          for(let j=0;j<count;j++){array[j*3]=a.getX(j);array[j*3+1]=a.getY(j);array[j*3+2]=a.getZ(j)}
        }
      }else if(!(array instanceof Uint32Array)){
        if(dynamic&&a.version){
          const expanded=data.indices??=new Uint32Array(array.length)
          expanded.set(array.subarray(0,g.drawRange.count))
          array=expanded
        }else array=new Uint32Array(array)
      }
      // Allocations cover capacity, but transfer only initialized data.
      // Static meshes and arbitrary indexed draws retain full uploads.
      const prefix=dynamic?(i===3?(a.version?g.drawRange.count:0):count*3):g.userData.discharge&&i===2&&data.buffers[i]?a.updateRanges[0]?.count:0
      data.buffers[i]=upload(data.buffers[i],array,i===3,prefix)
      if(dynamic&&i===3)data.indexUsed=prefix||array.length
      data.attrs[i]=a; data.stamp[i]=a?.version??-1
      if(a?.updateRanges?.length)a.clearUpdateRanges()
    }
    if(at.uv&&(grew||data.uv!==at.uv||data.uvVersion!==at.uv.version||data.bed!==at.seabed?.version||data.fade!==at.foamFade?.version||data.snow!==at.snowDepth?.version||data.shore!==at.coast?.version)){
      const uv=dynamic?(data.coords??=new Float32Array(capacity*3)):new Float32Array(count*3)
      for(let i=0;i<count;i++){
        if(g.userData.treeSurface){
          // Keep the shared vertex stride. Sign identifies leaves and the
          // magnitude stores the wind weight, including the pinned roots.
          uv[3*i]=at.uv1.getX(i);uv[3*i+1]=at.uv1.getY(i)
          uv[3*i+2]=(1+at.uv.getY(i))*(at.uv.getX(i)>.5?1:-1)
        }else{
          uv[3*i]=at.uv.getX(i);uv[3*i+1]=at.uv.getY(i);uv[3*i+2]=at.seabed?.getX(i)??at.rootHeight?.getX(i)??at.foamFade?.getX(i)??at.snowDepth?.getX(i)??(at.coast?.getX(i)??1)
        }
      }
      data.buffers[4]=upload(data.buffers[4],uv,false,count*3)
      data.bed=at.seabed?.version;data.uv=at.uv;data.uvVersion=at.uv.version;data.shore=at.coast?.version;data.snow=at.snowDepth?.version;data.fade=at.foamFade?.version
    }
    return data
  }
  const textures=new Map()
  const wrap=device.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'})
  const clamp=device.createSampler({magFilter:'linear',minFilter:'linear'})
  const lunarFilter=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat'})
  const treeFilter=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'})
  const white={version:0,image:{width:1,height:1,data:new Uint8Array([255,255,255,255])}}
  const bodyBuffer=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  let planetLight
  function textureEntry(map){
    let entry=textures.get(map)
    const source=map.image
    if(!entry||entry.version!==map.version){
      const mips=map.userData?.treeAtlas||map.userData?.lunarTile||map.userData?.orbitalTile?map.mipmaps:null
      if(!entry||!map.userData?.orbitalField||source.width!==entry.texture.width||source.height!==entry.texture.height){
        entry?.texture.destroy()
        const texture=device.createTexture({size:[source.width,source.height],mipLevelCount:mips?.length??1,format:map.colorSpace===T.SRGBColorSpace?'rgba8unorm-srgb':'rgba8unorm',
          usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT})
        entry={texture,view:texture.createView(),groups:new Map()}
        textures.set(map,entry)
        if(mips||map.userData?.orbitalField)map.addEventListener('dispose',releaseAtlas)
      }
      const {texture}=entry
      if(mips){
        mips.forEach(({data,width,height},mipLevel)=>queue.writeTexture({texture,mipLevel},data,{bytesPerRow:width*4},[width,height]))
      }else if(source.data)queue.writeTexture({texture},source.data,{bytesPerRow:source.width*4},[source.width,map.userData?.uploadRows??source.height])
      else queue.copyExternalImageToTexture({source,flipY:map.flipY},{texture},[source.width,source.height])
      entry.version=map.version
    }
    entry.frame=serial
    return entry
  }
  function orbitGroup(m,pipeline){
    const o=m.userData,s=planetLight
    const entry=textureEntry(m.map)
    const views=[entry.view,treeFilter,textureEntry(o.orbitalRelief).view,
      textureEntry(o.previousAlbedo??m.map).view,textureEntry(o.previousRelief??o.orbitalRelief).view,
      textureEntry(s.sky).view,textureEntry(s.prev).view,textureEntry(s.water).view]
    let cached=entry.groups.get(pipeline)
    if(!cached||views.some((v,i)=>cached.views[i]!==v)){
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(1),
        entries:views.map((resource,binding)=>({binding,resource}))})
      entry.groups.set(pipeline,cached={views,group})
    }
    return cached.group
  }
  function materialGroup(map,pipeline){
    const entry=textureEntry(map)
    if(!entry.groups.has(pipeline))entry.groups.set(pipeline,device.createBindGroup({layout:pipeline.getBindGroupLayout(1),entries:[
      {binding:0,resource:entry.view},{binding:1,resource:map.userData?.treeAtlas?treeFilter:map.userData?.lunarTile?lunarFilter:map.wrapS===T.RepeatWrapping?wrap:clamp}]}))
    return entry.groups.get(pipeline)
  }
  function releaseAtlas({target}){
    target.removeEventListener?.('dispose',releaseAtlas)
    textures.get(target)?.texture.destroy()
    textures.delete(target)
  }
  function draw(pass,group,list,pipeline,variants){
    if(!list.length)return
    pass.setBindGroup(0,group)
    pass.setVertexBuffer(3,instances)
    let last=null,lastMap=null,active=pipeline
    for(const o of list){
      if(variants){
        // Opaque cave walls and river surfaces can use early depth
        // rejection below the altitude that needs horizon clipping.
        const variant=eye.y>260&&o.kind!==24&&o.kind!==17?undefined:variants[o.kind]
        const next=variant?.pipeline??pipeline
        if(active!==next){
          active=next;lastMap=null
          pass.setPipeline(next)
          pass.setBindGroup(0,variant?.group??group)
        }
      }
      if(active&&o.map!==lastMap){
        pass.setBindGroup(1,o.kind===17?orbitGroup(o.material,active):materialGroup(o.map,active));lastMap=o.map
      }
      const buffers=o.geo.buffers
      if(last!==buffers){
        for(let i=0;i<3;i++)pass.setVertexBuffer(i,buffers[i])
        pass.setVertexBuffer(4,buffers[4]??buffers[0])
        if(buffers[3])pass.setIndexBuffer(buffers[3],'uint32')
        last=buffers
      }
      if(buffers[3])pass.drawIndexed(o.size,o.n,o.start,0,o.first)
      else pass.draw(o.size,o.n,o.start,o.first)
    }
  }
  // Both maps are consumed by the custom world draws. Record them in the
  // same Gelatin frame, after current transforms and uniforms are uploaded.
  // The sun map uses our own projection, independent of stock scene shadows.
  let pending,lastEnvironment=-1
  engine.addComputePass({id:'cloudbreak-prepare',stage:'preShadow',
    execute:(encoder,context)=>{
      // Gelatin can decline a frame when the queue is full. Traverse and
      // upload only after its render graph has actually accepted the frame.
      prepare(pending.scene,pending.cam,pending.view)
      if(!api.shadowMap.enabled)return
      const pass=encoder.beginRenderPass({label:'Cloudbreak sun depth',colorAttachments:[],
        timestampWrites:timestampQueries?context.acquireTimestampWrites()??undefined:undefined,
        depthStencilAttachment:{view:depth,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}})
      pass.setPipeline(shadow);draw(pass,shadowGroup,casters)
      if(treeCasters.length){pass.setPipeline(treeShadow);draw(pass,treeShadowGroup,treeCasters,treeShadow)}
      pass.end()
    }})
  if(river)engine.addComputePass({id:'cloudbreak-river',stage:'preOpaque',execute:river.execute})
  engine.addComputePass({id:'cloudbreak-swell',stage:'preOpaque',
    shouldDispatch:()=>!!spectrum,
    execute:encoder=>spectrum.sim.update(api.time,frame[125],frame[125],undefined,encoder)})
  // Compile the custom single-sample HDR passes together. A synchronous
  // pipeline per material can block unrelated canvas uploads and the login
  // compositor behind shader compilation. Register in the original draw order.
  let requested=0,completed=0
  const passes=await Promise.all([solid,land,sky,glass,bolts,lines,points].map(async list=>{
    const transparent=list!==solid&&list!==land&&list!==sky
    // Collection routes only unlit materials (9, foam-faded 10 and discharge 27) here.
    const unlit=list===bolts||list===lines||list===points
    const topology=list===points?'point-list':list===lines?'line-list':'triangle-list'
    const id=list===land?'cloudbreak-land':list===sky?'cloudbreak-sky':list===bolts?'cloudbreak-discharge':transparent?'cloudbreak-'+topology:'cloudbreak-world'
    const mode=list===bolts?additive:transparent?blend:undefined
    const main=unlit?'fs_unlit':list===land?'fs_land':list===sky?'fs_sky':'fs_main'
    const variants=list===solid?{17:'fs_orbital',20:'fs_cave'}:
      list===glass?{5:'fs_falls',15:'fs_flow',17:'fs_orbital',24:'fs_weather'}:{}
    async function compile(entryPoint){
      requested++
      const result=await device.createRenderPipelineAsync({
        label:id+' '+entryPoint,layout:'auto',vertex:{module,entryPoint:'vs_main',buffers:vertexBuffers},
        fragment:{module,entryPoint,targets:[{format:'rgba16float',blend:mode}]},
        primitive:{topology},depthStencil:{format:engine.depthFormat,depthCompare:'greater-equal',depthWriteEnabled:!transparent}})
      compiledPass?.(++completed,requested)
      return result
    }
    const [pipeline,...extra]=await Promise.all([main,...Object.values(variants)].map(compile))
    return {id,pipeline,topology,stage:transparent?'transparent':'postOpaque',
      needsOpaqueColor:list===glass,needsDepth:list===glass,depthWrite:!transparent,blend:mode,
      createResources:()=>{
        const state={group:bind(pipeline,unlit),pipeline,spectrum}
        if(extra.length){
          state.variants=Object.fromEntries(Object.keys(variants).map((kind,i)=>[kind,{pipeline:extra[i]}]))
          const orbit=state.variants[17]
          orbit.group=device.createBindGroup({layout:orbit.pipeline.getBindGroupLayout(0),entries:[
            {binding:0,resource:{buffer:uniform}},{binding:5,resource:oceanSampler},
            {binding:9,resource:cloudView},{binding:10,resource:weatherView},
            {binding:11,resource:{buffer:grassTargets}},{binding:12,resource:{buffer:bodyBuffer}}]})
        }
        return state
      },
      draw:(pass,{resources,opaqueColorView,resolvedDepthView})=>{
        const color=list===glass?opaqueColorView:null,bed=list===glass?resolvedDepthView:null
        if(!unlit&&(resources.spectrum!==spectrum||resources.color!==color||resources.bed!==bed)){
          resources.color=color;resources.bed=bed
          resources.group=bind(resources.pipeline,false,color??emptyColor,bed??depth);resources.spectrum=spectrum
          if(resources.variants)for(const v of Object.values(resources.variants))if(v!==resources.variants[17])v.group=bind(v.pipeline,false,color??emptyColor,bed??depth)
        }
        draw(pass,resources.group,list,resources.pipeline,resources.variants)
      }}
  })).catch(error=>{engine.dispose();throw error})
  for(const pass of passes)engine.addRenderPass(pass)
  // Only distant trees write fragment depth. This pass uses one compact
  // record per visible tree and never duplicates per-vertex card data.
  let cardBuffer
  engine.addRenderPass({id:'cloudbreak-trees',stage:'postOpaque',topology:'triangle-strip',depthWrite:true,
    wgsl:wgsl+'\n'+impostorShader,vertexEntry:'vs_tree_card',fragmentEntry:'fs_tree_card',
    vertexBuffers:[{arrayStride:48,stepMode:'instance',attributes:[0,1,2].map(shaderLocation=>({shaderLocation,format:'float32x4',offset:shaderLocation*16}))}],
    createResources:({pipeline})=>({group:bindTrees(pipeline),pipeline}),
    draw:(pass,{resources})=>{
      for(const mesh of cards){
        const {instanceCount,attributes}=mesh.geometry
        cardBuffer=upload(cardBuffer,attributes.treeSphere.data.array,false,instanceCount*12)
        pass.setBindGroup(0,resources.group)
        pass.setBindGroup(1,materialGroup(mesh.material.userData.treeAtlas,resources.pipeline))
        pass.setVertexBuffer(0,cardBuffer)
        pass.draw(4,instanceCount)
      }
    }})
  const fire=firePass(engine,wgsl,uniform,clamp,blend)
  function size(){
    canvas.style.width=width+'px';canvas.style.height=height+'px'
    const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio))
    if(canvas.width===w&&canvas.height===h)return
    canvas.width=w;canvas.height=h
    engine.resize(canvas.width,canvas.height)
  }
  const cloudTint=new T.Color()
  let sun,eye,rotation
  const collect=o=>{
    if(o.isPointLight&&o.intensity>0){lights.push(o);return}
    if(!(o.isMesh||o.isSprite||o.isLineSegments||o.isPoints)||o.count===0||!o.material)return
    if(o.material.userData?.surface===33){
      if(o.geometry.instanceCount>0){cards.push(o);info.render.triangles+=o.geometry.instanceCount*2}
      return
    }
    // cloudDeck discards every fragment underwater. Skip only that
    // weather layer, leaving the sky, water and moving shadows intact.
    if(api.submerged&&o.material.userData?.surface===24)return
    if(o.renderOrder===-25||o.name==='High graphics canyon haze volume')return
    const g=o.isSprite?quad:o.geometry
    if(!g?.attributes.position?.count)return
    // Culling in the tangent plane can otherwise remove patches that bend into view.
    let shadowOnly=false
    if(o.frustumCulled&&!o.isSprite&&!frustum.intersectsObject(o)&&
       (eye.y<250||(!o.userData.flowing&&o.material.userData?.surface!==1&&o.material.userData?.surface!==13))){
      // An off-screen wing or pilot can still shade the visible landing pad.
      // Keep these out of the colour pass and skip them completely on Low.
      if(!api.shadowMap.enabled||!o.castShadow||!o.material.envMap||
         target.setFromMatrixPosition(o.matrixWorld).distanceToSquared(eye)>10000)return
      shadowOnly=true
    }
    const m=Array.isArray(o.material)?o.material[0]:o.material
    if(!m||!m.visible||m.opacity<.002||!m.colorWrite)return
    const start=g.drawRange.start
    const size=Math.min(g.drawRange.count,(g.index?.count??g.attributes.position.count)-start)
    if(size<(o.isPoints?1:o.isLineSegments?2:3))return
    const count=o.isInstancedMesh?o.count:1, first=used,fade=o.userData.fadeDistance??0
    if((used+count)*24>records.length){const a=new Float32Array(Math.max(records.length*2,(used+count)*24));a.set(records);records=a}
    const c=o.userData.sea?unit:m.color??unit
    const glow=(m.emissive?.getHSL(hsl).l??0)*(m.emissiveIntensity??0)
    const kind=g.userData.discharge?27:g.attributes.foamFade?10:o.isLineSegments||o.isPoints||m.fog===false&&m.isMeshBasicMaterial&&o.renderOrder!==-30?9:o.renderOrder===-30?6:o.userData.sea?4:o.userData.flowing?15:m.userData.surface??(m.isMeshBasicMaterial||o.isSprite?3:0)
    const grass=g.attributes.grassBlend?.array
    const targetOffset=grass?g.userData.grassSlot*grassSlotSize:0
    for(let j=0;j<count;j++){
      let matrix=o.matrixWorld
      if(o.isInstancedMesh){o.getMatrixAt(j,tmp);matrix=mat.multiplyMatrices(o.matrixWorld,tmp)}
      else if(o.isSprite){matrix=mat.makeRotationFromQuaternion(rotation).scale(o.scale).copyPosition(o.matrixWorld)}
      // The vertex shader collapses fully faded foliage to a point.
      // Skip it before packing transforms. Track batches span kilometres,
      // so cull distant boxes individually, retaining nearby shadow casters.
      if(fade||o.userData.trackSpan){
        const e=matrix.elements,dist=(e[12]-eye.x)**2+(e[14]-eye.z)**2
        if(fade&&dist>=fade*fade)continue
        if(o.userData.trackSpan&&dist>64000&&eye.y<250){
          trackBounds.center.set(e[12],e[13],e[14])
          trackBounds.radius=matrix.getMaxScaleOnAxis()
          if(!frustum.intersectsSphere(trackBounds))continue
        }
      }
      const offset=used++*24,a=o.instanceColor?.array
      records.set(matrix.elements,offset)
      records[offset+3]=fade
      // Two unused components of the affine matrix carry the interpolation
      // weight and vertex offset. No extra upload or instance per blade.
      if(grass){records[offset+7]=grass[j];records[offset+11]=targetOffset}
      // The horizon and uncoated chunks have no snow channel. Declare
      // presence per draw so a UV fallback cannot masquerade as snow.
      else if(kind===1&&g.attributes.snowDepth)records[offset+7]=1
      records[offset+16]=c.r*(a?.[3*j]??1)
      records[offset+17]=c.g*(a?.[3*j+1]??1)
      records[offset+18]=c.b*(a?.[3*j+2]??1)
      records[offset+19]=m.opacity
      records[offset+20]=kind;records[offset+21]=(m.roughness??.8)*(m.roughnessMap&&!m.map?-1:1);records[offset+22]=m.metalness??0
      records[offset+23]=glow
      if(kind===17)records[offset+22]=m.userData.orbitalBlend??1
      if(kind===32){records[offset+22]=o.userData.treeFade[j];records[offset+23]=m.userData.treeGlow}
    }
    const n=used-first
    if(!n)return
    const item={kind,material:m,map:m.map??m.roughnessMap??white,geo:geometry(g),n,first,start,size,d:eye.distanceToSquared(target.setFromMatrixPosition(o.matrixWorld)),order:o.renderOrder}
    if(shadowOnly){casters.push(item);return}
    if(kind===27){bolts.push(item);return}
    if(o.isPoints){points.push(item);return}
    if(o.isLineSegments){lines.push(item);return}
    if((kind===17||m.userData?.lunarShell)?m.opacity<1:m.transparent||kind===2||kind===4||kind===5)glass.push(item)
    // Draw solid objects before the expensive rock shading. At higher
    // altitudes the ordinary shader also clips the planet's far side.
    else if(kind===1&&eye.y<=260)land.push(item)
    else if(kind===6)sky.push(item)
    else solid.push(item)
    // Terrain and foliage store coordinates inside their geometry or instance matrices.
    if(o.castShadow){
      const bounds=o.isInstancedMesh?o.boundingSphere:g.boundingSphere
      const distance=bounds?target.copy(bounds.center).applyMatrix4(o.matrixWorld).distanceToSquared(eye):item.d
      if(kind===32)treeCasters.push(item)
      else if(distance<64000||o.userData.trackSpan)casters.push(item)
    }
    info.render.triangles+=size*n/3
  }
  const hsl={},center=new T.Vector3(),axis=new T.Vector3(),pos=new T.Vector3()
  function render(scene,cam){
    if(engine.deviceLost)return false
    scene.userData.riverCompute=!!river
    scene.updateMatrixWorld();cam.updateMatrixWorld()
    eye=cam.position;rotation=cam.quaternion
    cam.getWorldDirection(dir); target.copy(eye).addScaledVector(dir,10);up.set(0,1,0).applyQuaternion(rotation)
    camera.setPose({eye:eye.toArray(),target:target.toArray(),up:up.toArray(),fovDeg:cam.fov,near:cam.near,far:cam.far},{immediate:true})
    const view=camera.getCameraState(cam.aspect,true)
    if(!sun||pending?.scene!==scene)scene.traverse(o=>{if(o.isDirectionalLight&&o.userData.sun)sun=o})
    pending={scene,cam,view}
    if(serial%12===0&&lastEnvironment!==serial){
      lastEnvironment=serial
      const day=daylight()
      engine.setEnvironment({sunDir:axis.copy(sun?.position??up).normalize().toArray(),sunIntensity:day*3,exposure:(day*.75+.23)*(api.submerged?1-.36*Math.min(1,api.depth/80):1)})
    }
    return engine.render(view,api.time)
  }
  function daylight(){return sun?T.MathUtils.clamp((sun.intensity-.45)/2.7,.035,1):.6}
  function prepare(scene,cam,view){
    serial++;used=0;solid.length=glass.length=lines.length=points.length=lights.length=casters.length=bolts.length=0
    cards.length=treeCasters.length=land.length=sky.length=0
    info.render.triangles=0
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    scene.traverseVisible(collect)
    glass.sort((a,b)=>a.order-b.order||b.d-a.d)
    if(used)instances=upload(instances,records,false,used*24)
    // Rebuilt cave walls and crater tiles release buffers on disposal.
    // Age out still-live geometry only when it leaves the active area.
    if(serial%60===0)for(const [g,o] of cache)if(serial-o.frame>90)releaseGeometry({target:g})
    if(serial%60===0)for(const [map,o] of textures)if(serial-o.frame>180)releaseAtlas({target:map})
    const day=daylight()
    axis.copy(sun?.position??up).normalize()
    center.copy(eye).addScaledVector(dir,52)
    lightCam.position.copy(center).addScaledVector(axis,300);lightCam.lookAt(center);lightCam.updateMatrixWorld()
    const atSea=eye.y<6000&&(api.world===6||api.world===2||
      (api.world===0&&(eye.z>(resolution?2690:3020)||Math.abs(eye.x)>8100||eye.z< -7300)))
    seaState(atSea?(api.detail===0?64:api.detail===3?256:128):0)
    const gain=api.world===2||api.world===0&&Math.abs(eye.z)>67000?.65:1
    info.render.ocean=spectrum?.size??0
    frame.set(view.viewProjReversedZ);frame.set(shadowVP.multiplyMatrices(lightCam.projectionMatrix,lightCam.matrixWorldInverse).elements,16)
    frame.set(eye.toArray(),32);frame[35]=api.time
    frame.set(axis.toArray(),36);frame[39]=day
    frame.set((scene.fog?.color??unit).toArray(),40);frame[43]=(scene.fog?.density??0)*(api.world===2?1:.86)
    frame[44]=+api.shadowMap.enabled;frame[45]=api.detail;frame[46]=+api.submerged;frame[47]=api.world
    frame.fill(0,48)
    if(scene.userData.roadLights)frame.set(scene.userData.roadLights,280)
    if(scene.userData.floodlights)frame.set(scene.userData.floodlights,340)
    // During a lunar crossing, the limb must track the tilted Home globe.
    if(scene.userData.surfaceLight)frame.set(scene.userData.surfaceLight,surfaceOffset)
    const globe=scene.userData.orbitalSurface
    planetLight=scene.userData.planetLight
    if(globe?.visible&&planetLight)queue.writeBuffer(bodyBuffer,0,planetLight.params)
    if(globe?.visible)target.copy(eye).sub(globe.position).normalize().toArray(frame,orbitalOffset)
    else frame[orbitalOffset+1]=1
    // The spare component carries the same short cosmetic clock as WebGL.
    // Casting a week-old server time to f32 loses 62.5 ms between values.
    frame[orbitalOffset+3]=scene.userData.riverTime??api.time
    const subject=scene.userData.swimmer
    if(subject){
      subject.helmet.toArray(frame,172);frame[175]=.325
      subject.chest.toArray(frame,176);frame[179]=.41
      subject.paint.toArray(frame,180)
      subject.limbs?.forEach((pt,i)=>pt.toArray(frame,236+4*i))
      const jet=subject.exhaust
      if(jet?.gain){
        jet.ports.forEach(({root,tip},i)=>{
          root.toArray(frame,260+i*8)
          tip.toArray(frame,264+i*8)
        })
        jet.tint.toArray(frame,276);frame[279]=jet.gain
      }
    }
    // Visual projection only. The camera, weapons and flight all use metres.
    frame.set(flightProjection(eye.y),112)
    frame[124]=2/(Math.max(1,canvas.height)*cam.projectionMatrix.elements[5])
    frame[125]=gain
    frame[126]=api.depth??Math.max(0,.6-eye.y)
    frame[127]=scene.userData.hangar??0
    frame[139]=scene.userData.windTime??api.time
    const air=scene.userData.atmosphere
    frame[140]=air?.x??api.time*4
    frame[141]=air?.z??0
    frame[142]=air?.cover??.42
    frame[143]=air?.fog??0
    cloudTint.setHex(air?.tint??0xffffff).toArray(frame,144)
    if(scene.userData.cloudField&&scene.userData.cloudField!==cloudSource){
      cloudSource=scene.userData.cloudField
      queue.writeTexture({texture:volume},cloudSource,{bytesPerRow:512,rowsPerImage:32},[128,32,128])
    }
    frame[147]=scene.userData.cloudSamples??8
    frame[164]=scene.userData.weatherBudget??1
    const chart=scene.userData.weatherChart
    if(chart&&chart.version!==weatherVersion){
      queue.writeTexture({texture:weatherMap},chart.data,{bytesPerRow:256},[64,64])
      weatherVersion=chart.version
    }
    frame.set(scene.userData.cloudDeck??[510,350,4260,3740],184)
    frame.set(scene.userData.cloudRegion??[0,0,1/16384,.38],188)
    scene.userData.discharge?.foot.toArray(frame,192)
    scene.userData.discharge?.channel.toArray(frame,196)
    scene.userData.cloudPulse?.toArray(frame,200)
    scene.userData.precipitationVeil?.toArray(frame,204)

    frame.set([air?.rain??0,air?.snow??0,air?.flash??0,air?.wetness??0],168)
    const beam=scene.userData.subBeam
    if(beam?.on){
      beam.origin.toArray(frame,132);frame[135]=beam.orbital?3:beam.narrow?2:1
      beam.direction.toArray(frame,136)
      beam.offset.toArray(frame,208)
    }
    // The local pair never competes with remote pilots or the eight point
    // lights. Only nearby helmets use the two extra surface-light slots.
    const crew=scene.userData.crewBeams
    for(let i=0;i<2&&crew?.[i]?.on;i++){
      const lamp=crew[i],j=212+12*i
      lamp.origin.toArray(frame,j);frame[j+3]=lamp.gain
      lamp.direction.toArray(frame,j+4)
      lamp.offset.toArray(frame,j+8)
    }
    if(scene.userData.calving)frame.set(scene.userData.calving,128)
    if(scene.userData.downwash)frame.set(scene.userData.downwash,116)
    lights.sort((a,b)=>pos.setFromMatrixPosition(a.matrixWorld).distanceToSquared(eye)-pos.setFromMatrixPosition(b.matrixWorld).distanceToSquared(eye))
    lights.slice(0,8).forEach((l,i)=>{const j=48+i*8;frame.set(pos.setFromMatrixPosition(l.matrixWorld).toArray(),j);frame[j+3]=l.intensity;frame.set(l.color.toArray(),j+4);frame[j+7]=l.distance||100})
    queue.writeBuffer(uniform,0,frame)
    info.memory.textures=textures.size+3;info.render.calls=solid.length+land.length+sky.length+glass.length+points.length+lines.length+bolts.length+cards.length;info.memory.geometries=cache.size+cards.length
    fire.update(scene.userData.fireVolume)
    if(scene.userData.fireVolume?.count){
      info.render.calls++
      info.render.triangles+=12*scene.userData.fireVolume.count
      info.memory.textures++
    }
  }
  function step(time){if(loop){raf=requestAnimationFrame(step);loop(time)}}
  const api={domElement:canvas,info,render,shadowMap:{enabled:true,type:0},time:0,world:0,detail:1,submerged:false,
    adapterInfo:adapter?.adapterInfo??engine.adapter?.info,engine,compileAsync:async()=>{},
    release(){
      if(pending?.scene){
        pending.scene.userData.riverCompute=false
        pending.scene.traverse(o=>o.userData.restoreRiver?.())
      }
      bodyBuffer.destroy()
      fire.release()
      loading?.abort()
      for(const g of cache.keys())releaseGeometry({target:g})
      for(const target of textures.keys())releaseAtlas({target})
      // The engine's recovery cannot reuse custom bind groups that belong
      // to the old device. Stop it before the replacement begins drawing.
      engine.dispose()
    },
    getPixelRatio:()=>ratio,setPixelRatio:r=>{ratio=r;size()},setSize:(w,h)=>{width=w;height=h;size()},
    setAnimationLoop:fn=>{cancelAnimationFrame(raf);loop=fn;if(fn)raf=requestAnimationFrame(step)}}
  return api
}

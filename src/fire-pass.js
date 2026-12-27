import flameShader from './fire-volume.wgsl?raw'

// One instanced draw for the scene. The camera and the terrain projection
// come from Meridian. Only the 3D fuel texture and port buffer are new.
export function firePass(engine,wgsl,uniform,filter,blend){
  const device=engine.device
  let batch,source,texture,ports,group,depth,pipeline,version
  function release(){
    source?.removeEventListener('dispose',release)
    texture?.destroy()
    ports?.destroy()
    batch=source=texture=ports=group=depth=pipeline=version=undefined
  }
  engine.addRenderPass({
    id:'cloudbreak-fire',stage:'transparent',needsDepth:true,depthCompare:'always',
    cullMode:'front',blend,wgsl:wgsl+'\n'+flameShader,vertexEntry:'vs_fire',fragmentEntry:'fs_fire',
    vertexBuffers:[{arrayStride:56,stepMode:'instance',attributes:[0,1,2,3].map(shaderLocation=>
      ({shaderLocation,format:shaderLocation===3?'float32x2':'float32x4',offset:shaderLocation*16}))}],
    createResources:({pipeline})=>({pipeline}),
    draw(pass,{resources,resolvedDepthView}){
      if(!batch?.count||!resolvedDepthView)return
      if(depth!==resolvedDepthView||resources.pipeline!==pipeline){
        depth=resolvedDepthView
        pipeline=resources.pipeline
        group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
          {binding:0,resource:{buffer:uniform}},{binding:8,resource:depth},
          {binding:12,resource:texture.createView()},{binding:13,resource:filter}]})
      }
      pass.setBindGroup(0,group)
      pass.setVertexBuffer(0,ports)
      pass.draw(36,batch.count)
    }
  })
  return {
    update(current){
      if(!current?.count){batch=null;return}
      const {width,height,depth:slices,data}=current.texture.image
      if(source!==current.texture){
        release()
        source=current.texture
        source.addEventListener('dispose',release)
        texture=device.createTexture({label:'Fire fuel',size:[width,height,slices],dimension:'3d',
          format:'rg8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
        ports=device.createBuffer({size:current.records.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST})
      }
      if(version!==source.version){
        version=source.version
        device.queue.writeTexture({texture},data,{bytesPerRow:width*2,rowsPerImage:height},[width,height,slices])
      }
      batch=current
      device.queue.writeBuffer(ports,0,batch.records,0,batch.count*14)
    },
    release
  }
}

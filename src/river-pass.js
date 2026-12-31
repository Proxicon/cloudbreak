// One Gelatin compute pass for visible dirty river patches. GPU buffers are
// owned by the normal geometry cache, including its disposal and ageing.
export async function createRiverPass(device,code){
  const label='Cloudbreak river grid'
  const module=device.createShaderModule({label,code})
  const pipeline=await device.createComputePipelineAsync({label,layout:'auto',compute:{module,entryPoint:'river'}})
  const pending=[]
  let scratch=new Float32Array(),degrees=new Uint8Array(),packed=new Uint32Array()
  const stats={dispatches:0,vertices:0,heightBytes:0,gridBytes:0}
  function allocate(data,g){
    const size=g.userData.riverGrid.byteLength
    const input=(name,bytes)=>device.createBuffer({label:name,size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
    const grid=input('River topology',size*9),heights=input('River heights',size)
    for(let i=0;i<3;i++){
      const previous=data.buffers[i]
      if(previous&&(previous.usage&GPUBufferUsage.STORAGE))continue
      previous?.destroy()
      data.buffers[i]=device.createBuffer({label:['River positions','River normals','River colours'][i],
        size:g.attributes.position.array.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST})
    }
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[grid,heights,...data.buffers.slice(0,3)].map((buffer,binding)=>({binding,resource:{buffer}}))})
    return {grid,heights,group,dispose(){grid.destroy();heights.destroy()}}
  }
  function topology(g,count,state){
    if(scratch.length<count*9){
      scratch=new Float32Array(g.userData.riverGrid.length*9)
      packed=new Uint32Array(scratch.buffer)
      degrees=new Uint8Array(g.userData.riverGrid.length)
    }
    degrees.fill(0,0,count)
    packed.fill(0,0,count*9)
    const p=g.attributes.position.array,bed=g.attributes.seabed.array
    for(let i=0;i<count;i++){
      scratch[i*9]=p[i*3];scratch[i*9+1]=p[i*3+2];scratch[i*9+2]=bed[i]
    }
    // The regular lattice always uses (a,c,b), (b,c,d). For each
    // triangle, rotate its indices so each corner can gather independently.
    const ix=g.index.array
    for(let j=0;j<g.drawRange.count;j+=3){
      const a=ix[j],b=ix[j+1],c=ix[j+2]
      packed[a*9+3+degrees[a]++]=b|(c<<16)
      packed[b*9+3+degrees[b]++]=c|(a<<16)
      packed[c*9+3+degrees[c]++]=a|(b<<16)
    }
    device.queue.writeBuffer(state.grid,0,packed,0,count*9)
    stats.gridBytes+=count*36
  }
  function stage(g,data,count){
    const state=data.river??=allocate(data,g)
    const {position,seabed}=g.attributes
    if(state.version===position.version)return
    if(state.indices!==g.index.version||state.bed!==seabed.version||
       state.drawn!==g.drawRange.count||state.count!==count){
      topology(g,count,state)
      state.indices=g.index.version;state.bed=seabed.version
      state.drawn=g.drawRange.count;state.count=count
    }
    device.queue.writeBuffer(state.heights,0,g.userData.riverGrid,0,count)
    state.version=position.version
    pending.push(state)
    stats.heightBytes+=count*4
    stats.vertices+=count
  }
  function execute(encoder,context){
    if(!pending.length)return
    const pass=encoder.beginComputePass({label,timestampWrites:context?.acquireTimestampWrites?.()??undefined})
    pass.setPipeline(pipeline)
    for(const state of pending){
      pass.setBindGroup(0,state.group)
      pass.dispatchWorkgroups(Math.ceil(state.count/64))
    }
    pass.end()
    stats.dispatches+=pending.length
    pending.length=0
  }
  return {stage,execute,stats}
}

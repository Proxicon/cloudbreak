// Run with node tests/river-gpu.mjs on a WebGPU-capable Edge installation.
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import {chromium} from 'playwright'
registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,ctx)
  }
})
const {waterSurface}=await import('../src/water-surface.ts')
const {cell}=await import('../src/flow.ts')

let bed=0
function river(compute){
  const scene=new T.Scene(),group=new T.Group(),material=new T.MeshStandardMaterial()
  scene.userData.riverCompute=compute
  scene.add(group)
  const surface=waterSurface(group,material)
  surface.init({vertex:(i,j)=>i===0&&j===10?bed:0},true)
  return {scene,surface,meshes:group.children,material}
}
const cpu=river(false),native=river(true),frames=[],expected=[]
const streams=['position','normal','color']
const values=g=>streams.flatMap(name=>Array.from(g.attributes[name].array.subarray(0,3*g.userData.liveVertices)))
let maxError=0
function compare(actual,want,label){
  assert.equal(actual.length,want.length,label)
  for(let i=0;i<want.length;i++){
    const error=Math.abs(actual[i]-want[i])
    if(!(error<=2e-6))assert.fail(`${label} ${streams[Math.floor(i*3/want.length)]} component ${i%(want.length/3)} got ${actual[i]}, expected ${want[i]}`)
    maxError=Math.max(maxError,error)
  }
}
function draw(packet=[]){
  for(const {surface} of [cpu,native]){
    if(packet.length)surface.receive(Float64Array.from(packet))
    surface.draw(0,0)
  }
}
function capture(label,compute=true){
  assert.equal(cpu.meshes.length,2)
  assert.equal(native.meshes.length,2)
  const patches=native.meshes.map(({geometry:g},i)=>{
    const ref=cpu.meshes[i].geometry,count=g.userData.liveVertices,n=g.drawRange.count
    assert.ok(n>0)
    assert.equal(count,ref.userData.liveVertices)
    assert.deepEqual(g.index.array.subarray(0,n),ref.index.array.subarray(0,ref.drawRange.count))
    assert.equal(!!g.userData.riverGrid,compute,label)
    assert.ok(!ref.userData.riverGrid)
    if(!compute)return compare(values(g),values(ref),label)
    const {position,seabed}=g.attributes
    return {id:g.uuid,count,bytes:position.array.byteLength,capacity:g.userData.riverGrid.length,
      heights:Array.from(g.userData.riverGrid.subarray(0,count)),
      position:{array:Array.from(position.array.subarray(0,3*count)),version:position.version},
      seabed:{array:Array.from(seabed.array.subarray(0,count)),version:seabed.version},
      index:{array:Array.from(g.index.array.subarray(0,n)),version:g.index.version}}
  })
  if(compute){
    frames.push({label,patches})
    expected.push(cpu.meshes.map(m=>values(m.geometry)))
  }
}

// Two patches share the edited seam. Leave a hole and an isolated wet cell.
const packet=[]
for(let z=24;z<=60;z+=4)for(let x=-8;x<=32;x+=4){
  if(x!==12||z!==36)packet.push(cell(x,z),1+x*.01+z*.006+.1*Math.sin(x+z))
}
packet.push(cell(52,68),1.25)
draw(packet)
capture('sparse')
draw()
capture('unchanged')
draw([cell(0,40),1.83])
capture('heights')
bed=-.45
for(const {surface} of [cpu,native])surface.edit(0,40,4)
draw()
capture('cut')
draw([cell(52,68),0])
capture('retreat')
const regular=native.meshes.map(m=>m.geometry.userData.liveVertices)
draw([cell(0,40),10])
capture('plunge',false)
native.meshes.forEach((m,i)=>assert.ok(m.geometry.userData.liveVertices>regular[i]))
draw([cell(0,40),1.53])
capture('flattened')
native.scene.userData.riverCompute=false
for(const m of native.meshes)m.userData.restoreRiver()
capture('restore',false)
for(const {surface,material} of [cpu,native]){surface.dispose();material.dispose()}

const browser=await chromium.launch({channel:'msedge'})
try{
  const page=await browser.newPage()
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>River test</title>'})
    if(path!=='/river-pass.js'&&path!=='/river-grid.wgsl')return route.fulfill({status:404})
    return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':'text/plain',
      body:readFileSync(new URL('../src'+path,import.meta.url),'utf8')})
  })
  await page.goto('http://127.0.0.1/')
  const {adapter,results}=await page.evaluate(async frames=>{
    const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
    if(!adapter)throw Error('WebGPU adapter unavailable in Edge')
    const device=await adapter.requestDevice()
    device.pushErrorScope('validation')
    const {createRiverPass}=await import('/river-pass.js')
    const pass=await createRiverPass(device,await (await fetch('/river-grid.wgsl')).text())
    const cache=new Map(),results={}
    const U=GPUBufferUsage
    for(const {label,patches} of frames){
      for(const {id,count,bytes,capacity,heights,position,seabed,index} of patches){
        // Only the test adds COPY_SRC to the renderer's output buffers.
        if(!cache.has(id))cache.set(id,{buffers:Array.from({length:3},()=>device.createBuffer({
          size:bytes,usage:U.STORAGE|U.VERTEX|U.COPY_DST|U.COPY_SRC}))})
        const riverGrid=new Float32Array(capacity)
        riverGrid.set(heights)
        const g={userData:{riverGrid},attributes:{position,seabed},index,drawRange:{count:index.array.length}}
        pass.stage(g,cache.get(id),count)
      }
      const encoder=device.createCommandEncoder()
      pass.execute(encoder)
      const reads=patches.map(({id,count})=>{
        const size=count*12,read=device.createBuffer({size:3*size,usage:U.COPY_DST|U.MAP_READ})
        cache.get(id).buffers.forEach((b,i)=>encoder.copyBufferToBuffer(b,0,read,i*size,size))
        return read
      })
      device.queue.submit([encoder.finish()])
      const outputs=await Promise.all(reads.map(async read=>{
        await read.mapAsync(GPUMapMode.READ)
        const values=Array.from(new Float32Array(read.getMappedRange()))
        read.unmap();read.destroy()
        return values
      }))
      results[label]={outputs,...pass.stats}
    }
    for(const data of cache.values()){data.river.dispose();data.buffers.forEach(b=>b.destroy())}
    const error=await device.popErrorScope()
    device.destroy()
    if(error)throw Error(error.message)
    return {adapter:[adapter.info.vendor,adapter.info.architecture],results}
  },frames)
  frames.forEach(({label},i)=>expected[i].forEach((want,j)=>compare(results[label].outputs[j],want,label+' patch '+j)))
  const {sparse,unchanged,heights,cut,retreat}=results
  assert.equal(sparse.dispatches,2)
  assert.deepEqual(unchanged,sparse)
  assert.equal(heights.gridBytes,sparse.gridBytes)
  assert.equal(heights.heightBytes,2*sparse.heightBytes)
  assert.ok(cut.gridBytes>heights.gridBytes)
  assert.ok(retreat.gridBytes>cut.gridBytes)
  console.log('River GPU parity', {adapter,maxError,frames:Object.keys(results),dispatches:results.flattened.dispatches})
}finally{await browser.close()}

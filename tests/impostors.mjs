import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { bounds, capture, resolve } from '../tools/bake-impostors.mjs'
import { block, depthOf, grid, levels, tile, viewBasis, viewWeights } from '../src/impostor-grid.js'
import { packs } from '../src/impostor-packs.js'
import { treeModel, treeSpecies, treeTexture, treeVariants } from '../src/tree-models.ts'

function close(a,b,epsilon=1e-5) {
  assert.ok(Math.abs(a-b)<epsilon, a+' and '+b+' differ')
}
for (const size of [12,grid]) {
  for (let j=0; j<size; j++) for(let i=0; i<size; i++) {
    const {view,right,up}=viewBasis(i,j,size)
    const weights=viewWeights(view,size)
    close(weights.filter(([x,z])=>x===i&&z===j).reduce((sum,w)=>sum+w[2],0),1)
    close(Math.hypot(...view),1)
    close(Math.hypot(...right),1)
    close(Math.hypot(...up),1)
    close(right[0]*up[0]+right[2]*up[2],0)
  }
  for(let h of [-1,0,.01,.5,1])for(let angle=0;angle<=360;angle+=.5) {
    const t=angle*Math.PI/180, r=Math.sqrt(1-h*h)
    const blend=viewWeights([r*Math.cos(t),h,r*Math.sin(t)],size)
    close(blend.reduce((sum,w)=>sum+w[2],0),1)
    for(const [x,y,w] of blend)assert(x>=0&&x<size&&y>=0&&y<size&&w>=-1e-6)
  }
}

// Supplied mathematical case. The four-sample result describes the
// reference only. Cloudbreak's actual forest pass is single-sample.
const triangle=viewWeights([.3,.6,.1],12)
assert.deepEqual(triangle.map(v=>v.slice(0,2)),[[8,7],[7,7],[8,6]])
triangle.forEach((v,i)=>close(v[2],[.3,.3,.4][i]))
const weighted=values=>triangle.reduce((v,frame,i)=>v+frame[2]*values[i],0)
const coverage=weighted([1,.5,0])
close(coverage,.45)
close(weighted([.8,.2,0])/coverage,.6667,1e-4)
close(depthOf(2,5),.3)
const masks=(fraction,seed)=>{
  const mesh=(1<<Math.floor(4*(1-fraction)+seed))-1
  return [mesh,mesh^15]
}
const [mesh,card]=masks((394-388)/24,.5)
const bits=(1<<Math.floor(coverage*4+.5))-1
assert.deepEqual([mesh,card,card&(bits<<2)],[7,8,8])
for(let i=0;i<=100;i++)for(let j=0;j<100;j++){
  const f=i/100,threshold=j/100
  const [a,b]=masks(f,threshold)
  assert.equal(a&b,0)
  assert.equal(a|b,15)
}
// Check the expected opaque silhouette coverage along the game's single
// sample transition, including the noise range at small screen footprints.
const fract=x=>x-Math.floor(x)
for(const f of [0,.1,.25,.5,.75,.9,1]){
  let mesh=0,card=0
  for(let x=.5;x<64;x++)for(let y=.5;y<64;y++){
    const threshold=fract(52.9829189*fract(x*.06711056+y*.00583715))
    if(threshold>=f)mesh++
    if(threshold<f)card++
  }
  assert.equal(mesh+card,4096)
  close(card/4096,f,.01)
}

// Run the real software baker on a sphere at overhead and grazing angles.
// Reject uncovered pixels even when the source RGB is bright.
const ball=new T.SphereGeometry(1,96,64)
ball.setAttribute('uv1',ball.attributes.uv)
ball.setAttribute('color',new T.BufferAttribute(new Float32Array(ball.attributes.position.count*3).fill(1),3))
const image={width:1,height:1,data:new Uint8Array([192,81,13,255])}
const sphere=bounds(ball)
for(const [i,j] of [[3,3],[6,0],[1,4]]){
  const rgba=new Uint8Array(tile*tile*8)
  resolve(capture(ball,image,sphere,viewBasis(i,j)),rgba,tile,tile,0,0)
  const radius=tile/(2*sphere[3])
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
    const distance=Math.hypot(x+.5-tile/2,y+.5-tile/2)
    const index=4*(x+y*tile),alpha=rgba[index+3]
    if(distance>radius+1)assert.equal(alpha,0)
    if(distance<radius-1)assert.equal(alpha,255)
    if(distance<radius*.8){
      assert.equal(rgba[index],192)
      const expected=depthOf(Math.sqrt(1-(distance/radius)**2),sphere[3])
      close(rgba[index+4*tile*tile+3]/255,expected,.01)
    }
  }
}
image.data[3]=0
const empty=new Uint8Array(tile*tile*8)
resolve(capture(ball,image,sphere,viewBasis(0,5)),empty,tile,tile,0,0)
assert.ok(empty.every(v=>v===0))
ball.dispose()

assert.equal(packs.length,4)
const seen=new Set()
const map=treeTexture()
// In a flyover, DoubleSide flips normals for back-facing triangles.
// A reversed proxy can turn sunlit crowns almost black halfway through
// the transition, even with identical unlit colours and positions.
for(const id of ['oak','spruce','dragon','kapok','seaGrape'])for(const level of [0,1,2]){
  const g=treeModel(id,0,level)
  const {normals,depth}=capture(g,map.image,bounds(g),viewBasis(3,3))
  let up=0,pixels=0
  for(let i=0;i<depth.length;i++)if(depth[i]<=1){
    up+=normals[3*i+1]
    pixels++
  }
  assert(up/pixels>.35,id+' canopy facing at level '+level)
  g.dispose()
}
for(const pack of packs){
  const bytes=gunzipSync(readFileSync(new URL(pack.url)))
  const cellsPerRow=pack.columns
  const pitch=block*cellsPerRow, rows=block*Math.ceil(pack.models.length/cellsPerRow)
  assert(pitch<=4096 && rows*2<=4096)
  let expected=0
  for(let i=0;i<levels;i++)expected+=pitch*rows*8/(4**i)
  assert.equal(bytes.length,expected)
  pack.models.forEach(({id,variant,sphere},slot)=>{
    const key=id+'/'+variant
    assert(!seen.has(key))
    seen.add(key)
    assert(sphere.every(Number.isFinite)&&sphere[3]>0)
    const x0=slot%cellsPerRow*block,y0=Math.floor(slot/cellsPerRow)*block
    // A change to the mesh, material or pivot must not silently leave an
    // old atlas installed. Reproduce a different baked view of each form.
    const g=treeModel(id,variant,0), fit=bounds(g)
    sphere.forEach((v,i)=>close(v,fit[i],1e-6))
    const ix=slot%grid, iy=(slot*3+1)%grid
    const check=new Uint8Array(tile*tile*8)
    resolve(capture(g,map.image,fit,viewBasis(ix,iy)),check,tile,tile,0,0)
    for(let row=0;row<2*tile;row++){
      const offset=4*((y0+iy*tile+row%tile+(row>=tile?rows:0))*pitch+x0+ix*tile)
      assert(bytes.subarray(offset,offset+4*tile).equals(check.subarray(row*4*tile,(row+1)*4*tile)),key)
    }
    g.dispose()
    for(let i=0;i<grid;i++)for(let j=0;j<grid;j++){
      let area=0
      for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
        const index=4*((y0+j*tile+y)*pitch+x0+i*tile+x)
        const alpha=bytes[index+3]
        if(x===0||y===0||x===tile-1||y===tile-1)assert.equal(alpha,0,key)
        if(alpha>0)area+=alpha
        else assert.equal(bytes.readUInt32LE(index+pitch*rows*4),0,key)
      }
      assert(area>255*4,key+' missing view '+i+', '+j)
    }
  })
}
map.dispose()
assert.deepEqual(seen,new Set(treeSpecies.flatMap(id=>Array.from({length:treeVariants(id)},(_,i)=>id+'/'+i))))
console.log('Validated tree capture, coverage, depth, view interpolation and '+seen.size+' baked forms')

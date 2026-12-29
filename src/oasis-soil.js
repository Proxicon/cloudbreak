import * as T from 'three'
import {swath} from './field'
import {sand} from '../vendor/groundsjs/surfaces/sand.js'
import {fissure} from '../vendor/groundsjs/surfaces/earth-clay.js'
import {floodplain} from '../vendor/groundsjs/surfaces/earth-beds.js'
import {smooth,swellNoise} from '../vendor/groundsjs/surfaces/base.js'
import {hash4} from '../vendor/groundsjs/hash.js'

// Sample the pinned renderer-free GroundsJS fields once. The returned masks
// are appearance only. Neither renderer can displace a collision vertex,
// contribute water or decide that a plant is irrigated.
export function soilMap(){
  const n=192,data=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=6*(i/n-.5),z=6*(j/n-.5),grain=hash4(i,j,774)
    const drift=swellNoise(x*1.9,z*1.9,524)
    const edge=1-smooth(.64,1,Math.hypot(x,z)/2.76+.23*(drift-.5)+.1*(grain[2]-.5))
    const k=4*(j*n+i)
    // Red, green and blue hold the individual dry and wet relief responses.
    data[k]=Math.floor(255*(1+sand.depth(x,z)/sand.relief))
    data[k+1]=Math.min(255,Math.max(0,Math.floor(118+385*floodplain(x,z)+80*(grain[1]-.5))))
    data[k+2]=Math.floor(255*fissure(x,z))
    data[k+3]=Math.floor(255*edge)
  }
  return {n,data}
}
function soilFinish(mask,sandy,bank,dry,cover){
  const {n,data}=mask,pixels=new Uint8Array(data.length)
  for(let k=0;k<data.length;k+=4){
    const waves=data[k]/255-.5,silt=data[k+1]/255-.5,crack=data[k+2]/255
    const gain=.78+silt*(bank?.6:.38)+(sandy?.38:.1)*waves*(1-.85*dry)
    const shade=gain*(1-(sandy?.3:.85)*dry*crack)
    const v=Math.min(255,Math.max(0,Math.floor(255*shade)))
    pixels[k]=v;pixels[k+1]=Math.min(255,v*(1+cover*.21));pixels[k+2]=v*.89
    pixels[k+3]=data[k+3]
  }
  const map=new T.DataTexture(pixels,n,n)
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
}

// Follow the same triangle diagonal as TerrainData.height. The exact terrain
// lattice keeps wet silt on the bank after raising or cutting a rim.
function patchGeometry(world,q){
  const p=[],uv=[],index=[],size=8
  const x0=Math.floor((q.x-3)/4)*4,z0=Math.floor((q.z-3)/4)*4
  const nx=Math.ceil((q.x+3-x0)/4)*size,nz=Math.ceil((q.z+3-z0)/4)*size
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const x=x0+i*.5,z=z0+j*.5,y=world.bedAt(x,z)
    const k=p.length/3
    p.push(x,y+.024,z)
    uv.push(.5+(x-q.x)/6,.5+(z-q.z)/6)
    if(i&&j&&Math.abs(x-q.x-.25)<3.3&&Math.abs(z-q.z-.25)<3.3&&
      !world.caves.opened?.(x-.25,z-.25)){
      index.push(k-nx-2,k-1,k-nx-1,k-1,k,k-nx-1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index);g.computeVertexNormals()
  return g
}

export function wateredSoil(scene,world){
  let mask,grass
  const soil=new Map(),finishes=new Map()
  const temp=new T.Object3D(),shade=new T.Color()
  const dryClay=new T.Color(0xc18d61),sandHue=new T.Color(0xd7b681),silt=new T.Color(0xaf9675)
  const damp=new T.Color(0x664732),growth=new T.Color(0x535027)
  function remove(p){
    scene.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose()
  }
  function reset(){
    for(const p of soil.values())remove(p)
    soil.clear()
    if(grass){scene.remove(grass);grass.dispose();grass.material.dispose();grass.geometry.dispose();grass=undefined}
  }
  function draw(frame,camera,low){
    const edits=world.terrainVersion(),eye=camera.position,sandy=frame.planet===1||frame.planet===6
    for(const p of soil.values())p.live=false
    if(grass)grass.count=0
    let count=0
    for(const q of frame.oasis?.soil??[]){
      if(count>=96)break
      const x=q.x,z=q.z,d2=(eye.x-x)**2+(eye.z-z)**2+(eye.y-world.bedAt(x,z))**2
      if(d2>120**2)continue
      const id=x+','+z+','+Number(q.bank)
      let p=soil.get(id)
      if(!p||p.edits!==edits){
        if(p)remove(p)
        const mat=new T.MeshStandardMaterial({transparent:true,depthWrite:false,polygonOffset:true,
          polygonOffsetFactor:-1,polygonOffsetUnits:-1})
        const mesh=new T.Mesh(patchGeometry(world,q),mat)
        mesh.name='Oasis · tended soil';mesh.receiveShadow=true
        scene.add(mesh)
        p={mesh,edits};soil.set(id,p)
      }
      p.live=true;count++
      const mat=p.mesh.material,dry=q.wear>.52,cover=q.wet*(1-q.wear)
      const key=Number(sandy)+2*Number(q.bank)+4*Number(dry)
      if(!finishes.has(key))finishes.set(key,soilFinish(mask??=soilMap(),sandy,q.bank,Number(dry),Number(!dry)))
      mat.map=finishes.get(key)
      mat.color.copy(sandy?sandHue:q.bank?silt:dryClay).lerp(damp,q.wet).lerp(growth,cover*.8)
      mat.roughness=.98-q.wet*.62
      mat.opacity=(.42+.46*q.wet)*(1-smooth(78,120,Math.sqrt(d2)))
      if(q.wet<.015||d2>(low?27:55)**2)continue
      if(!grass){
        grass=new T.InstancedMesh(swath('stubble'),new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true}),768)
        grass.name='Oasis · new grass';grass.frustumCulled=false;grass.receiveShadow=true;grass.count=0
        scene.add(grass)
      }
      for(let i=0;i<8;i++){
        const [a,b,h,t]=hash4(Math.round(31*x)+i,Math.round(z*61),19)
        const u=x+Math.cos(a*6.28)*Math.sqrt(b)*2.32,v=z+Math.sin(a*6.28)*Math.sqrt(b)*2.32
        if(world.caves.opened?.(u,v))continue
        const y=world.bedAt(u,v)
        if(world.water(u,v)>y+.03||world.ice.top(u,v)>y)continue
        const height=(.13+.24*h)*(.52+.48*cover)*Math.sqrt(q.wet)
        temp.position.set(u,y+.009,v)
        temp.rotation.set(0,t*6.28,0)
        temp.scale.set(.46,height,.46);temp.updateMatrix()
        shade.setRGB(.86+.62*q.wear,.59+.69*q.wet,.75+.3*h)
        grass.setColorAt(grass.count,shade)
        grass.setMatrixAt(grass.count++,temp.matrix)
      }
    }
    for(const [id,p] of soil)if(!p.live){remove(p);soil.delete(id)}
    if(grass){
      grass.visible=grass.count>0
      grass.castShadow=!low
      if(grass.visible){
        grass.computeBoundingSphere()
        grass.instanceMatrix.needsUpdate=true;grass.instanceColor.needsUpdate=true
      }
    }
  }
  return {draw,reset,dispose(){reset();for(const map of finishes.values())map.dispose();finishes.clear()}}
}

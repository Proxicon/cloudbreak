import * as T from 'three'
import {whitewater} from './whitewater'
import {mountainFlow} from './headwaters'
import {hash} from './terrain-data'
type Flow=ReturnType<typeof mountainFlow>
// Three.js draws this material directly. Match the broken, falling
// strands of the Gelatin water shader with a single tiling alpha map.
function fallingStrands(){
  const w=96,h=192,pixels=new Uint8Array(w*h*4)
  for(let z=0;z<h;z++)for(let x=0;x<w;x++){
    const phase=z*2*Math.PI/h
    const u=x+1.2*Math.sin(phase+x*.08)+.45*Math.sin(phase*4+x*.15)
    const strands=hash(Math.floor(u/3),0,87)*.52+hash(Math.floor(u),0,74)*.32
    const foam=.17*Math.sin(phase*3+u*1.8)+.19*hash(x,z,113)
    const fringe=T.MathUtils.smoothstep(Math.min(x,w-x),0,7)
    pixels[4*(z*w+x)+1]=255*fringe*T.MathUtils.clamp(strands+foam,.04,1)
  }
  const map=new T.DataTexture(pixels,w,h)
  map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true
  return map
}
export function ravine(group:T.Group,water:T.Material){
  const froth=new T.Group()
  let current:Flow
  group.add(froth)
  const jets=whitewater(froth,false,(x,z)=>current.sample(x,z))
  const m=water.clone()
  m.userData.surface=13
  const g=new T.BufferGeometry(),mesh=new T.Mesh(g,m)
  mesh.name='Beacon • flowing tributaries'
  mesh.frustumCulled=false
  const sprayMaterial=new T.MeshBasicMaterial({color:0xecffff,opacity:.17,transparent:true,depthWrite:false})
  sprayMaterial.userData.surface=8
  const spray=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),sprayMaterial,576)
  spray.frustumCulled=false;spray.name='Aerated plunge pools';spray.count=0;spray.renderOrder=7
  // Each sufficiently large flowing edge throws a curtain along its own
  // direction. The sheet starts at the lip, arcs out and fans into spray.
  const sheets=96,cols=7,rows=13,vertices=sheets*cols*rows
  const curtains=new T.BufferGeometry()
  const place=new T.BufferAttribute(new Float32Array(vertices*3),3)
  const axis=new T.BufferAttribute(new Float32Array(vertices*3),3)
  const flowUV=new T.BufferAttribute(new Float32Array(vertices*2),2)
  curtains.setAttribute('position',place);curtains.setAttribute('normal',axis);curtains.setAttribute('uv',flowUV)
  const faces:number[]=[]
  for(let j=0;j<vertices;j+=cols*rows)for(let y=0;y<rows-1;y++)for(let x=0;x<cols-1;x++){
    const i=j+y*cols+x
    faces.push(i,i+cols,i+1,i+1,i+cols,i+cols+1)
  }
  curtains.setIndex(faces);curtains.setDrawRange(0,0)
  const strands=fallingStrands()
  const lace=new T.MeshBasicMaterial({color:0xb7edfc,alphaMap:strands,transparent:true,side:T.DoubleSide,depthWrite:false,opacity:.89})
  lace.forceSinglePass=true
  lace.userData.surface=14
  const curtain=new T.Mesh(curtains,lace)
  curtain.name='Beacon • falling ribbons';curtain.frustumCulled=false;curtain.renderOrder=4
  froth.add(curtain)
  const prop=new T.Object3D()
  group.add(mesh,spray)
  const corners=new Set<number>(),indices=new Map<number,number>()
  let capacity=0
  function refresh(f:Flow,time:number,cx:number,cz:number,opening?:(x:number,z:number)=>{bottom:number,water:number}|undefined){
    current=f
    jets.refresh(f.edges,cx,cz)
    const {wx,wz,nx,depth,read}=f
    let mist=0,falls=0
    for(let j=0;j<f.edges.length&&mist<570;j+=4){
      const from=f.edges[j],to=f.edges[j+1],drop=f.edges[j+2],rate=f.edges[j+3]
      if(drop<2||rate<.024)continue
      const x=(to%8192-4096)*4,z=((to>>13)-4096)*4
      if(Math.abs(cx-x)>290||Math.abs(cz-z)>290)continue
      const y=f.sample(x,z)
      if(y< -900)continue
      const a=(to%8192-from%8192),b=(to>>13)-(from>>13)
      const top=f.sample(x-a*4,z-b*4)
      const h=top-y
      if(h<=1.75)continue
      if(h>2.1&&falls<sheets){
        const power=Math.min(1,Math.sqrt(rate*4))
        const lip=Math.min(3.6,.75+Math.sqrt(h)*.48)*power
        for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
          const u=col/(cols-1),v=row/(rows-1),id=falls*cols*rows+row*cols+col
          const span=(u-.5)*(3.3+1.66*power+v*1.54)
          const launch=(4+lip)*v+.47*Math.sin((x+z+span)*2.87)*v
          const height=top+.145-(h+.09)*v*v
          place.setXYZ(id,x+a*(launch-4)-b*span,height,z+b*(launch-4)+a*span)
          axis.setXYZ(id,a,Math.max(.05,.22/(v+.12)),b)
          flowUV.setXY(id,u,v)
        }
        falls++
      }
      for(let k=0;k<6;k++){
        const phase=k*2.399+to
        const size=Math.min(2.8,.32+Math.sqrt(rate)*2.52)*Math.min(1,h*.15)
        const r=size*(.89+.28*Math.sin(time*3.6+phase))
        prop.position.set(x+k*.88*a+Math.sin(phase)*1.45,y+(k<3?.65:.07)*r,z+k*.88*b+Math.cos(phase)*1.45)
        prop.scale.set(1.65*r,r*(k<3?1.55:.154),1.65*r)
        prop.updateMatrix();spray.setMatrixAt(mist++,prop.matrix)
      }
    }
    spray.count=mist;spray.instanceMatrix.needsUpdate=true
    corners.clear();indices.clear()
    for(const k of f.active)if(depth[k]>.033){
      corners.add(k);corners.add(k-1);corners.add(k-nx);corners.add(k-nx-1)
    }
    if(capacity<corners.size){
      capacity=Math.max(8192,Math.ceil(corners.size*1.5))
      g.setIndex(new T.BufferAttribute(new Uint32Array(capacity*6),1))
      g.setAttribute('seabed',new T.BufferAttribute(new Float32Array(capacity*4),1))
      for(const a of ['position','normal','color'])g.setAttribute(a,new T.BufferAttribute(new Float32Array(capacity*12),3))
    }
    if(!corners.size){
      g.setDrawRange(0,0);curtains.setDrawRange(0,falls*(rows-1)*(cols-1)*6)
      if(falls)place.needsUpdate=axis.needsUpdate=flowUV.needsUpdate=true
      return
    }
    if(!g.getAttribute('uv')||g.getAttribute('uv').count!==capacity*4)g.setAttribute('uv',new T.BufferAttribute(new Float32Array(capacity*8),2))
    const pos=g.getAttribute('position'),normal=g.getAttribute('normal'),col=g.getAttribute('color')
    const height=(i:number)=>i<0||i>=depth.length?0:read(i)+(depth[i]>.033?depth[i]:-.36)
    function vertex(k:number){
      const old=indices.get(k)
      if(old!==undefined)return old
      const i=indices.size;indices.set(k,i)
      const x=wx(k),z=wz(k),y=height(k)
      const dx=height(k-1)-height(k+1),dz=height(k-nx)-height(k+nx)
      pos.setXYZ(i,x,y,z);g.getAttribute('uv').setXY(i,x/48,z/50)
      normal.setXYZ(i,dx,8,dz)
      g.getAttribute('seabed').setX(i,depth[k]??0)
      col.setXYZ(i,.04,.45,.54)
      return i
    }
    let count=0
    // Keep a roof over a sealed tunnel. At an open mouth the underground
    // pool owns this square until its head reaches the old stream bed.
    // Throw a falling ribbon only from a wet, supported neighbouring lip.
    const sides=[[1,0,1,1+nx],[-1,0,0,nx],[0,1,nx,nx+1],[0,-1,0,1]]
    for(const k of corners){
      const x=wx(k)+2,z=wz(k)+2,gap=opening?.(x,z)
      if(gap){
        const toe=Math.max(gap.bottom,gap.water)
        if(Math.abs(cx-x)<320&&Math.abs(cz-z)<320)for(const [dx,dz,a,b] of sides){
          if(falls>=sheets||Math.max(depth[k+a],depth[k+b])<=.033||opening?.(x+4*dx,z+4*dz))continue
          const start=height(k+a),end=height(k+b)
          if(Math.min(start,end)<=toe+.08)continue
          for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
            const u=col/(cols-1),v=row/(rows-1),i=falls*cols*rows+row*cols+col
            const top=start+(end-start)*u,lip=2-v*Math.min(2,.38*Math.sqrt(top-toe))
            place.setXYZ(i,x+dx*lip+Math.abs(dz)*(4*u-2),top+.03-(top-toe+.04)*v*v,z+dz*lip+Math.abs(dx)*(4*u-2))
            axis.setXYZ(i,-dx,.22/(v+.12),-dz)
            flowUV.setXY(i,u,v)
          }
          falls++
        }
        continue
      }
      const a=vertex(k),b=vertex(k+nx),c=vertex(k+1),d=vertex(k+1+nx)
      g.index!.array.set([a,b,c,c,b,d],count);count+=6
    }
    curtains.setDrawRange(0,falls*(rows-1)*(cols-1)*6)
    if(falls)place.needsUpdate=axis.needsUpdate=flowUV.needsUpdate=true
    g.setDrawRange(0,count)
    g.getAttribute('seabed').needsUpdate=g.getAttribute('uv').needsUpdate=pos.needsUpdate=normal.needsUpdate=col.needsUpdate=g.index!.needsUpdate=true
  }
  function animate(t:number,day:number,low:boolean){
    froth.visible=mesh.visible
    strands.offset.y=-t*.91
    if(mesh.visible&&current)jets.animate(t,day,low)
  }
  function dispose(){
    jets.dispose();g.dispose();m.dispose();curtains.dispose();lace.dispose();strands.dispose()
    spray.dispose();spray.geometry.dispose();sprayMaterial.dispose()
  }
  return {mesh,spray,refresh,animate,dispose}
}

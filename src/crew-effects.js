import * as T from 'three'
import {group} from './models'
import {burner} from './burner'
import {panel,Ti} from './forge'

const up=new T.Vector3(0,1,0)
const glow=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,toneMapped:false})
const ring=new T.TorusGeometry(1,.036,6,36)
const puff=new T.IcosahedronGeometry(1,1)

export function burners(root,width,y,z,size){
  const ports=[-width,width].map(x=>burner(root,x,y,z))
  return (on,t,accent)=>ports.forEach((fire,i)=>fire('hall',t+i,.36*size,on?3.25*size:0,accent))
}

export function transfer(scene){
  const root=group(scene),beam=new T.Mesh(new T.CylinderGeometry(1.6,4.6,1,24,1,true),glow(0x43dafa,.18))
  root.add(beam)
  const rings=Array.from({length:6},()=>{const o=new T.Mesh(ring,glow(0x6df9f6,.66));root.add(o);o.rotation.x=Math.PI/2;return o})
  return {root,show(ship,target,t,down,strength=1){
    const dir=new T.Vector3().subVectors(ship,target),h=dir.length()
    root.position.copy(target);root.quaternion.setFromUnitVectors(up,dir.normalize())
    beam.scale.y=h;beam.position.y=h/2;beam.material.opacity=.18*strength
    rings.forEach((o,i)=>{
      const phase=(t*.75+i/6)%1,u=down?1-phase:phase
      o.position.y=h*u;o.scale.setScalar(4.6-3*u)
      o.material.opacity=.8*strength*Math.sin(u*Math.PI)
    })
  }}
}

// The contracting and expanding ends share a timeline with the server.
export function recallRift(scene){
  const root=group(scene)
  const hoops=Array.from({length:5},(_,i)=>{
    const hoop=new T.Mesh(ring,glow(i%2?0xc4fff9:0x48cafa))
    root.add(hoop)
    return hoop
  })
  return {root,show(e,age,reduced){
    root.position.copy(e);root.position.y+=4
    const u=T.MathUtils.clamp(age,0,1)
    const open=e.entering?T.MathUtils.smoothstep(u,0,.55):1-T.MathUtils.smoothstep(u,.14,.75)
    hoops.forEach((o,i)=>{
      const a=(i-2)*.34
      o.rotation.set(Math.PI/2+a,u+a,.18*Math.sin(a*4))
      o.position.y=a*open*5
      o.scale.setScalar((1+open*(e.entering?36:21))*(1-a*a*.4))
      o.material.opacity=(reduced?.22:.88)*Math.sin(Math.PI*Math.sqrt(u))
    })
  }}
}

export function portal(scene,i){
  const root=group(scene),color=i?0xff9158:0x46dcff
  for(const r of [1.65,1.85]){
    const hoop=new T.Mesh(ring,glow(color));hoop.position.y=1.8;hoop.scale.setScalar(r);root.add(hoop)
  }
  const disc=new T.Mesh(new T.CircleGeometry(1.63,40),glow(color,.25))
  disc.material.side=T.DoubleSide;disc.position.y=1.8;root.add(disc)
  for(const sign of [-1,1]){
    panel(root,Ti,sign*1.55,.38,0,.33,.76,.83)
    panel(root,color,sign*1.55,.8,0,.28,.11,.7)
  }
  return {root,disc}
}

export function flamePatches(scene){
  const cloud=new T.InstancedMesh(puff,new T.MeshBasicMaterial({toneMapped:false}),48*12)
  const body=new T.Object3D(),tint=new T.Color()
  cloud.frustumCulled=false
  cloud.count=0;scene.add(cloud)
  return (burns,t,low,reduced,eye)=>{
    cloud.count=0
    for(const b of burns){
      if(eye.distanceToSquared(b)>265**2)continue
      const fade=Math.min(1,Math.max(0,b.until/20-t))
      for(let j=0;j<(low?4:12);j++){
        const f=(j*.732+t*.82)%1
        body.position.set(b.x+Math.cos(j)*1.39+f,b.y+.3+f*4,b.z+Math.sin(j)*1.3)
        body.scale.set(.38,.66,.42).multiplyScalar(fade)
        body.updateMatrix()
        cloud.setColorAt(cloud.count,tint.setHex(f>.68?0x606469:reduced?0xfd7037:j%2?0xffce38:0xf14521))
        cloud.setMatrixAt(cloud.count++,body.matrix)
      }
    }
    if(cloud.count){cloud.instanceMatrix.needsUpdate=true;cloud.instanceColor.needsUpdate=true}
  }
}

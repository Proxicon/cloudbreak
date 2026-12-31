import * as T from 'three'
import type {sound} from './audio'

type Contact={x:number,y:number,z:number,nx:number,ny:number,nz:number}

// Flecks come off the impact point into the free half-space. They never
// enter the projectile, terrain, fire, damage or save systems.
export function wingSparks(scene:T.Scene,mixer:Pick<typeof sound,'warm'|'play'>){
  const capacity=36,forward=new T.Vector3(0,0,1),up=new T.Vector3(0,1,0)
  const mesh=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({toneMapped:false}),capacity)
  mesh.name='Kestrel wing contact'
  mesh.visible=false
  mesh.count=0
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  const chips=Array.from({length:capacity},()=>({p:new T.Vector3(),v:new T.Vector3(),age:0,life:0}))
  const n=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),dir=new T.Vector3()
  const pose=new T.Object3D(),hot=new T.Color(0xffe8a5),ember=new T.Color(0xfb601a),tint=new T.Color()
  const stats={contacts:0,active:0,x:0,y:0,z:0}
  let write=0,pending=false
  mixer.warm(['wingbump'])
  function clear(){
    mesh.visible=pending=false
    mesh.count=stats.active=0
    for(const c of chips)c.life=0
  }
  function hit(point:Contact,local:boolean,reduced:boolean){
    const {x,y,z,nx,ny,nz}=point
    stats.contacts++
    stats.x=x;stats.y=y;stats.z=z
    mixer.play('wingbump','vehicles',.8,1,local?undefined:point,105)
    if(reduced)return
    n.set(nx,ny,nz).normalize()
    a.crossVectors(n,Math.abs(n.y)>.9?forward:up).normalize()
    b.crossVectors(n,a)
    for(let i=0;i<9;i++){
      const c=chips[write++%capacity],angle=i*2.4+stats.contacts*.91
      const speed=2.1+((i*7)%9)*.91
      c.p.set(x,y,z).addScaledVector(n,.08)
      c.v.copy(n).multiplyScalar(1.6+(i%4)*.93)
        .addScaledVector(a,Math.cos(angle)*speed).addScaledVector(b,Math.sin(angle)*speed)
      c.age=0
      c.life=.23+.04*((i*5)%7)
    }
    pending=true
  }
  function step(dt:number,reduced:boolean){
    if(!pending)return
    if(reduced)return clear()
    mesh.count=0
    for(const c of chips){
      c.age+=dt
      if(c.age>=c.life)continue
      const t=c.age/c.life
      c.v.y-=dt*9.81
      c.p.addScaledVector(c.v,dt)
      pose.position.copy(c.p)
      pose.quaternion.setFromUnitVectors(forward,dir.copy(c.v).normalize())
      pose.scale.set(.071,.071,.12+.024*c.v.length()).multiplyScalar(Math.sqrt(1-t))
      pose.updateMatrix()
      mesh.setMatrixAt(mesh.count,pose.matrix)
      mesh.setColorAt(mesh.count++,tint.copy(hot).lerp(ember,t).multiplyScalar(1.55*(1-t)))
    }
    stats.active=mesh.count
    mesh.visible=pending=mesh.count>0
    if(pending){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor!.needsUpdate=true
    }
  }
  return {hit,step,clear,stats}
}

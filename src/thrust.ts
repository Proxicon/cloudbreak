import {vehicleBurner as burner} from './vehicle-light'
import * as T from 'three'
import {piece} from './models'
import {biome,clamp,hash,planet} from './terrain-data'
import type {createWorld} from './world'
const V=T.Vector3
export function thrust(scene:T.Scene,ship:T.Group,world:ReturnType<typeof createWorld>,hull=ship){
 const nozzle=new T.CylinderGeometry(.75,.87,.62,28)
 const jets:Array<{rear:boolean,fire:ReturnType<typeof burner>}>=[]
 for(const s of [-1,1]){
  for(const [x,y,z] of [[3,1.47,-4.8],[3,1.47,4.8],[9,3.55,2],[6,4,7.6]]){
   const rear=x===6,pos=new V(x*s,y,z)
   if(!rear)piece(hull,0x25334a,pos.x,y,z,1,1,1,nozzle)
   jets.push({rear,fire:burner(hull,pos.x,rear?y:y-.29,z,rear)})
  }
 }
 const make=(geo:T.BufferGeometry,color:number,opacity:number,n:number)=>{
  const obj=new T.InstancedMesh(geo,new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:T.DoubleSide}),n)
  obj.frustumCulled=false;scene.add(obj);return obj
 }
 const dust=make(new T.IcosahedronGeometry(1,1),0xe4b383,.125,112),stones=make(new T.DodecahedronGeometry(1),0x7d6246,.9,60),
 waves=make(new T.CircleGeometry(1,8).rotateX(-Math.PI/2),0xb6e3e2,.26,220)
 const o=new T.Object3D(),last=new V()
 let clock=0,power=0,exhaust=0,nextWake=0,plume=0
 const add=(obj:T.InstancedMesh,x:number,y:number,z:number,w:number,h:number,l:number)=>{
  o.position.set(x,y,z);o.scale.set(w,h,l);o.updateMatrix();obj.setMatrixAt(obj.count++,o.matrix)
 }
 const tick=(dt:number,moving:boolean,boost:boolean,velocity:number,lifting:boolean,vehicle:T.Object3D|undefined,speed:number,heavy:boolean,budget:number,accent='methane',spool=1,afterburner=0)=>{
  clock+=dt
  const p=ship.position,ground=world.heightAt(p.x,p.z),level=world.water(p.x,p.z),alt=p.y-Math.max(level,ground)
  const dx=clamp((p.x-last.x)/Math.max(dt,.001),-150,150)
  const dz=clamp((p.z-last.z)/Math.max(dt,.001),-150,150)
  const climb=clamp((p.y-last.y)/Math.max(.001,dt),-100,100)
  last.copy(p)
  power=T.MathUtils.damp(power,(lifting?1.15:moving?.56+Math.abs(climb)*.005:0)*(.23+.77*(spool??1)),9,dt)
  exhaust=T.MathUtils.damp(exhaust,moving?.14+Math.min(1,Math.abs(velocity)/110)+(boost?.7:0):0,7,dt)
  plume=T.MathUtils.damp(plume,moving?afterburner:0,8,dt)
  jets.forEach(({rear,fire},i)=>{
   const q=rear?exhaust:power
   const kind=!rear?'hall':plume>.12?'afterburner':alt>1700?'vacuum':boost?'afterburner':'methalox'
   fire(kind,clock+i,(rear?1.32+.8*plume:.74)*Math.min(1,q*3),rear?7*q+21*plume:3.6*q,accent)
  })
  for(const obj of [dust,stones,waves])obj.count=0
  const pressure=power*clamp(1-alt/32,0,1)
  world.bend(p,pressure)
  // Lift nozzles affect both banks even when the fuselage is over water.
  if(pressure>.025&&alt>=-1){
   const a=ship.rotation.y,c=Math.cos(a),s=Math.sin(a)
   let index=ship.id*8
   for(const side of [-1,1])for(const [x,z] of [[3,-4.8],[3,4.8],[9,2]]){
    const u=p.x+c*x*side+s*z,v=p.z-s*x*side+c*z
    if(p.y>=world.heightAt(u,v)-.5)world.wash.push({id:index,x:u,z:v,power:pressure})
    index++
   }
  }
  scene.userData.downwash=[p.x,p.z,ship.rotation.y,level>ground?pressure:0,dx,dz,level,clock]
  if(pressure>.03){
   const frozen=planet(world.seed())===2,spray=level>ground,grass=!spray&&biome(p.x,p.z)!=='Desert valley'&&world.seed()>=0
   dust.material.color.setHex(spray||frozen?0xb2f6ff:grass?0xb7b774:0xe3ae80)
   stones.material.color.setHex(spray||frozen?0xc8faff:grass?0x749644:0x84614a)
   for(let i=0;i<Math.floor(110*budget);i++){
    const a=hash(i,41,3)*6.283,life=(hash(i,3,2)+clock*(.48+hash(i,7,3)*.47))%1,r=4+life*(10+pressure*15)
    const x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r,y=Math.max(world.heightAt(x,z),world.water(x,z))
    const f=Math.sin(life*Math.PI)*pressure,size=f*(1+hash(i,5,8)*3)
    if(!spray&&!frozen)add(dust,x,y+.3+f*1.2,z,size*1.6,size*.79,size)
    if(i<60)add(stones,x,y+.12+f*4,z,f*.15,f*(grass?.4:.16),f*.13)
   }
   if(spray){
    const yaw=ship.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw)
    for(let i=0;i<200*budget;i++){
      const life=(hash(i,7,24)+clock*(.44+.53*hash(i,11,51)))%1
      const a=hash(i,8,12)*6.283+.16*Math.sin(clock+i)
      const r=1+life*(6+hash(i,5,1)*10)
      const u=(i%2?1:-1)*6,v=(i%4<2?-1:1)*4
      const x=p.x+u*c+v*s+r*Math.cos(a)+life*life*4
      const z=p.z-u*s+v*c+r*Math.sin(a)
      const surface=world.water(x,z)
      if(surface<=world.heightAt(x,z))continue
      const k=Math.sin(Math.PI*life)*pressure
      o.rotation.y=-a
      if(!world.modern)add(waves,x,surface+.09+.1*Math.sin(a+clock),z,k*(.27+hash(i,6,5)*1.3),1,k*.29)
      if(i<96)add(dust,x+life*2,surface+.1+k*hash(i,3,4)*2.3,z,k*.54,k*.32,k*.43)
    }
    o.rotation.y=0
  }
  }
  if(vehicle&&speed>.2){
   const b=vehicle.position,s=heavy?26:1,wet=world.water(b.x,b.z)
   if(wet>b.y-.2){
    if(!heavy&&clock>=nextWake){world.displace(b.x,b.z,vehicle.rotation.y,.09);nextWake=clock+.16}
    if(!heavy&&pressure<.03){
     stones.material.color.setHex(0xcffaff)
     for(let i=0;i<32;i++){
      const f=(clock*2.7+hash(i,9,20))%1
      const v=new V((i%2?-1:1)*(1+f*2),0,1-f*4).applyAxisAngle(T.Object3D.DEFAULT_UP,vehicle.rotation.y).add(b)
      add(stones,v.x,wet+Math.sin(f*3.14)*Math.min(1.8,speed*.1),v.z,.066,.123,.07)
     }
    }
    for(let i=0;i<12;i++){
     const v=new V((i%2?1:-1)*(.8+i*.19)*s,0,(1-i*.53)*s).applyAxisAngle(T.Object3D.DEFAULT_UP,vehicle.rotation.y).add(b)
     const y=world.water(v.x,v.z),r=(.5+(clock*2+i*.21)%1)*s
     if(y>world.heightAt(v.x,v.z))add(waves,v.x,y+.13,v.z,r,1,r*.6)
    }
   }
  }
  for(const obj of [dust,stones,waves]){obj.visible=obj.count>0;obj.instanceMatrix.needsUpdate=true}
 }
 return Object.assign(tick,{hide(){
   for(const port of jets)port.fire('hall',0,0,0)
   for(const obj of [dust,stones,waves])obj.visible=false
 }})
}

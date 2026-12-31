import * as T from 'three'
import type {createWorld} from './world'
import {sound} from './audio'
import {LIMITS} from './terrain-data'

const V=T.Vector3
type Surface=Pick<ReturnType<typeof createWorld>,'heightAt'|'water'>&Partial<Pick<ReturnType<typeof createWorld>,'caves'>>
const palette={orbcast:0x61f4ff,wingorb:0x20ffa5,railorb:0x308bff,fortorb:0xffad25,titanorb:0xb661ff,anchororb:0xff5364}
type Family=keyof typeof palette
type Contact={point:T.Vector3,wet:boolean,ice?:boolean}
type Volley={family:Family,origins:T.Vector3[],target:T.Vector3,speed:number,size:number,radius:number,depth:number,
  submerged?:boolean,spread?:boolean,arc?:boolean,power?:number,ignite?:(x:number,z:number,y:number)=>void,protected?:(point:T.Vector3)=>boolean}
type Orb={pos:T.Vector3,dir:T.Vector3,remaining:number,age:number,trail:number,volley:Volley}
type Mist={p:T.Vector3,v:T.Vector3,age:number,ttl:number,r:number,c:number,drop:boolean}
type Result=Contact & {family:Family}

// Walk the whole interval, including the start when flood water has risen.
// Refine a crossing against the *current* upper surface, never the bed alone.
export function firstContact(world:Surface,a:T.Vector3,b:T.Vector3,submerged=false):Contact|null{
 const n=Math.max(1,Math.ceil(a.distanceTo(b)/1.2)),p=new V()
 function solid(t:number){
  p.lerpVectors(a,b,t)
  if(submerged)return world.caves?world.caves.solid(p.x,p.y,p.z):p.y<=world.heightAt(p.x,p.z)
  if(world.caves)return world.caves.solid(p.x,p.y,p.z)||p.y<=world.caves.level(p.x,p.y,p.z)
    return p.y<=world.heightAt(p.x,p.z)||p.y<=world.water(p.x,p.z)
 }
 for(let i=0;i<=n;i++){
  if(!solid(i/n))continue
  let lo=Math.max(0,(i-1)/n),hi=i/n
  for(let k=0;k<9;k++){const m=(lo+hi)*.5;if(solid(m))hi=m;else lo=m}
  p.lerpVectors(a,b,hi)
  if(submerged)return {point:p,wet:false}
  const bed=world.heightAt(p.x,p.z),water=world.water(p.x,p.z)
  if(world.caves&&p.y<bed-.01)return {point:p,wet:p.y<=world.caves.level(p.x,p.y,p.z)}
    p.y=Math.max(bed,water)
  return {point:p,wet:water>bed}
 }
 return null
}

export function falloff(smoke=false){
 const n=64,pixels=new Uint8Array(n*n*4)
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=(y*n+x)*4,r=Math.hypot(x-31.5,y-31.5)/32
  pixels[i]=pixels[i+1]=pixels[i+2]=255
  const curl=.64+.18*Math.sin(x*.32+Math.sin(y*.24)*2)+.12*Math.sin(x*.41-y*.59)+.06*Math.cos(y*1.06)
  pixels[i+3]=Math.round(255*(smoke?Math.max(0,1-r*r)**2*curl:Math.max(0,1-r)**2.5))
 }
 const t=new T.DataTexture(pixels,n,n)
 t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true
 return t
}

export function plasma(scene:T.Scene,world:ReturnType<typeof createWorld>,camera:T.PerspectiveCamera,
 burst:(at:T.Vector3,power:number)=>void,onLand:(p:T.Vector3,r:number,d:number)=>void){
 // Only a confirmed contact may land. Remember completed IDs across
 // overlapping event windows so a delayed snapshot cannot replay a launch.
 const retired=new Set<number>()
 function retire(id:number){
   remote.delete(id)
   retired.add(id)
   if(retired.size>512)retired.delete(retired.values().next().value!)
 }
 const remote=new Map<number,{pos:T.Vector3,end:T.Vector3,v:Volley,hit?:Contact,age:number,first:boolean,dir:T.Vector3}>()
 function observe(id:number,origin:T.Vector3,end:T.Vector3,v:Volley,hit?:Contact,preview?:number){
   if(retired.has(id))return
   let shot=remote.get(id)
   if(!shot&&preview!==undefined){
     shot=remote.get(preview)
     if(shot){
       remote.delete(preview)
       remote.set(id,shot)
       shot.v=v
       // The spawn echo can precede the server's first movement step.
       if(!hit&&end.equals(origin))end=shot.end
     }
   }
   if(!shot){
     if(remote.size>=44)retire(remote.keys().next().value!)
     const dir=end.clone().sub(origin).normalize()
     const pos=origin.distanceTo(end)>v.speed*.3||preview!==undefined?end.clone():origin.clone()
     shot={pos,end,v,age:0,first:true,dir}
     remote.set(id,shot)
     if(preview===undefined)sound.play(v.arc?'flare':v.family,'combat',.81,v.arc?1.2:1,origin,620,.06)
   }
   if(!end.equals(origin))shot.dir.copy(end).sub(origin).normalize()
   if(!hit&&shot.end!==end&&shot.pos.distanceTo(end)>v.speed*.32&&end.clone().sub(shot.pos).dot(shot.dir)>0)
     shot.pos.copy(end).addScaledVector(shot.dir,-v.speed*.06)
   shot.age=0
   if(hit||end.clone().sub(shot.pos).dot(shot.dir)>=0)shot.end=end
   shot.hit=hit
 }
 const dots:Orb[]=[],mist:Mist[]=[],hits:Result[]=[]
 const map=falloff(),ball=new T.SphereGeometry(1,16,12)
 const group=new T.Group();group.name='Plasma flight';scene.add(group)
 const cores=new T.InstancedMesh(ball,new T.MeshBasicMaterial({color:0xfffefa,toneMapped:false}),48)
 const halos=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}),48)
 const veil=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:falloff(true),transparent:true,opacity:.56,depthWrite:false}),450)
 const shell=new T.InstancedMesh(ball,new T.MeshBasicMaterial({transparent:true,opacity:.82,depthWrite:false,toneMapped:false}),48)
 const light=new T.PointLight(0xffffff,0,45,1.45)
 const layers=[cores,shell,halos,veil]
 for(const layer of layers){layer.count=0;layer.material.fog=layer===veil;layer.frustumCulled=false;group.add(layer)}
 group.add(light);halos.renderOrder=8;veil.renderOrder=5;shell.renderOrder=7
 const dummy=new T.Object3D(),tint=new T.Color()
 let dropReady=0,clock=0,next=0,seed=world.seed(),launches=0,landings=0,low=false,quiet=false
 let flash=0,flashTint=0,charge=0
 const flashPoint=new V(),charger=new V()
 function clear(){
  remote.clear();retired.clear();dots.length=mist.length=hits.length=0;dropReady=next=clock=charge=flash=0;light.intensity=0
  for(const mesh of layers)mesh.count=0
  sound.flight()
 }
 let orbit:{aim:(range:number)=>T.Vector3|undefined,launch:(v:Volley)=>void,impact:(from:T.Vector3,to:T.Vector3,v:Volley)=>boolean}|undefined
 function aim(range=26000){
  const dir=camera.getWorldDirection(new V())
  return orbit?.aim(range)??world.rayHit(camera.position,dir,range)??camera.position.clone().addScaledVector(dir,range)
 }
 function send(v:Volley,interval:number){
  if(v.family==='orbcast'){
   if(clock<dropReady)return
   dropReady=clock+.74
   sound.play('orbfall','combat',.46,1,v.origins[0],560)
  }else{
   if(clock+.0001<next)return
   next=clock+interval
  }
  launches++
  orbit?.launch(v)
  sound.play(v.family,'combat',.7+.16*(v.power??.5),v.arc?1.28:.95+Math.random()*.085,undefined,110,.055)
  for(let j=0;j<v.origins.length;j++){
   const from=v.origins[j],target=v.target.clone()
   if(v.spread)target.addScaledVector(new V(1,0,0).applyQuaternion(camera.quaternion),j?4:-4)
   const dir=target.sub(from).normalize()
   if(dir.lengthSq()<.01||dots.length>=46)continue
   dots.push({pos:from.clone(),dir,remaining:v.family==='orbcast'?5200:v.arc?41:26000,age:v.arc?-j*.064:0,trail:0,volley:v})
  }
 }
 function puff(p:T.Vector3,v:T.Vector3,r:number,c:number,ttl:number,drop=false){
  if(mist.length>=450)mist.shift()
  mist.push({p:p.clone(),v,r,c,age:0,ttl,drop})
 }
 const altered=new WeakSet<Volley>()
 function contact(hit:Contact,v:Volley){
  const {point:p,wet}=hit
  hits.push({...hit,family:v.family});if(hits.length>40)hits.shift()
  const scale=v.arc?.44:Math.min(3,.52+v.size*.55)
  flashPoint.copy(p);flashPoint.y+=scale;flashTint=palette[v.family];flash=.18
  if(wet){
   const energy=v.family==='orbcast'?6:v.arc?.38:Math.min(3.6,scale*(.68+(v.power??.52)))
   world.motion.hit(p.x,p.y,p.z,energy)
   sound.play('vaporhit','combat',v.arc?.43:.88,1,p,1100,.16)
   for(let k=0;k<Math.min(low?24:78,Math.ceil((low?8:18)*energy));k++){
    const angle=k*2.4,water=k%2===0,r=energy*(water?4:1.6)*Math.random()
    puff(p,new V(Math.sin(angle)*r,(water?10+Math.random()*10:3+Math.random()*5)*Math.sqrt(energy),Math.cos(angle)*r),
     (water?1.45:4.7)*energy,water?0xa9ebff:0xedffff,water?.86:.53+.54*energy,water)
   }
   return
  }
  if(v.protected?.(p))return
  if(v.arc){v.ignite?.(p.x,p.z,p.y);return}
  if(altered.has(v)&&!v.spread)return
  altered.add(v);landings++
  // The server may already have removed the shelf by the time the
  // projectile arrives on screen. Keep its original impact material.
  if(hit.ice??world.ice?.solid(p.x,p.y,p.z)){
   for(let j=0;j<(low?12:36);j++){
    const a=j*2.4,speed=scale*(3+Math.random()*5),chip=j%3!==0
    puff(p,new V(Math.sin(a)*speed,3+Math.random()*speed,Math.cos(a)*speed),
     (chip?.45:2.4)*scale,chip?0x9bdaff:0xeafaff,chip?1.2:.72,chip)
   }
   sound.play('iceburst','combat',.94,.89,p,1000,.12)
   onLand(p,v.radius,v.depth)
   return
  }
  sound.play('rockburst','combat',.86,v.radius>50?.86:1.05,p,1000)
  if(v.radius>15)sound.play('blast','combat',.71,v.radius>70?.76:1,p,1300,.18)
  if(v.family==='orbcast'){
   const submerged=world.water(p.x,p.z)>p.y+.2
   const grains=submerged?[0x759994,0x82b9b3,0xbeded1]:p.y>180?[0x8a8178,0x797670,0xc3b8a1]:[0xa88761,0xc0a175,0x826d55]
   for(let j=0;j<(low?42:142);j++){
    const a=j*2.4,u=Math.random(),r=17+89*u
    const dirt=j%3!==0
    puff(p,new V(Math.sin(a)*r+7,(submerged?23:38)+Math.random()*60,Math.cos(a)*r),dirt?1+4*u:22+36*u,grains[j%3],dirt?2+u:3+u*1.6,dirt&&!submerged)
   }
   if(submerged){world.motion.hit(p.x,world.water(p.x,p.z),p.z,6.8);onLand(p,v.radius,v.depth);return}
  }
  // Impact light and a ballistic ejecta cone replace the flat expanding decal.
  if(v.family==='wingorb'){
   for(let i=0;i<(low?12:40);i++){
    const a=i*2.4,r=scale*(3+Math.random()*12)
    puff(p,new V(r*Math.cos(a),scale*(5+Math.random()*13),r*Math.sin(a)),
     scale*(.12+Math.random()*.38),i%4?0x977962:0xffd6a0,.48+Math.random()*.68,true)
   }
  }else burst(p,Math.min(1.7,.5+v.radius/96))
  onLand(p,v.radius,v.depth)
 }
 function draw(p:T.Vector3,r:number,c:number,fade=1){
  const i=cores.count
  if(i>=48)return
  dummy.position.copy(p);dummy.quaternion.copy(camera.quaternion)
  const size=Math.max(r,camera.position.distanceTo(p)*.0032)*fade
  for(const [layer,scale] of [[cores,.65],[shell,1],[halos,8.6]] as const){
   dummy.scale.setScalar(size*scale);dummy.updateMatrix();layer.setMatrixAt(i,dummy.matrix)
   if(layer!==cores)layer.setColorAt(i,tint.setHex(c))
   layer.count=i+1
  }
 }
 function step(dt:number,lite:boolean,reduced:boolean){
  if(seed!==world.seed()){clear();seed=world.seed()}
  low=lite;quiet=reduced;clock+=dt
  for(const mesh of layers)mesh.count=0
  let near:Orb|undefined,best=Infinity
  for(const [id,shot] of remote){
   const {v,pos,hit}=shot
   let end=shot.end
   // A preview bridges a delayed echo, never a wall. Only the server
   // may end the flight with an impact or change the terrain.
   if(!hit&&shot.age<.55&&shot.dir.lengthSq()&&end.distanceTo(pos)<dt*v.speed){
     const ahead=pos.clone().addScaledVector(shot.dir,dt*v.speed)
     end=firstContact(world,pos,ahead,v.submerged)?.point??ahead
     shot.end=end
   }
   if(hit&&end.clone().sub(pos).dot(shot.dir)<0)pos.copy(end)
   const distance=end.distanceTo(pos),travel=Math.min(distance,dt*v.speed,shot.first&&hit?distance*.55:Infinity)
   const stride=(v.arc?.82:Math.max(1,v.size*1.22))*(low?1.6:1)
   for(let k=0;k<travel;k+=stride){
     const p=pos.clone().lerp(end,k/distance)
     puff(p,new V(Math.random()*2-1,v.arc?4:1.8,Math.random()*2-1),
       stride*(2.5+Math.random()*.6),v.arc?0xff8833:0x9cabb1,v.arc?.32:.5)
   }
   if(distance)pos.lerp(end,travel/distance)
   if(!shot.first&&hit&&distance<=travel){
     contact(hit,v);retire(id);continue
   }
   if((shot.age+=dt)>1.1){retire(id);continue}
   shot.first=false
   draw(pos,v.size*(1+.045*Math.sin(clock*59)),v.arc?0xff6825:palette[v.family],Math.min(1,(1.1-shot.age)*4))
   const dist=camera.position.distanceToSquared(pos)
   if(dist<best){near={pos,volley:v} as Orb;best=dist}
  }
  for(let i=dots.length-1;i>=0;i--){
   const o=dots[i],v=o.volley
   const launching=o.age<=0
   o.age+=dt
   if(o.age<0)continue
   const speed=v.family==='orbcast'?Math.min(690,28+o.age*102):v.speed
   const move=Math.min(o.remaining,speed*Math.min(dt,o.age)),end=o.pos.clone().addScaledVector(o.dir,move)
   if(orbit?.impact(o.pos,end,v)){dots.splice(i,1);continue}
   let hit=firstContact(world,o.pos,end,v.submerged)
   if(hit&&launching&&o.pos.distanceToSquared(hit.point)>.09){
    // Let point-blank shots appear in flight even on a long first frame.
    end.lerpVectors(o.pos,hit.point,.52)
    hit=null
   }else if(hit)end.copy(hit.point)
   const d=o.pos.distanceTo(end)
   // Space smoke by distance so a slow frame still leaves a continuous streak.
   const stride=(v.arc?.82:Math.max(1,v.size*1.22))*(low?1.6:1)
   for(;o.trail<d;o.trail+=stride){
    const f=o.trail/d
    puff(o.pos.clone().lerp(end,f),new V(Math.random()*2-1,1.8,Math.random()*2-1),stride*(2.5+Math.random()*.6),v.family==='orbcast'?0x7feaff:0x9cabb1,v.arc?.24:.5)
   }
   o.trail-=d;o.pos.copy(end);o.remaining-=d
   if(hit||o.remaining<=.00001){
    if(hit)contact(hit,v)
    dots.splice(i,1);continue
   }
   const fade=Math.min(1,o.remaining/(v.arc?6:110))
   draw(o.pos,v.size*(1+.045*Math.sin(o.age*59)),palette[v.family],fade)
   const dist=camera.position.distanceToSquared(o.pos)
   if(dist<best){near=o;best=dist}
  }
  if(charge>0)draw(charger,.8+charge*2.2,palette.fortorb)
  for(let i=mist.length-1;i>=0;i--){
   const m=mist[i],f=(m.age+=dt)/m.ttl
   if(f>=1){mist.splice(i,1);continue}
   if(m.drop)m.v.y-=34*dt
   m.p.addScaledVector(m.v,dt)
   dummy.position.copy(m.p);dummy.quaternion.copy(camera.quaternion)
   const r=m.r*(1-f)**.58*(m.drop?1:1+f)
   dummy.scale.set(r,m.drop?r*2.4:r,1);dummy.updateMatrix()
   veil.setMatrixAt(veil.count,dummy.matrix);veil.setColorAt(veil.count++,tint.setHex(m.c))
  }
  if(flash>0&&camera.position.distanceTo(flashPoint)>190)
    draw(flashPoint,1.8,flashTint,(quiet?.75:1.65)*flash/.18)
  for(const mesh of layers)if(mesh.count){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true}
  flash=Math.max(0,flash-dt)
  light.position.copy(flash?flashPoint:near?.pos??charger)
  light.color.setHex(flash?flashTint:near?palette[near.volley.family]:palette.fortorb)
  light.intensity=(quiet?.12:1)*(flash?flash*3300:near?245:charge*160)
  sound.flight(near?.pos)
 }
 function prepare(){
  draw(new V(),1,palette.wingorb)
  veil.setColorAt(0,tint.setHex(0xffffff));veil.count=1
 }
 return {contact,observe,retire,space(hooks:typeof orbit){orbit=hooks},splash(p:T.Vector3){
   world.motion.hit(p.x,p.y,p.z,3.5)
   sound.play('vaporhit','combat',.88,1,p,1400)
   for(let i=0;i<(low?20:82);i++){
    const r=8+Math.random()*31
    puff(p,new V(Math.cos(i*2.4)*r,20+Math.random()*54,Math.sin(i*2.4)*r),3+Math.random()*9,i%2?0x9cd9de:0xe4ffff,1.2+Math.random()*.8,true)
   }
 },trail:(p:T.Vector3,speed=28)=>{
   const a=Math.min(1,speed/690),r=4+a*Math.min(100,camera.position.distanceTo(p)*.004)
   puff(p,new V(5,3,1),r,p.y>3000?0xffbb73:0x93f4ff,.45+a*.36)
   if(!low&&a>.7)puff(p,new V(10,0,-2),r*1.4,0x94a2ab,1.7)
 },step,send,aim,clear,prepare,ready:()=>clock+.0001>=next,resetHold(){next=clock},charge(p:T.Vector3,n:number){charger.copy(p);charge=n},
  report:()=>({launches,landings,remote:remote.size,paths:[...remote].map(([id,q])=>({id,at:q.pos.toArray()})),flight:dots.map(o=>({family:o.volley.family,at:o.pos.toArray(),age:o.age})),hits,particles:mist.length})}
}
export type Plasma=ReturnType<typeof plasma>

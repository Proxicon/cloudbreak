import {breeze,grass} from './growth'
import {batch} from './forge'
import {sound} from './audio'
import * as T from 'three'
import {piece as part,group} from './models'
import {clamp,hash,shore,damZ,damX} from './terrain-data'
import {dives} from './tides'
import type {createWorld} from './world'
import type {expedition} from './expedition'
const ball=new T.SphereGeometry(1,20,13),fin=new T.ConeGeometry(1,1,12),ring=new T.TorusGeometry(1,.08,8,32),V=T.Vector3
export const journal=[
 ['River bass','Real fish • Bass hide among plants to surprise their food.','🐟'],
 ['Prismfin','Ocean World • Its rainbow tail helps friends follow in the dark.','🐠'],
 ['Lantern jelly','Ocean World • It blinks a tiny blue welcome.','🪼'],
 ['Reefback','Ocean World • A little garden grows on its shell.','🐢']
]
export function reef(scene:T.Scene,cam:T.PerspectiveCamera,w:ReturnType<typeof createWorld>,trip:ReturnType<typeof expedition>,p:T.Vector3,notify:(s:string)=>void,save:()=>void){
 const root=group(scene),shoal=group(root),ruins=group(root),bed=w.heightAt,sea=w.water
 // The WebGL program key includes the number of visible lights. Keep this
 // lamp outside the culled reef so crossing the waterline or changing seats
 // never recompiles the whole scene. Only the uniform changes.
 const beam=new T.PointLight(0x85fff6,0,52,1.4)
 scene.add(beam)
 const fish=Array.from({length:18},(_,i)=>{
  const body=group(shoal),type=i<5?0:i<13?1:i===17?3:2
  body.name=journal[type][0]+' '+i
  const flippers:T.Group[]=[]
  const c=[0x92b847,0xff8441,0x64fdf4,0x41b5ab][type]
  if(type===2){
   part(body,c,0,0,0,.78,.56,.78,ball,true)
   for(let i=0;i<3;i++)part(body,i%2?0xf490ff:0x50aff8,0,-i*.13,0,.76-i*.043,.76-i*.043,.76,ring,true).rotation.x=Math.PI/2
   for(let a=0;a<7;a++)part(body,a%2?0xff69f4:0x77aaff,.5*Math.sin(a),-.72,.5*Math.cos(a),.044,.92,.044,ball,true)
  }else if(type===3){
   // Reefbacks row from the shoulders. The small rear pair steers on the recovery stroke.
   part(body,0x9cb475,0,-.12,0,1.04,.34,.74,ball)
   part(body,0x144f50,-.06,.08,0,1.06,.5,.78,ball)
   part(body,0x429071,.87,.02,0,.57,.24,.25,ball)
   part(body,0x68b48d,1.28,.12,0,.45,.29,.34,ball)
   part(body,0xd6bd7a,1.56,.05,0,.24,.105,.235,ball)
   for(const side of [-1,1]){
    part(body,0x10202f,1.39,.21,.303*side,.083,.089,.052,ball)
    part(body,0xffffff,1.42,.243,.345*side,.021,.021,.016,ball,true)
    for(let i=0;i<5;i++){
     const x=-.79+.36*i,z=Math.sqrt(1-x*x)
     part(body,0xd2b852,x,.082,.698*side*z,.219,.112,.095,ball)
     part(body,i%2?0x287873:0x358875,x,.361*z,.35*side*z,.263,.168,.254,ball)
    }
    for(const front of [true,false]){
     const joint=group(body)
     joint.position.set(front?.55:-.68,-.094,side*(front?.48:.39))
     part(joint,0x419482,-.23,-.1,.5*side,.29,.117,.72,ball).rotation.y=-side*.46
     part(joint,0x97c480,-.48,-.11,.98*side,.113,.071,.25,ball).rotation.y=-side*.53
     if(!front)joint.scale.setScalar(.63)
     batch(joint,false);flippers.push(joint)
    }
   }
   for(let j=0;j<7;j++){
    const x=j*.15-.52
    part(body,j%2?0xe5b270:0xfe79af,x,.58,Math.sin(j*2)*.16,.091,.21+(j%3)*.077,.085,ball).rotation.z=-x*.72
   }
  }else{
   part(body,c,0,0,0,1,.48,.35,ball)
   part(body,0xffdf95,0,.15,0,.78,.46,.36,ball)
   for(const k of [-1,1]){
    part(body,0x081731,.75,.09,.21*k,.095,.095,.095,ball)
    part(body,c,.05,-.14,.5*k,.46,.09,.24,ball).rotation.y=k*.47
    if(type===1)for(let j=0;j<3;j++)part(body,0x0eaecf,j*.34-.46,0,k*.327,.094,.4,.07,ball)
   }
   for(const side of [-1,1]){
    part(body,0x163945,.51,-.03,side*.34,.037,.17,.025,ball).rotation.z=-.29
     part(body,0xe9e6ad,-.04,-.16,side*.321,.72,.048,.046,ball)
     for(let j=0;j<5;j++)part(body,type===1?0xffdda3:0x407449,-.74+j*.19,.43,.03*side,.124,.23+j*.021,.053,fin).rotation.z=.58
   }
  }
  batch(body,false)
  const tail=group(body);tail.position.x=-.79
  for(const k of [-1,1])part(tail,c,-.38,k*.17,0,.49,.15,.085,ball).rotation.z=-k*.43
  batch(tail,false)
  tail.visible=type<2
  return {body,tail,type,flippers}
 })
 const kelp=breeze(w.modern,0xffffff,1.08,0,1.45,1.28)
 const greens=new T.InstancedMesh(grass(2,true),kelp.mat,1600)
 greens.frustumCulled=false;root.add(greens)
 const motes=new T.InstancedMesh(new T.SphereGeometry(1,5,4),new T.MeshBasicMaterial({color:0x9affeb}),154)
 motes.frustumCulled=false;root.add(motes)
 const anchor=new V(),tmp=new T.Object3D(),rgb=new T.Color()
 const blooms=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({emissive:0x471831,emissiveIntensity:.65}),1500)
 blooms.frustumCulled=false;root.add(blooms)
 const arch=group(ruins),archX=83,archZ=472
 const stone=new T.DodecahedronGeometry(1,0)
 for(const k of [-1,1]){
  part(arch,0x285461,14*k,4,0,5,15,8,stone)
  part(arch,0x357787,12*k,12.6,0,4.8,6,6,stone)
  for(let j=0;j<6;j++)part(arch,j%2?0xfd82d8:0x68ffd3,12*k,6+j*.85,6,.51,.4,.45,ball,true)
 }
 part(arch,0x2b5866,0,17,0,17,3.1,7,stone)
 for(let i=0;i<7;i++)part(arch,0x44f2c5,i*1.6-4.8,15.3,4,.29,2.3,.28,fin,true).rotation.x=3.14
 function rock(x:number,y:number,z:number){
  const dx=Math.abs(x-archX),dy=y-arch.position.y
  return Math.abs(z-archZ)<10&&dx<20&&(dy>9.15&&dy<22.5||dx>6.55&&dy<20)
 }
 function overhead(x:number,y:number,z:number){return Math.abs(z-archZ)<17&&Math.abs(x-archX)<24&&y<arch.position.y+22.5}
 const sites=dives.map(([x,z],i)=>{
  const g=group(ruins)
  const c=[0xff952f,0x5efff1,0xfe80ff][i]
  for(let j=0;j<9;j++){
   const a=j*.698,h=3+hash(i,j,4)*6
   if(i===0){
    part(g,0x894433,-13,h*.28,j*2-9,.45,h,.65).rotation.z=-.4
    part(g,0xd4944c,-8,h*.3,j*2-9,.38,h,.57).rotation.z=.3
   }else{
    part(g,0x315164,Math.cos(a)*13,h/2-2,Math.sin(a)*13,1.36,h+3,1.4)
    part(g,c,Math.cos(a)*13,h-.38,Math.sin(a)*13,1.44,.22,1.44,undefined,true)
   }
  }
  if(!i){part(g,0x5b3530,-11,1,0,4,1.23,12,ball);part(g,0xb5a891,-11,5,0,.32,15,.31).rotation.z=.24}
  const halo=part(g,c,0,1,0,3.2,3.2,3.2,ring,true)
  const guard=group(g)
  part(guard,0x7630ac,0,0,0,2,1.9,2,ball)
  for(let j=0;j<8;j++)part(guard,0xff76db,1.7*Math.cos(j*.785),-1.64,1.7*Math.sin(j*.785),.4,1.6,.44,ball)
  for(const k of [-1,1])part(guard,0xffdf63,.7*k,.3,1.82,.39,.51,.24,ball,true)
  return {g,halo,guard,x,z}
 })
 let encounter=-1,stamp='',time=0,hold=0,grace=5,sample=-1,match=-1,scan=0,closing=-1,alarm='',sonar='',target=-1
 function visible(pos:T.Vector3,eye:T.Vector3){
  const q=new V()
  for(let j=1;j<12;j++){
   q.lerpVectors(eye,pos,j/12)
   if(q.y<=bed(q.x,q.z)||trip.planet===6&&rock(q.x,q.y,q.z)||(!trip.away&&Math.abs(q.z-damZ)<12&&Math.abs(q.x-damX)<126))return false
  }return true
 }
 function update(dt:number,low:boolean){
  kelp.now.value=time
  const s=trip.state,seaState=s.sea,sub=seaState.pilot===1
  const depth=sea(p.x,p.z)-p.y,wet=depth>-.8&&p.y-bed(p.x,p.z)>.12
  time+=dt;hold=Math.max(0,hold-dt);grace=Math.max(0,grace-dt)
  if(!sub)scan=0
  root.visible=wet||trip.planet===6&&p.y<65
  beam.intensity=sub&&root.visible?146:0
  match=closing=target=-1;alarm=sonar=''
  if(!root.visible)return
  ruins.visible=trip.planet===6
  if(ruins.visible)arch.position.set(archX,bed(archX,archZ),archZ)
  let best=Infinity
  if(ruins.visible)sites.forEach(({g,halo,guard,x,z},j)=>{
   const treasure=trip.finds[15+j]
   const v=treasure.position
   g.position.set(x,v.y,z)
   halo.visible=guard.visible=treasure.visible
   if(!treasure.visible)return
   halo.rotation.y=.48*Math.sin(time*.7)
   const d=v.distanceTo(p)
   guard.position.set(Math.sin(time*.8+j)*8,3+Math.sin(time),Math.cos(time*.8+j)*6)
   guard.lookAt(p)
   if(d<best){
    target=j;best=d
    const diff=v.clone().sub(p),deg=(Math.atan2(diff.x,-diff.z)*180/Math.PI+360)%360
    sonar='◆ '+Math.round(d)+' m  •  '+Math.round(deg)+'°  •  depth '+Math.round(.6-v.y)+' m'
    if(d<49&&sub&&visible(v,p)){
     if(grace<=0&&encounter!==j) sound.play('whale','environment',.56,.8,v,118,7)
     // Resolve the guardian once per approach. A grace timer expiring while
     // the pilot reads the pickup prompt must never turn E into an exit.
     if(d<23&&encounter!==j){
      encounter=j
      if(grace<=0){hold=1.5;grace=17;sound.play('shield','combat',.65,.72);sound.play('scan','interface',.49,.61,undefined,110,.2,true);sound.play('boom','music',.24,.91)}
     }
     alarm=hold?'🛑 Hold on!':grace>0||encounter===j?'Free to explore':'⚠ Guardian ahead'
     if(d<13&&!hold)closing=j
    }
   }
  })
  if(best>56)encounter=-1
  const eye=cam.position,dir=cam.getWorldDirection(new V())
  beam.position.copy(eye).addScaledVector(dir,5)
  const salt=trip.planet===6||p.z>shore(p.x)-5
  const key=[w.seed(),Math.floor(p.x/36),Math.floor(p.z/36),salt,low].join('/')
  if(key!==stamp){
   stamp=key;greens.count=blooms.count=0
   for(let i=0;i<(low?80:205);i++){
    const x=p.x+150*(hash(i,3,w.seed())-.5),z=p.z+150*(hash(i,7,w.seed())-.5),y=bed(x,z),d=sea(x,z)-y
    if(d<1||d>600||trip.planet===6&&dives.some(([a,b])=>Math.hypot(a-x,b-z)<12))continue
    const a=hash(i,1,5)
    const hue=!salt?.24:d>145?.53+a*.38:a<.45?.36+a*.27:.905+.22*a
    for(let j=0;j<6;j++){
     const size=Math.min(d*.33,.34+hash(i,j,7)*(d>30?4.6:1.5))
     tmp.position.set(x+.43*Math.cos(j),y-.025,z+.45*Math.sin(j))
     tmp.rotation.set(Math.sin(j)*.46,j,Math.cos(j)*.46)
     tmp.scale.set(.11+size*.08,size,.14+size*.06);tmp.updateMatrix()
     greens.setColorAt(greens.count,rgb.setHSL(hue,.83,d>145?.66:.42+j*.035))
     greens.setMatrixAt(greens.count++,tmp.matrix)
     if(salt&&a>.33){
      tmp.position.x+=Math.cos(j)*size*.3;tmp.position.z+=Math.sin(j)*size*.3;tmp.position.y=y+size*1.24
      const rad=.21+.23*hash(i,j,5)
      tmp.scale.set(rad*1.55,rad*.72,rad*1.2)
      tmp.updateMatrix()
      blooms.setColorAt(blooms.count,rgb.setHSL(d>120?.6+a*.36:.84+a*.26,.94,.55))
      blooms.setMatrixAt(blooms.count++,tmp.matrix)
     }
    }
   }
   blooms.instanceMatrix.needsUpdate=true;if(blooms.instanceColor)blooms.instanceColor.needsUpdate=true;greens.instanceMatrix.needsUpdate=true;if(greens.instanceColor)greens.instanceColor.needsUpdate=true
  }
  if(sub&&dt>0){
   const towards=cam.getWorldDirection(new V())
   const aim=p.clone().addScaledVector(towards,13)
   anchor.lerp(aim,Math.min(dt*.72,1))
  }
  const deep=depth>90
  shoal.visible=wet;motes.visible=depth>1
  if(!wet)return
  if(!anchor.length()||anchor.distanceTo(p)>43||!shoal.userData.init||shoal.userData.seed!==w.seed()){
   anchor.copy(p).addScaledVector(dir,14);shoal.userData.init=true;shoal.userData.seed=w.seed()
  }
  let min=.88
  fish.forEach(({body,tail,type,flippers},i)=>{
   body.visible=type===0?!salt:salt&&(type===2?depth>18:!deep)
   if(!body.visible)return
   const a=time*(type===3?.24:.46)+i*.74,r=6+i%5
   const x=anchor.x+r*Math.cos(a),z=anchor.z+r*Math.sin(a)
   const floor=bed(x,z),surface=sea(x,z),scale=type===3?2.2:type===2?.82:.63
   const y=clamp(anchor.y+Math.sin(a*1.43)*3,floor+scale+1,surface-scale)
   if(y<floor+scale||trip.planet===6&&rock(x,y,z)||Math.hypot(p.x-x,p.z-z)<(type===3?7:4)){body.visible=false;return}
   body.position.set(x,y,z);body.rotation.y=-a-1.57;tail.rotation.y=.53*Math.sin(time*8+i);body.rotation.z=.085*Math.sin(time*3+i);if(type===2)body.rotation.y=time*.46+i
   if(type===3)flippers.forEach((joint,index)=>{
    const side=index<2?-1:1,phase=time*2.2+(index%2)*1.54
    joint.rotation.x=side*Math.sin(phase)*.59
    joint.rotation.y=side*(Math.cos(phase)*.28-.12)
   })
   else if(type<2)body.rotation.y+=Math.sin(time*8+i-.68)*.09
   body.scale.setScalar(scale*clamp((43-body.position.distanceTo(p))/8,0,1));if(type===2)body.scale.y*=.95+.17*Math.sin(3.9*time+i)
   if(sub&&body.scale.x>.12&&body.position.distanceTo(p)<23)
    sound.play(type===3?'whale':type===2?'ballast':'paddle','environment',type===3?.42:.21,[.82,1.2,1.45,1][type],body.position,35,type===3?14:7)
   if(sub&&scan>0){
    const v=body.position.clone().sub(eye),confidence=v.normalize().dot(dir)
    if(confidence>min&&eye.distanceTo(body.position)<32&&visible(body.position,eye)){match=type;min=confidence}
   }
  })
  if(scan>0){
   if(match>=0)sample=match
   match=sample;scan=Math.max(0,scan-dt)
   if(!scan){
    if(match<0){sound.play('menu','interface',.34,.65);notify('Centre a fish in the window • R to scan')}
    else{
     const fresh=!seaState.journal.includes(match)
     if(fresh){seaState.journal.push(match);save();if(seaState.journal.length===4)sound.play('reward','music',.6,.78)}
     notify('★ '+journal[match][0]+' • N for journal');sound.play(fresh?'reward':'menu','interface',fresh?.56:.4,1.16)
    }
   }
  }
  if(motes.visible){
   for(let i=0;i<motes.count;i++){
    tmp.position.set(p.x+60*(hash(i,5,8)-.5),p.y+30*((hash(i,5,3)+time*.049)%1-.5),p.z+60*(hash(i,5,2)-.5))
    tmp.scale.setScalar(.012+.051*hash(i,8,6));tmp.updateMatrix();motes.setMatrixAt(i,tmp.matrix)
   }motes.instanceMatrix.needsUpdate=true
  }
 }
 return {update,rock,overhead,get alarm(){return alarm},get held(){return hold>0},get sonar(){return sonar},get target(){return target},get collect(){return closing},get scanning(){return scan},
  reset(){encounter=-1;hold=0;grace=6;stamp='';scan=0;anchor.setScalar(0)},scan(){sample=-1;scan=.8;sound.play('scan','interface',.44)}}
}

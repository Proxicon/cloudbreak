import * as T from 'three'
import {backpack} from './burner'
import {exhaustLight} from './jet-light'
import {layer,Au,metal} from './forge'
import {foundry} from './armour'
import {boot,glove,helmet,lamp,limb,cuirass,packFrame,bones} from './eva'
import type {Gait} from './gait'
import {communicator} from './wrist-call'

const V=T.Vector3
const marker=new T.BoxGeometry(.03,.042,.006)
// Direct WebGL multiplies the enamel tint by the per-vertex colour.
marker.setAttribute('color',new T.BufferAttribute(new Float32Array(marker.attributes.position.count*3).fill(1),3))
const up=new V(0,1,0)
const {clamp,damp}=T.MathUtils

export function explorer(scene:T.Object3D,pilot?:{id?:string,color:string,suit:number,mark:number}){
 const body=layer(scene,'Scout • explorer'),suit=layer(body,'EVA • pressure shell')
 const shell=layer(suit,'Cuirass'),head=layer(suit,'Helmet'),pack=layer(suit,'Flight unit')
 const fit=pilot?.suit ? .88 : 1
 const factory=foundry()
 shell.scale.set(fit,1,pilot?.suit ? .94 : 1)
 pack.scale.set(fit,1,1)
 head.position.set(0,.748,.012)
 head.scale.setScalar(.884)
 factory.mount(shell,'Armour',cuirass)
 factory.mount(head,'Sun shield',helmet)
 factory.mount(pack,'Plasma flight pack',packFrame)
 const jets=backpack(pack),exhaust=exhaustLight(pack)
 // The four identification bars remain readable above and between the
 // nozzles, even when independent exhaust paint has been selected.
 const marks:T.Group[]=[]
 for(const face of [-1,1]){
  const id=layer(face>0?shell:pack,'Pilot mark')
  marks.push(id)
  for(let j=0;j<4;j++){
   const bit=((pilot?.mark??1)-1)&(1<<j)
   const bar=new T.Mesh(marker,bit?metal(Au):factory.enamel)
   bar.position.set(face*(j-1.5)*.041,face>0?.417:.337,face>0?.314:-.46)
   id.add(bar)
  }
 }
 const lamps=[new V(),new V()]
 let wristPanel:ReturnType<typeof communicator>|undefined
 const limbs=[-1,1].map(side=>{
  const links=['Upper arm','Forearm','Thigh','Shin'].map((part,i)=>{
   const g=layer(body,part+' '+side)
   factory.mount(g,g.name,a=>limb(a,i,side))
   return g
  })
  const hand=layer(body,'Glove '+side),foot=layer(body,'Boot '+side)
  factory.mount(hand,hand.name,a=>glove(a,side))
  factory.mount(foot,foot.name,a=>boot(a,side))
  return {side,links,hand,foot,points:Array.from({length:6},()=>new V())}
 })
 const swimmer={helmet:new V(),chest:new V(),paint:new T.Color(),exhaust:exhaust.state,
  limbs:limbs.flatMap(()=>[new V(),new V(),new V()])}
 // WebGL projects wave-broken strips onto the free surface. Native water
 // traces the head, torso, limbs and flames from the current pose.
 const sheen=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({transparent:true,opacity:.42,depthWrite:false}),96)
 sheen.frustumCulled=false;sheen.visible=false;sheen.renderOrder=2;scene.add(sheen)
 const strip=new T.Object3D(),axis=new V(),bend=new V(),bodyColour=new T.Color()
 let clock=0,tilt=0,spread=0,lean=0,current=''
 function pose(dt:number,p:T.Vector3,atv:T.Object3D|undefined,yaw:number,onFoot:boolean,walk:number,turn:number,level:number,swim:boolean,eye:T.Vector3,low=false,flight=false,fall=false,color=pilot?.color,accent='flame',gust=0,flare=0,native=false,lit=false,pitch=0,gait?:Gait,
   surface?:{rotation:T.Quaternion,offset:T.Vector3,compression:number},call?:{lift:number,tap:number,called:boolean,miner?:boolean},exterior=false){
  const hail=call?.lift??0,tap=call?.tap??0
  if(wristPanel)wristPanel.face.visible=false
  body.visible=onFoot||!!atv;head.visible=!!atv||!!pilot||flight||exterior;sheen.visible=false
  if(!body.visible){exhaust(accent,0);return}
  clock+=dt
  const ink=color??'#279baf'
  if(ink!==current){
   current=ink
   factory.enamel.color.set(ink)
   swimmer.paint.copy(factory.enamel.color)
  }
  const distance=eye.distanceTo(p)
  factory.update(distance,lit)
  for(const id of marks)id.visible=distance<(id.visible?12:10)
  const flow=jets(dt,clock,flight,!swim&&!fall&&!atv&&(flight||!low&&!!pilot),accent)
  body.position.copy(atv?atv.position:p)
  if(!surface&&!atv&&gait?.grounded)body.position.y-=gait.drop
  if(atv)body.quaternion.copy(atv.quaternion)
  else body.rotation.set(0,yaw+Math.PI,0)
  if(surface){
   body.quaternion.premultiply(surface.rotation)
   body.position.add(surface.offset)
  }
  if(!pilot&&!atv&&!flight){
   // Keep the collar behind the solo eye, even on a downward swim stroke.
   const setback=swim?1.08:.316
   body.position.addScaledVector(axis.set(0,0,-1).applyQuaternion(body.quaternion),setback)
  }
  spread=damp(spread,fall?1:0,flare?7:10,dt)
  const weight=flight||fall||swim||atv||flare?0:gait?.weight??walk
  const phase=gait?.phase??clock*2.7
  const compression=Math.max(gait?.compression??0,surface?.compression??0)
  const airborne=gait?.last==='air'&&!fall&&!swim&&!flight&&!atv
  const load=Math.cos(phase*Math.PI)*weight
  // Flight uses signed longitudinal speed. Ease the arms and legs through
  // the hover stance with the shell instead of snapping at a reversal.
  lean=flight&&!flare?damp(lean,clamp(walk,-1,1),10,dt):0
  const lift=.033*weight*(1-Math.cos(phase*2*Math.PI))*.5
  suit.position.set(load*.023,atv?1.94:swim?1.06:.924+lift-compression*.127,atv?-.42:0)
  tilt=damp(tilt,flare?-.11:fall?1.31+.045*Math.sin(clock*3):atv?.25:flight?.055+lean*.715:swim?1.12:
   .035+.12*weight+.13*compression+.15*Math.min(gust,1),flare?7:13,dt)
  suit.rotation.set(tilt,-.095*load,atv?-turn*.13:load*.026)
  head.rotation.set(atv?-.18:-tilt-clamp(pitch,-.56,.62),turn*.19+.095*load,0)
  suit.updateMatrix()
  head.updateWorldMatrix(true,false)
  exhaust(accent,flight?flow:0)
  for(let i=0;i<2;i++)lamps[i].set((2*i-1)*lamp.x,lamp.y,lamp.z).applyMatrix4(head.matrixWorld)

  const hose=pilot?.id&&scene.parent?.userData.hosePitch?.get(pilot.id)

  for(const {side:s,links,hand,foot,points} of limbs){
   const [arm,elbow,wrist,hip,knee,ankle]=points
   arm.set(.35*s*fit,.443,0).applyMatrix4(suit.matrix)
   hip.set((.162*fit+.012)*s+suit.position.x,suit.position.y,0)
   const swing=load*s,stroke=s*Math.sin(clock*6)
   elbow.set(s*.422*fit,arm.y-.29,-.025-swing*.171)
   wrist.set(.472*s*fit,elbow.y-.264,.154-swing*.235)
   // The boot travels backwards at ground speed through the support
   // interval. Longer powered strides spend more time in the air.
   const u=(phase+(s<0?1:0))%2
   const length=Math.min(2.52,.84+.165*(gait?.speed??4))
   const contact=Math.min(.86,.68/length)
   const travel=clamp((u-contact)/(2-contact),0,1)
   const offset=weight*(u<contact?(contact*.5-u)*length:-.34*Math.cos(Math.PI*travel))
   const rise=weight*Math.sin(Math.PI*travel)
   ankle.set(.183*s*fit+offset*(gait?.side??0),.13+rise*.186,.022+offset*(gait?.forward??1))
   if(airborne)ankle.set(.19*s,.207+(s>0?.08:0),s*.123)
   // Solve the knee along the bend plane of the two leg segments.
   axis.subVectors(ankle,hip)
   const reach=axis.length()
   axis.normalize()
   bend.set(.13*s,0,1)
   bend.addScaledVector(axis,-bend.dot(axis)).normalize()
   const along=(reach*reach+bones[2]**2-bones[3]**2)/(2*reach)
   knee.copy(hip).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(.0025,bones[2]**2-along**2)))
   if(atv){
    elbow.set(.56*s,2.12,-.14);wrist.set(.71*s,2.25,.31)
    knee.set(.71*s,1.46,.18);ankle.set(.88*s,.83,-.13)
   }else if(swim){
    elbow.set(.53*s,1.19,.68+.18*stroke)
    wrist.set((.42-.13*stroke)*s,1.21+Math.cos(clock*6)*.13,1.01+.31*stroke)
    knee.set(.17*s,1.08,-.35);ankle.set(.18*s,1+stroke*.17,-.84)
   }else if(flight){
    const sway=.027*Math.sin(clock*2.3)
    elbow.set(.47*s,1.02+sway,-.07+.27*lean)
    wrist.set(.52*s,.84+sway,.23+.27*lean)
    knee.set(.21*s,.56,.13-.25*lean)
    const reverse=Math.max(0,-lean)
    ankle.set(.24*s,.22+.16*Math.max(0,lean)+.065*reverse,-.115-.38*lean+.13*reverse+sway)
   }
   if(flare){
    const extend=T.MathUtils.smoothstep(flare,1,9)
    knee.lerp(bend.set(.2*s,.51,.17),extend)
    ankle.lerp(bend.set(.19*s,.13,.08),extend)
   }
   if(spread>.01){
    const flutter=.046*Math.sin(4.2*clock+s)
    elbow.lerp(bend.set(.59*s,1.04+flutter,.32),spread)
    wrist.lerp(bend.set(.78*s,1.13+flutter,.61),spread)
    knee.lerp(bend.set(.32*s,.86,-.37),spread)
    ankle.lerp(bend.set(.42*s,1.16-flutter,-.65),spread)
   }
   if(hail){
    elbow.lerp(bend.set(.41*s,1.1,.22),hail)
    wrist.lerp(s>0?bend.set(.09,1.39,.435):bend.set(.06,1.57-.072*tap,.45),hail)
    if(s>0){
     wristPanel??=communicator(body)
     wristPanel.face.visible=true
     wristPanel.face.position.copy(wrist).add(bend.set(.045,.084,-.055))
     wristPanel.face.rotation.set(-2.08,.44,.1)
     wristPanel.light(tap,!!call?.called,call?.miner)
    }
   }
   if(s<0&&typeof hose==='number'&&!atv&&!hail){
    // The nozzle sits another 32 cm beyond the glove. Use the same local
    // grip on foot, in a hover and while moving between two plantings.
    elbow.set(-.414,1.04+.12*Math.sin(hose),.085)
    wrist.set(-.31,1.23+.33*Math.sin(hose),.33*Math.cos(hose))
   }
   hand.position.copy(wrist);foot.position.copy(ankle)
   hand.rotation.z=s>0?-hail*1.22:hail*.44
   hand.rotation.x=atv?-.88:swim?-1.26:-.13-swing*.23
   if(s<0&&typeof hose==='number'&&!atv&&!hail)hand.rotation.x=-1.21-hose
   foot.rotation.x=spread>.02?1.67*spread:flight&&!flare?.53+lean*.33:swim?1.13:atv?-.16:rise*.39
   for(let i=0;i<4;i++){
    const m=links[i],j=i<2?i:i+1
    m.position.lerpVectors(points[j],points[j+1],.5)
    axis.subVectors(points[j],points[j+1])
    const w=pilot?.suit ? .91 : 1
    m.scale.set(w,axis.length()/bones[i],w)
    m.quaternion.setFromUnitVectors(up,axis.normalize())
   }
  }
  if(low&&!flight||eye.y<=level||Math.abs(level-body.position.y)>(flight?9:1.6))return
  head.localToWorld(swimmer.helmet.set(0,0,0))
  suit.localToWorld(swimmer.chest.set(0,.33,0))
  limbs.forEach(({points},i)=>{
   for(const [j,index] of [2,4,5].entries())swimmer.limbs[3*i+j].copy(points[index]).applyMatrix4(body.matrixWorld)
  })
  if(native)return swimmer
  const height=eye.y-level
  sheen.count=0
  bodyColour.copy(swimmer.paint).multiplyScalar(.54)
  function streak(source:T.Vector3,r:number,half:number,rows:number,ink:T.Color){
   for(let j=0;j<rows;j++){
    const u=(j+.5)*2/rows-1,above=source.y+half*u-level
    if(above<=0)continue
    const k=height/(height+above),wave=Math.sin(j*2.7+clock*3)
    strip.position.lerpVectors(eye,source,k);strip.position.y=level+.025
    strip.position.x+=.035*wave
    strip.rotation.y=Math.atan2(eye.x-source.x,eye.z-source.z)
    strip.scale.set(r*2*k*Math.sqrt(1-u*u),1,1.85*half/rows*k*k*eye.distanceTo(source)/height)
    sheen.setColorAt(sheen.count,ink)
    strip.updateMatrix();sheen.setMatrixAt(sheen.count++,strip.matrix)
   }
  }
  streak(swimmer.helmet,.31,.3,12,bodyColour)
  streak(swimmer.chest,.41,.45,12,bodyColour)
  for(const pt of swimmer.limbs)streak(pt,.14,.22,6,bodyColour)
  if(exhaust.state.gain)for(const {root,tip} of exhaust.state.ports){
   for(let i=0;i<3;i++)streak(bend.lerpVectors(root,tip,(i+.5)/3),.16-i*.02,.23,6,exhaust.state.tint)
  }
  sheen.visible=sheen.count>0;sheen.instanceMatrix.needsUpdate=true
  if(sheen.instanceColor)sheen.instanceColor.needsUpdate=true
 }
 return Object.assign(pose,{lamps,exhaust:exhaust.state,casters:[body,suit,head,...limbs.map(l=>l.foot)]})
}

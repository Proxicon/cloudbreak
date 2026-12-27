import {sound} from './audio'
import * as T from 'three'
import {group,piece as b} from './models'
import {fleetNames} from './tides'
import {Au,carbon,joint,Ti,nickel,windowBlue,ice,softCube,line,panel,oval,loft,layer,batch,range,ring as collar} from './forge'
const cream=Ti,ink=joint,navy=carbon,steel=nickel,orange=0xd66022,gold=Au,light=ice,glass=windowBlue
const ball=new T.SphereGeometry(1,24,16),rod=new T.CylinderGeometry(1,1,1,20),ring=new T.TorusGeometry(1,.12,8,32),cone=new T.ConeGeometry(1,1,14)
const sides=[-1,1]
function pivot(parent:T.Object3D,x:number,y:number,z:number){
 const g=group(parent);g.position.set(x,y,z);return g
}
function rim(g:T.Group,x:number,y:number,z:number,r:number,c:number,side=false){
 const m=b(g,c,x,y,z,r,r,r,ring);if(side)m.rotation.y=Math.PI/2;return m
}
function wheel(g:T.Group,x:number,y:number,z:number,r:number){
 const q=pivot(g,x,y,z)
 b(q,ink,0,0,0,r,r*.6,r,rod).rotation.z=Math.PI/2
 rim(q,0,0,0,r,steel,true)
 for(let j=0;j<8;j++){
  const a=j*Math.PI/4
  b(q,gold,0,Math.sin(a)*r,Math.cos(a)*r,.48*r,.3*r,.32*r).rotation.x=-a
 }
 b(q,steel,0,0,0,r*.48,r*.9,r*.48,rod).rotation.z=Math.PI/2
 return q
}
function prop(g:T.Group,x:number,y:number,z:number){
 const rotor=pivot(g,x,y,z)
 rim(g,x,y,z,.62,navy)
 for(let i=0;i<4;i++){
  const a=pivot(rotor,0,0,0);a.rotation.z=i*Math.PI/2
  b(a,gold,0,.31,0,.13,.31,.06,ball).rotation.y=.45
 }
 b(rotor,cream,0,0,0,.18,.18,.2,ball)
 return rotor
}
// All stations are in metres, facing -Z. The origin is the calm waterline.
function boat(g:T.Group){
 const shell=layer(g,'Anchor • flared hull'),rails=layer(g,'Bulwarks'),trim=layer(g,'Anchor fittings')
 range(rails,189,60);range(trim,91,43)
 loft(shell,navy,[[-9,1.58,.045,.69],[-8.06,1.17,.86,1.42],[-5.7,.82,2.21,1.56],[-2,.76,3.24,1.58],[2,.71,3.45,1.53],[6.34,.63,3.06,1.43],[8.87,.61,2.58,1.28],[9,.69,2.46,1.16]],.51,36)
 loft(shell,Ti,[[-8.99,2.11,.06,.22],[-8.1,2.33,1.03,.32],[-5.7,2.14,2.45,.34],[-2,2.06,3.29,.31],[2,1.95,3.5,.34],[6.34,1.82,3.15,.32],[8.96,1.72,2.63,.3]],.53)
 loft(shell,nickel,[[-5.3,2.42,.75,.19],[-3.38,2.71,1.94,.75],[.4,2.71,2.37,.96],[4.52,2.67,2.15,.83],[5.74,2.43,1.74,.49]],.49)
 loft(shell,glass,[[-3.88,3.27,1.45,.19],[-2.43,3.82,1.94,.83],[.86,3.87,2.07,.84],[3.46,3.86,1.98,.71],[4.07,3.62,1.57,.54]],.48)
 loft(shell,Ti,[[-3.18,4.45,1.48,.097],[-1.84,4.65,2.11,.22],[1.87,4.72,2.22,.26],[4.35,4.56,1.8,.19]],.55)
 panel(shell,navy,0,2.05,6.99,3.4,.39,2.48)
 for(let i=0;i<6;i++)panel(rails,steel,0,2.27,6.02+i*.36,3.19,.062,.21,0)
 // A swept saddle ties the lens to the pressure hull above the glazing.
 loft(shell,Ti,[[-6.42,2.79,.19,.14],[-5.88,2.57,.42,.34],[-5.1,2.21,.55,.48],[-4.26,1.97,.69,.35],[-3.14,1.92,.44,.2]],.78,24)
 for(const side of sides)line(detail,Au,[[side*.32,2.75,-5.86],[side*.52,2.37,-5.03],[side*.62,2.08,-4.37],[side*.45,2.04,-3.72]],.033)
 // A recessed coral lens on a fairing forward of the windscreen.
 loft(shell,carbon,[[-7.54,3.14,.28,.24],[-6.7,3.04,.56,.46],[-5.8,2.91,.67,.54],[-5.12,2.77,.29,.18]],.7,24)
 for(const [z,r,c] of [[-7.42,.34,Ti],[-7.5,.29,Au],[-7.56,.21,0xff5364]])collar(shell,c,0,3.16,z,r,1.3)
 oval(shell,0xff8979,0,3.16,-7.56,.19,.19,.05,true)
 const screws:T.Group[]=[]
 for(const k of sides){
  loft(rails,carbon,[[-3.16,2.19,.19,.06,2.52*k],[-.38,2.41,.33,.24,2.85*k],[4.22,2.53,.57,.49,2.62*k],[7.49,2.14,.32,.23,2.61*k],[8.34,2.02,.08,.14,2.53*k]],.62,18)
  line(rails,gold,[[.14*k,1.96,-8.94],[2.46*k,1.92,-5.61],[3.29*k,1.87,-2],[3.43*k,1.78,2],[3.17*k,1.61,6.25],[2.65*k,1.54,8.91]],.063)
  line(rails,gold,[[1.58*k,4.47,-3.11],[2.13*k,4.64,-1.68],[2.21*k,4.72,1.54],[1.87*k,4.49,4.24]],.063)
  for(let i=0;i<4;i++){
   const z=-2.57+i*1.91
   line(trim,steel,[[k*1.92,3.31,z-.24],[k*2.03,4.06,z],[k*1.91,4.61,z+.3]],.092)
   const x=k*[3.02,3.36,3.425,3.35][i]
   oval(trim,glass,x,.96,z,.062,.38,.39)
   collar(trim,Ti,x,.96,z,.38,2.12).rotation.y=Math.PI/2
   oval(trim,ice,x+k*.054,1.03,z,.02,.1,.213,true)
  }
  for(const z of [-6.5,-5,-3.5,-2])panel(trim,Ti,k*(1.9+(z+6.5)*.24),2.68,z,.075,.93,.097,0)
  line(trim,Ti,[[0,3.27,-8.71],[1.93*k,3.22,-6.5],[2.75*k,3.2,-4],[3.02*k,3.13,-2]],.046)
  const emblem=pivot(trim,k*3.25,1.04,4.68);emblem.rotation.y=k*Math.PI/2-.105*k
  collar(emblem,Au,0,.52,0,.136,2)
  line(emblem,Au,[[0,.4,0],[0,-.47,0]],.056)
  line(emblem,Au,[[-.5,-.13,0],[0,-.47,0],[.5,-.13,0]],.066)
  panel(emblem,Au,0,.23,0,.65,.077,.09,0);batch(emblem,false)
  screws.push(prop(g,k*1.46,.02,8.73))
  oval(rails,ice,k*2.36,1.25,8.9,.11,.11,.085,true)
 }
 panel(shell,navy,0,5.16,1,.31,1.34,.45)
 const radar=pivot(g,0,5.87,1)
 for(const k of sides)panel(radar,Ti,k*.7,0,0,1.53,.21,.31).rotation.z=k*.28
 oval(radar,light,0,.08,0,.17,.23,.17,true)
 batch(shell);batch(rails,false);batch(trim,false);batch(radar,false)
 let previous=0
 return (t:number,power:number)=>{radar.rotation.y=t*1.3;screws.forEach((q,i)=>q.rotation.z+=(i?1:-1)*24*power*Math.min(.1,t-previous));previous=t}
}
function bubble(g:T.Group){
 const shell=layer(g,'Bubble • pressure hull'),detail=layer(g,'Viewport seals')
 range(detail,134,51)
 loft(shell,Ti,[[-5.46,.06,1.77,1.54],[-4.82,.11,2.14,1.92],[-2.45,.14,2.33,2.16],[1,.15,2.28,2.19],[3.74,.08,1.99,1.83],[5.81,0,1.23,1.16],[7,0,.39,.46]],.86,40)
 oval(shell,glass,0,.05,-4.78,2.04,1.88,2.22)
 for(const [z,r,c] of [[-5.29,1.98,carbon],[-5.41,1.93,Au],[-4.83,2.07,nickel]]){
   collar(shell,c,0,.09,z,r,1.4).scale.y*=.927
 }
 for(let i=0;i<20;i++)oval(detail,Ti,1.95*Math.cos(i*.314),.08+1.78*Math.sin(i*.314),-5.45,.063,.064,.052)
 // A swept saddle ties the lens to the pressure hull above the glazing.
 loft(shell,Ti,[[-6.42,2.79,.19,.14],[-5.88,2.57,.42,.34],[-5.1,2.21,.55,.48],[-4.26,1.97,.69,.35],[-3.14,1.92,.44,.2]],.78,24)
 for(const side of sides)line(detail,Au,[[side*.32,2.75,-5.86],[side*.52,2.37,-5.03],[side*.62,2.08,-4.37],[side*.45,2.04,-3.72]],.033)
 // A recessed coral lens on a fairing forward of the windscreen.
 loft(shell,carbon,[[-7.54,3.14,.28,.24],[-6.7,3.04,.56,.46],[-5.8,2.91,.67,.54],[-5.12,2.77,.29,.18]],.7,24)
 for(const [z,r,c] of [[-7.42,.34,Ti],[-7.5,.29,Au],[-7.56,.21,0xff5364]])collar(shell,c,0,3.16,z,r,1.3)
 oval(shell,0xff8979,0,3.16,-7.56,.19,.19,.05,true)
 const screws:T.Group[]=[]
 for(const k of sides){
  const x=2.98*k
  panel(shell,carbon,2.18*k,-.63,0,1.58,.57,5.3)
  loft(shell,carbon,[[-4.74,-.25,.14,.18,x],[-4.11,-.36,.62,.77,x],[-1.03,-.41,.77,1.07,x],[2.85,-.52,.75,.97,x],[4.62,-.51,.65,.71,x]],.78,26)
  line(detail,Au,[[x,.07,-4.6],[x,.62,-1],[x,.56,2.39],[x,.13,4.48]],.068)
  line(detail,Ti,[[x+k*.61,-.26,-4],[x+k*.724,-.27,.42],[x+k*.62,-.32,4.25]],.052)
  oval(shell,ice,x,-.31,-4.64,.23,.28,.12,true)
  for(let i=0;i<3;i++){
   const z=i*1.84-2.67,a=k*(2.26-.05*i)
   collar(detail,Au,a,.64,z,.46,1.41).rotation.y=Math.PI/2
   oval(detail,glass,a,.64,z,.15,.43,.43)
   oval(detail,ice,a+k*.13,.76,z,.038,.082,.19,true)
  }
  screws.push(prop(g,x,-.5,4.71))
 }
 for(let j=0;j<5;j++)collar(detail,j===0?Au:nickel,0,0,5.34+j*.27,1.37-j*.18)
 panel(shell,nickel,0,2.18,.54,.86,.72,2.03)
 panel(shell,carbon,0,2.93,.35,.22,1.18,.26)
 panel(shell,Au,.35,3.49,.35,.92,.21,.26)
 oval(shell,0xffd628,.84,3.49,.35,.25,.25,.25,true)
 batch(shell);batch(detail,false)
 let previous=0
 return (t:number,power:number)=>{screws.forEach((q,i)=>q.rotation.z+=(i?1:-1)*Math.min(.1,t-previous)*(3+17*power));previous=t}
}
function titan(g:T.Group,index:number,externalPlume=false){
 const coat=index===2?0x974b27:0x255173
 const hip=pivot(g,0,5.53,0),body=pivot(hip,0,1.8,0),pod=pivot(body,0,2.77,-.3)
 b(hip,ink,0,0,0,3.46,1.22,2.26)
 b(body,navy,0,0,0,5.44,3.72,2.96)
 b(body,coat,0,.22,-.14,5.78,3.32,2.98)
 b(body,ink,0,1.87,0,1.3,.58,1.3,rod)
 b(pod,cream,0,0,0,1.16,1.11,1.17,ball)
 b(pod,glass,0,.08,-.42,1.04,.81,.96,ball)
 rim(pod,0,0,-.9,.88,ink)
 b(pod,light,0,.15,-1.35,1.08,.12,.09,undefined,true)
 // Exposed spine, reactor casing and articulated coolant hoses on the chase side.
 for(let j=0;j<6;j++){
  b(body,steel,0,-1.5+.5*j,1.57,1.13,.36,.55)
  b(body,j%2?light:gold,0,-1.5+.5*j,1.88,.68,.082,.09,undefined,true)
 }
 rim(body,0,.7,1.91,.63,ink)
 b(body,light,0,.7,1.94,.43,.43,.17,ball,true)
 b(pod,ink,0,.03,.99,1.07,.49,.31)
 b(pod,light,0,.06,1.17,.85,.11,.074,undefined,true)
 for(const k of sides){
  b(pod,steel,k*1.04,0,0,.18,.48,.46,ball)
  b(pod,gold,k*1.04,.54,.04,.072,1.13,.068)
  b(pod,light,k*1.04,1.12,.04,.076,.11,.076,ball,true)
 }
 const joints=sides.map(k=>{
  const x=k*1.45
  b(body,cream,x,.2,-1.64,2.49,3.22,.35)
  b(body,ink,x,.97,-1.86,1.94,1.06,.17)
  for(let j=0;j<4;j++)b(body,steel,x,.57+.25*j,-1.99,1.77,.1,.14).rotation.x=.25
  rim(body,x,-.63,-1.91,.64,navy)
  b(body,light,x,-.63,-1.93,.51,.51,.21,ball,true)
  const thigh=pivot(hip,x,0,0),knee=pivot(thigh,0,-2.42,0),ankle=pivot(knee,0,-2.45,0)
  b(thigh,steel,0,-1,0,.7,2.18,.7,rod);b(thigh,coat,0,-1.27,-.28,1.48,1.39,1.36)
  const gear=wheel(knee,k*.77,0,0,.68)
  b(knee,ink,0,-1,0,1.32,2.51,1.36);b(knee,cream,0,-.9,-.57,1.75,2,1.01)
  b(knee,coat,0,-.3,-1.1,1.53,.54,.14)
  b(knee,steel,0,-1.06,.7,.96,1.95,.22)
  b(knee,gold,0,-1.74,.86,1.22,.21,.22)
  for(const side of sides)b(knee,ink,side*.4,-1.05,.88,.13,1.4,.17)
  const ram=b(knee,gold,-k*.72,-1.36,.38,.16,1.7,.16,rod)
  loft(ankle,navy,[[-1.6,-.23,.88,.33],[-1.32,-.19,1.06,.46],[.81,-.17,1.04,.45],[1.27,-.23,.78,.37]],.48,16)
  panel(ankle,steel,0,-.544,-.07,2.03,.216,2.58,.087)
  for(const side of sides){
   line(ankle,gold,[[.92*side,.07,-1.24],[1.04*side,.038,-.4],[1.01*side,.083,.71],[.78*side,.053,1.18]],.046)
   for(let j=0;j<4;j++)panel(ankle,ink,side*.969,-.42,-.99+j*.57,.175,.38,.29,.038)
  }
  batch(ankle,false)
  const toes=[-.73,0,.73].map(t=>b(ankle,steel,t,-.34,-1.66,.62,.47,1.12))
  const arm=pivot(body,k*3.55,1,0),hand=pivot(arm,0,-2.35,-.4)
  b(arm,ink,0,-.87,0,1.24,2.76,1.34)
  b(arm,coat,0,.15,0,1.82,1.7,2.56);wheel(arm,k*.85,0,0,.67)
  b(arm,steel,0,.12,1.27,1.66,1.58,.26)
  for(let l=0;l<4;l++)b(arm,ink,0,-.32+l*.28,1.46,1.21,.14,.22).rotation.x=.27
  loft(arm,cream,[[-1.46,.88,.52,.12],[-.92,.88,.91,.23],[.68,.93,.92,.28],[1.46,.84,.65,.16]],.53,16)
  const badge=k*1.43
  for(let j=0;j<index-1;j++)panel(arm,Au,k*.31*(j-1),.31,-1.288,.147,.77,.082,.03).rotation.z=k*.36
  for(let j=0;j<5;j++)panel(body,steel,badge+(j-2)*.153,-1.54,-1.528,.091,.34,.059,.02)
  b(arm,light,k*.91,.47,.72,.07,.19,.88,undefined,true)
  const elbow=wheel(hand,k*.8,0,0,.63)
  b(hand,navy,0,0,-.75,1.44,1.48,2.95)
  b(hand,cream,0,.47,-1.17,1.56,.65,2.03)
  const tools=[0,1,2].map(i=>{
   const m=group(hand)
   for(const q of i===0?sides:[0]){
    const r=[.28,.63,.48][i]
    b(m,ink,q*.36,0,-2.88,r,i===2?1.5:2.38,r,rod).rotation.x=1.57
    rim(m,q*.36,0,i===2?-3.61:-4.1,r,i===2?orange:light)
    if(i===2)b(m,gold,0,0,-3.56,.65,.92,.65,cone).rotation.x=1.57
   }return m
  })
  const jet=pivot(body,x,1,1.93)
  b(jet,ink,0,-1,0,.91,3.96,.91,rod);b(jet,steel,0,-.64,0,.98,2.52,.98,rod)
  for(let j=0;j<4;j++)b(jet,coat,0,-.22-.54*j,0,1,.24,1,rod)
  b(jet,cream,0,.99,0,.72,.46,.72,ball)
  b(jet,ink,0,-2.36,0,1.05,.31,1.05,rod)
  b(jet,light,0,-2.61,0,.95,.12,.95,rod,true)
  for(const side of sides)
   line(jet,Au,[[side*.51,.85,.67],[side*.74,.54,.72],[side*.76,-1.48,.74],[side*.52,-2.19,.55]],.063)
  for(const j of sides)b(jet,steel,j*.61,-.53,.74,.14,2.76,.14,rod)
  b(jet,navy,0,-.74,1.04,.72,2.21,.16)
  for(let i=0;i<5;i++)b(jet,i<4?light:gold,0,-1.44+i*.34,1.14,.43,.15,.08,undefined,true)
  const plume=b(jet,0xff9229,0,-4.45,0,.86,3.65,.86,cone,true);plume.rotation.x=Math.PI
  const core=b(jet,0xfff6b2,0,-3.98,0,.56,2.7,.56,cone,true);core.rotation.x=Math.PI
  for(const side of sides){
   line(arm,Ti,[[side*.76,.85,-1.28],[side*.9,1.03,-.67],[side*.9,1.04,.63],[side*.76,.76,1.24]],.096)
   line(thigh,Au,[[side*.62,-.26,.24],[side*.85,-1,.54],[side*.59,-1.94,.59]],.067)
   line(body,steel,[[x,1.63,1.43],[x+side*.76,1.94,1.94],[x+side*.97,.42,2.26]],.094)
  }
  collar(jet,Au,0,-2.46,0,1.04).rotation.x=Math.PI/2
  for(const a of [arm,hand,thigh,knee,ankle,jet,gear,elbow]){
    a.traverse(o=>{if(o instanceof T.Mesh&&o.geometry.type==='BoxGeometry')o.geometry=softCube})
  }
  for(const a of [arm,hand,thigh,gear,elbow,...tools])batch(a)
  return {k,elbow,thigh,knee,ankle,gear,ram,toes,arm,tools,jet,plume,core}
 })
 for(const node of [body,pod,hip]){
  for(const o of node.children)if(o instanceof T.Mesh&&o.geometry.type==='BoxGeometry')o.geometry=softCube
  batch(node)
 }
 let phase=0,last=0,seal=0,thrust=0
 return (t:number,power:number,flying=false,mode=0,rider=false)=>{
  const dt=Math.min(.09,t-last);seal=T.MathUtils.damp(seal,rider?1:0,5,dt);thrust=T.MathUtils.damp(thrust,flying?1:0,8,dt)
  const stance=Math.floor(phase/Math.PI)
  phase+=Math.min(.09,t-last)*power*7;last=t
  if(!externalPlume&&rider&&!flying&&power>.03&&stance!==Math.floor(phase/Math.PI)){
    sound.play('mech','vehicles',.66,index===3?.9:1.07)
    sound.play('servo','vehicles',.28,1.08)
  }
  const move=flying?0:power
  hip.position.y=5.53+move*(Math.abs(Math.sin(phase))*.25-.2)-(1-seal)*.56-.39*Math.sin(thrust*3.14)
  pod.rotation.x=(seal-1)*.63
  body.rotation.z=.04*move*Math.sin(phase)
  for(const j of joints){
   const a=move*j.k*Math.sin(phase),c=Math.max(0,move*j.k*Math.cos(phase))
   j.thigh.rotation.x=a*.47+.14+c*.22;j.knee.rotation.x=-.28-c*.64-(flying?.52:0)-(rider?0:.39)
   j.ankle.rotation.x=-j.knee.rotation.x-j.thigh.rotation.x
   j.elbow.rotation.x=-a*.58;j.gear.rotation.x=a*1.42;j.ram.scale.y=1.53+c*.6
   j.toes.forEach(q=>q.rotation.x=c*.48)
   j.arm.rotation.x=-a*.31+(rider?.08:-.63)
   j.tools.forEach((q,i)=>q.visible=i===mode)
   j.jet.rotation.x=-thrust*.26;j.jet.rotation.z=j.k*.18*thrust
   j.plume.visible=j.core.visible=flying&&!externalPlume
   j.plume.scale.y=5.44+Math.sin(t*39);j.core.scale.y=3.98+Math.sin(t*26)*.57
  }
 }
}
// A parked Titan rides as one rigid load. Cache the actual resting triangles
// by material. The animated joints stay intact for boarding and tool changes.
function restPose(detail:T.Group,pose:T.Group){
 const fixed=group(pose),unlit=group(fixed)
 fixed.name='Secured on deck'
 detail.updateWorldMatrix(true,true)
 const inverse=pose.matrixWorld.clone().invert()
 detail.traverseVisible(o=>{
  if(!(o instanceof T.Mesh))return
  const mesh=new T.Mesh(o.geometry,o.material)
  mesh.matrixAutoUpdate=false
  mesh.matrix.multiplyMatrices(inverse,o.matrixWorld)
  ;(o.castShadow?fixed:unlit).add(mesh)
 })
 batch(fixed);batch(unlit,false)
 fixed.visible=false
 return fixed
}
export function fleet(scene:T.Scene,indices=fleetNames.map((_,i)=>i),externalPlume=false){
 return indices.map(i=>{
  const name=fleetNames[i]
  const root=group(scene),pose=group(root),detail=group(pose)
  root.name=name
  const animate=i===0?boat(detail):i===1?bubble(detail):titan(detail,i,externalPlume)
  if(i>=2)animate(0,0,false,0,false)
  const secured=i>=2?restPose(detail,pose):null
  let lastActive=-Infinity
  const distant=group(pose)
  if(i<2){
   oval(distant,navy,0,i?.1:.73,0,i?2.32:3.46,i?2.1:1.52,i?7:9)
   for(const k of sides)oval(distant,Ti,k*(i?2.98:2),i?-.39:1.81,0,i?.74:1.21,i?.92:.66,5)
   if(!i)panel(distant,Ti,0,3.45,0,4.08,2.15,7)
   else oval(distant,glass,0,.13,-4.78,2,1.85,2.21)
  }else{
   panel(distant,navy,0,7,0,5.43,4.51,3.14,.6)
   oval(distant,Ti,0,9.4,0,1.36,1.07,1.23)
   for(const k of sides){
    panel(distant,steel,k*1.45,2.6,0,1.45,5,1.43)
    panel(distant,Ti,k*3.56,6.61,0,1.71,4.13,1.72)
   }
  }
  batch(distant);distant.visible=false
  return {root,pose,update(d:number,t:number,power:number,air:boolean,mode:number,rider:boolean,low=false){
   distant.visible=!rider&&d>(low?134:274)*(distant.visible?.92:1.06);detail.visible=!distant.visible
   if(secured){
    if(rider||air||power||mode!==0)lastActive=t
    secured.visible=detail.visible&&t-lastActive>1.7
    if(secured.visible)detail.visible=false
   }
   if(detail.visible)animate(t,power,air,mode,rider)
  }}
 })
}
export function pack(scene:T.Scene){
 const g=group(scene);g.name='Plasma flight pack'
 b(g,navy,0,1.13,0,.61,.85,.46,ball)
 b(g,cream,0,2,0,.41,.42,.4,ball)
 b(g,ink,0,2,-.22,.4,.29,.3,ball)
 b(g,orange,0,1.34,.42,.79,1,.39)
 rim(g,0,1.4,.64,.25,ink);b(g,light,0,1.4,.63,.21,.21,.08,ball,true)
 for(const k of sides){
  b(g,cream,k*.63,1.18,0,.22,.49,.2,ball).rotation.z=k*.48
  b(g,ink,k*.25,.52,.13,.19,.54,.24,ball).rotation.x=-.44
  b(g,steel,k*.48,1.27,.53,.17,.82,.17,rod)
  b(g,light,k*.48,.45,.53,.14,1.13,.14,cone,true).rotation.x=3.14
 }
 for(const k of sides){
  line(g,Au,[[k*.28,1.82,.34],[k*.46,1.68,.63],[k*.46,1.1,.72]],.036)
  for(const y of [.89,1.31,1.64])collar(g,Ti,k*.48,y,.53,.185).rotation.x=Math.PI/2
  panel(g,navy,k*.26,.17,.06,.38,.26,.63)
 }
 batch(g)
 return g
}
export function floats(ship:T.Group){
 return sides.map(k=>{
  const hinge=pivot(ship,k*5,1.2,0)
  b(hinge,navy,k*1.7,0,0,4,.52,1)
  b(hinge,orange,k*3,-1.06,0,1.29,1.1,6.58,ball)
  b(hinge,ink,k*3,-1.37,0,1.22,.86,6.6,ball)
  for(const z of [-3,-1.5,1.5,3])collar(hinge,Au,k*3,-1.06,z,1.24*Math.sqrt(1-(z/6.58)**2)).scale.y*=.88
  batch(hinge)
  return hinge
 })
}

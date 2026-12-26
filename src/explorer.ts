import {backpack} from './burner'
import * as T from 'three'
import {piece,group} from './models'
import {Ti,Au,carbon,nickel,joint,windowBlue,line,panel,ring,oval,batch,layer} from './forge'
const V=T.Vector3
export function explorer(scene:T.Scene,pilot?:{color:string,suit:number,mark:number}){
 // Reserve a paint slot so changing a suit never recolours shared fittings.
 const paint=pilot?0x0102fe:Ti
 const body=group(scene),suit=group(body),head=group(suit)
 body.name='Scout • explorer'
 const white=paint,black=joint,orange=Au,blue=nickel,
 ball=new T.SphereGeometry(1,28,18),shaft=new T.CylinderGeometry(.82,1.02,1,16)
 piece(suit,blue,0,.28,0,.29,.37,.2,ball)
 oval(suit,carbon,0,.018,0,.274,.19,.197)
 panel(suit,white,0,.389,.126,.493,.245,.217,.074)
 panel(suit,carbon,0,.222,.171,.338,.104,.087)
 panel(suit,Au,0,.054,.172,.168,.079,.067)
 for(const k of [-1,1]){
  line(suit,carbon,[[k*.2,.494,-.165],[k*.217,.545,.045],[k*.163,.474,.232],[k*.143,.304,.226]],.029)
  line(suit,Au,[[k*.168,.517,.055],[k*.126,.488,.247],[k*.081,.349,.232]],.013)
  oval(suit,white,k*.29,.419,.021,pilot?.suit?.117:.164,.136,.184)
  panel(suit,carbon,k*.25,.413,-.13,.113,.158,.085,.035).rotation.z=k*.22
  panel(suit,nickel,k*.25,.089,.059,.119,.155,.165)
 }
 for(let j=0;j<3;j++)panel(suit,carbon,0,.154-j*.058,.173,.37,.044,.062)
 ring(suit,Au,0,.573,0,.224,1.2).rotation.x=Math.PI/2
 piece(suit,black,0,.24,-.21,.42,.53,.17)
 piece(suit,orange,0,.32,-.312,.36,.27,.065)
 piece(suit,0x57faff,0,.32,-.35,.2,.045,.03,undefined,true)
 piece(suit,black,0,.59,0,.245,.1,.245,shaft)
 piece(head,white,0,.84,0,.326,.313,.327,ball)
 piece(head,black,0,.84,.135,.32,.238,.26,ball)
 piece(head,windowBlue,0,.86,.17,.303,.19,.24,ball)
 piece(head,0x8ffcff,0,.935,.385,.28,.019,.015,undefined,true)
 piece(head,orange,0,.99,-.19,.087,.17,.15,ball)
 const limbs=[-1,1].map(side=>{
  piece(head,blue,.31*side,.82,0,.06,.126,.12,ball)
  const links=[nickel,white,carbon,nickel].map((c,i)=>{
   const g=layer(body)
   // A dark flexible core and a tapered wrap leave the elbow and knee clear.
   oval(g,joint,0,0,0,.79,.53,.78)
   const shell=new T.LatheGeometry([[-.37,.66],[-.32,.85],[.08,1],[.28,1.03],[.34,.8]]
     .map(([y,r])=>new T.Vector2(r,y)),14,.22,Math.PI*1.72)
   const plate=piece(g,i===2?nickel:i===0?c:white,0,0,0,1,1,1,shell)
   plate.rotation.y=side*.48
   oval(g,i===2?white:Ti,side*.33,.11,.57,.71,.29,.57)
   panel(g,Au,0,-.18,.87,.68,.054,.21,.022)
   batch(g)
   return g
  })
  const joints=[orange,black,white,black].map(c=>piece(body,c,0,0,0,.125,.125,.125,ball))
  const hand=layer(body),boot=layer(body)
  panel(boot,carbon,0,-.068,.055,.245,.094,.409,.043)
  panel(boot,Ti,0,.018,.13,.244,.135,.265,.062)
  panel(boot,Au,0,-.006,.259,.176,.028,.025)
  oval(hand,carbon,0,0,0,.091,.126,.111)
  for(let j=0;j<4;j++)oval(hand,nickel,side*.011,-.079,(-1.5+j)*.044,.069,.096-j*.008,.027)
  oval(hand,Au,-side*.062,-.016,.087,.04,.062,.059)
  panel(hand,Ti,side*.078,.008,0,.047,.118,.129)
  batch(hand);batch(boot)
  return {side,links,joints,glove:hand,shoe:boot}
 })
 for(const k of [-1,1]){
  piece(suit,black,k*.21,.31,-.17,.069,.57,.21)
  piece(suit,white,k*.21,.25,-.32,.084,.39,.094,shaft)
  piece(suit,0x58fff7,k*.21,.046,-.32,.08,.045,.086,shaft,true)
 }
 if(pilot){
  if(pilot.suit)suit.scale.set(.88,1,.94)
  panel(suit,carbon,0,.33,-.36,.31,.19,.028,.014)
  for(let n=0;n<4;n++)panel(suit,(pilot.mark-1)&(1<<n)?Au:paint,(n-1.5)*.068,.33,-.381,.043,.116,.021,.01)
  for(const side of [-1,1])panel(head,paint,.307*side,.83,-.044,.059,.196,.196,.03)
 }
 batch(suit);batch(head)
 // Reflect the current pose, never put another diver below the surface.
 const swimmer={helmet:new V(),chest:new V(),paint:new T.Color(paint)}
 const painted:T.Color[]=[]
 body.traverse(o=>{
  o.castShadow=true
  if(!pilot||!(o instanceof T.Mesh)||o.material.color.getHex()!==paint)return
  o.material=o.material.clone()
  painted.push(o.material.color)
 })
 // WebGL / Three fallback projects short, wave-broken strips onto the
 // free surface. Native water traces the same pose directly in its shader.
 const sheen=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({transparent:true,opacity:.21,depthWrite:false}),24)
 sheen.frustumCulled=false;sheen.visible=false;sheen.renderOrder=2;scene.add(sheen)
 const strip=new T.Object3D()
 const jets=pilot?backpack(suit):undefined
 let current=''
 const up=new V(0,1,0),axis=new V()
 let clock=0,tilt=0,spread=0
 return (dt:number,p:T.Vector3,atv:T.Object3D|undefined,yaw:number,onFoot:boolean,walk:number,turn:number,level:number,swim:boolean,eye:T.Vector3,low=false,flight=false,fall=false,color=pilot?.color,accent='flame',gust=0,flare=0,native=false)=>{
  body.visible=onFoot||!!atv;head.visible=!!atv||!!pilot;sheen.visible=false
  if(!onFoot&&!atv)return
  clock+=dt
  if(color&&color!==current){
   current=color
   for(const c of painted)c.set(color)
   swimmer.paint.set(color)
  }
  jets?.(dt,clock,flight,!swim&&!fall&&!atv&&(flight||!low),accent)
  body.position.copy(atv?atv.position:p)
  if(atv)body.quaternion.copy(atv.quaternion)
  else body.rotation.set(0,yaw+Math.PI,0)
  if(onFoot&&!atv){
   // The swimmer's spine tilts forward. Keep the collar behind the eye
   // throughout the stroke, including when looking straight down.
   const setback=swim?1.08:.316
   body.position.x+=Math.sin(yaw)*setback
   body.position.z+=Math.cos(yaw)*setback
  }
  spread=T.MathUtils.damp(spread,fall?1:0,flare?7:10,dt)
  if(flare)walk=0
  const stride=flight||fall?0:Math.sin(clock*8)*walk
  suit.position.set(0,atv?1.94:swim?1.06:.91+Math.abs(stride)*.045,atv?-.42:0)
  tilt=T.MathUtils.damp(tilt,flare?-.11:fall?1.31+.045*Math.sin(clock*3):atv?.25:flight?.25+walk*.52:swim?1.12:-.083+.18*Math.min(gust,1),flare?7:13,dt)
  suit.rotation.set(tilt,0,atv?-turn*.13:0)
  head.rotation.x=spread>0.04?-.94*spread:flight?-.21-walk*.41:swim?-.98:atv?-.18:-.12*Math.min(gust,1)
  head.rotation.y=turn*.25
  suit.updateMatrix()
  for(const {side:s,links,joints,glove,shoe} of limbs){
   const arm=new V(.295*s,.43,0).applyMatrix4(suit.matrix),hip=new V(.17*s,0,0).add(suit.position)
   const swing=stride*s
   const stroke=s*Math.sin(clock*6)
   const elbow=atv?new V(.56*s,2.12,-.14):swim?new V(.53*s,1.19,.68+.18*stroke):new V(.38*s,1.095,.114-swing*.2)
   const hand=atv?new V(.71*s,2.25,.31):swim?new V((.42-.13*stroke)*s,1.21+Math.cos(clock*6)*.13,1.01+.31*stroke):new V(.324*s,.802,.468-swing*.229)
   const knee=atv?new V(.71*s,1.46,.18):new V(.17*s,swim?1.08:.53,swim?-.35:.23+swing*.22)
   const boot=atv?new V(.88*s,.83,-.13):new V(.18*s,swim?1+swing*.17:.13+Math.max(0,s*Math.cos(clock*8))*walk*.18,swim?-.84:.288+swing*.34)
   if(flight){
    const sway=.027*Math.sin(clock*2.3)
    elbow.set(.47*s,1.02+sway,-.07+.27*walk)
    hand.set(.52*s,.84+sway,.23+.27*walk)
    knee.set(.21*s,.56,.13-.25*walk)
    boot.set(.24*s,.22+.16*walk,-.12-.38*walk+sway)
   }
   if(flare){
    const extend=T.MathUtils.smoothstep(flare,1,9)
    boot.lerp(new V(.19*s,.13,.225),extend)
    knee.lerp(new V(.2*s,.51,.28),extend)
   }
   if(spread>.01){
    const flutter=.046*Math.sin(4.2*clock+s)
    elbow.lerp(new V(.59*s,1.04+flutter,.32),spread)
    hand.lerp(new V(.78*s,1.13+flutter,.61),spread)
    knee.lerp(new V(.32*s,.86,-.37),spread)
    boot.lerp(new V(.42*s,1.16-flutter,-.65),spread)
   }
   glove.position.copy(hand);shoe.position.copy(boot)
   glove.rotation.x=atv?-.88:swim?-1.26:-.12-swing*.25
   shoe.rotation.x=spread>.02?1.67*spread:flight&&!flare?.53+walk*.33:swim?1.13:atv?-.16:-swing*.16
   const starts=[arm,elbow,hip,knee]
   ;[elbow,hand,knee,boot].forEach((v,i)=>{
    const m=links[i],r=i<2?.102:.131
    m.position.lerpVectors(starts[i],v,.5);axis.subVectors(v,starts[i])
    m.scale.set(r,axis.length(),r);m.quaternion.setFromUnitVectors(up,axis.normalize())
    joints[i].position.copy(v);if(i===1)joints[i].scale.set(.076,.098,.087)
   })
  }
  if(low||eye.y<=level||Math.abs(level-body.position.y)>1.6)return
  head.localToWorld(swimmer.helmet.set(0,.84,0))
  suit.localToWorld(swimmer.chest.set(0,.33,0))
  if(native)return swimmer
  const height=eye.y-level
  sheen.count=0;sheen.material.color.copy(swimmer.paint).multiplyScalar(.54)
  for(const source of [swimmer.helmet,swimmer.chest]){
   for(let j=0;j<12;j++){
    const u=(j+.5)/6-1,above=source.y+.33*u-level
    if(above<=0)continue
    const k=height/(height+above),wave=Math.sin(j*2.7+clock*3)
    strip.position.lerpVectors(eye,source,k);strip.position.y=level+.025
    strip.position.x+=.035*wave
    strip.rotation.y=Math.atan2(eye.x-source.x,eye.z-source.z)
    strip.scale.set(.61*k*Math.sqrt(1-u*u),1,.04*k*k*eye.distanceTo(source)/height)
    strip.updateMatrix();sheen.setMatrixAt(sheen.count++,strip.matrix)
   }
  }
  sheen.visible=sheen.count>0;sheen.instanceMatrix.needsUpdate=true
 }
}

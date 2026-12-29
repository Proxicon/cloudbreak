import * as T from 'three'
import {Au,Ti,carbon,nickel,ice,joint,windowBlue,halfTurn,sides,loft,layer,part,panel,ring,line,oval,batch} from './forge.ts'
import {tankHeight,legSpan,legOffset,tankAft,lipOffset,tapOffset} from './oasis-hardware.js'

const amber=0xff973f,water=0x2dbeec
const round=new T.CylinderGeometry(1,1,1,24)
const rod=(group,color,x,y,z,r,h)=>part(group,color,round,x,y,z,r,h,r)
const wheel=(parent,x,y,z,r)=>{
  const g=layer(parent,'Valve wheel')
  g.position.set(x,y,z)
  ring(g,amber,0,0,0,r,2.4)
  for(let i=0;i<3;i++)panel(g,Au,0,0,0,r*1.9,.035,.035,0).rotation.z=i*Math.PI/3
  oval(g,Ti,0,0,0,.056,.056,.06)
  batch(g)
  return g
}
function foot(parent,x,z,i){
  const group=layer(parent,'Outrigger '+i)
  group.position.set(x,4.22,z)
  rod(group,joint,0,-2,0,.148,3.7)
  rod(group,Ti,0,-1.1,0,.195,2.15)
  for(const h of [.2,2.03,3.93])rod(group,Au,0,-h,0,.218,.11)
  rod(group,nickel,0,-3.53,0,.19,.86)
  rod(group,carbon,0,-4.07,0,.43,.18)
  rod(group,joint,0,-4.18,0,.46,.08)
  const s=Math.sign(x)
  line(group,Ti,[[0,-1,0],[-.52*s,-.51,0],[-1.61*s,.14,0]],.115)
  ring(group,nickel,-s*.02,0,0,.21,2.4)
  batch(group)
  return group
}

// The pressure vessel is an axial loft, with an approximately 3.6 m bore,
// a 2.5 m straight section and two spun heads. The service cage carries the
// outriggers and the two independent clamps above the boarding ramp.
export function tankerModel(){
  const root=new T.Group()
  root.name='Meridian · freshwater tender'
  const body=layer(root,'Brushed pressure shell')
  const fine=layer(root,'Fill windows and service fittings')
  const far=layer(root,'Distant shell')
  const legs=layer(root,'Stabilizers')
  const valve=layer(root,'Outlet')
  const dock=layer(root,'Meridian pickup rack')
  const y=tankHeight
  const arc=[]
  for(const s of sides)for(let i=0;i<=12;i++){
    const a=(s<0?12-i:i)*Math.PI/24
    const h=Math.max(.02,Math.cos(a)*1.86)
    arc.push([s*(1.25+Math.sin(a)*1.86),y,h,h])
  }
  const pressure=loft(body,Ti,arc,1,48)
  pressure.rotation.y=halfTurn
  loft(far,Ti,arc.filter((_,i)=>i%3===0||i===25),1,12).rotation.y=halfTurn
  panel(far,windowBlue,0,y,1.65,4.45,1.45,.36,0)
  for(const s of sides){
    const x=s*1.19
    for(const [c,a,r,w] of [[joint,x,1.91,.38],[nickel,x,1.975,.28],[Au,x,1.99,.052],[Au,x+s*.11,1.99,.047]]){
      rod(body,c,a,y,0,r,w).rotation.z=halfTurn
    }
    // Narrow sight windows at either end and a recessed axial service hatch.
    for(const [c,a,r] of [[joint,2.9,.87],[nickel,3.02,.78],[Au,3.1,.62],[windowBlue,3.14,.5]]){
      rod(body,c,s*a,y,0,r,.14).rotation.z=halfTurn
    }
    ring(fine,ice,3.227*s,y,0,.39,1,true).rotation.y=halfTurn
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5
      oval(fine,carbon,s*3.12,y+.715*Math.sin(a),.715*Math.cos(a),.065,.055,.055)
    }
    for(const sign of sides){
      line(body,carbon,[[x,y+.1,sign*1.96],[s*2.42,y-.06,sign*1.82],[s*3.02,y-.61,sign*1.33],
        [s*legOffset,4.22,sign*legSpan]],.13)
      panel(body,nickel,s*legOffset,4.22,sign*legSpan,.48,.55,.63,.14)
      panel(fine,Au,s*(legOffset+.25),4.22,sign*legSpan,.05,.38,.42,.05)
      foot(legs,s*legOffset,sign*legSpan,legs.children.length)
    }
    line(body,nickel,[[s*.48,y-1.86,.17],[x,y-1.9,.17],[s*2.72,y-1.42,.17],
      [s*3.45,4.22,.17]],.16)
    line(body,carbon,[[s*3.48,4.22,-legSpan],[s*3.48,4.22,legSpan]],.16)
    panel(body,carbon,s*.97,y,.0,.46,.72,4.37)
    panel(fine,Au,s*.97,y,2.16,.39,.68,.1)
    // A pair of telescoping yokes reaches over the closed ramp at full height.
    const arm=layer(root,'Clamping arm '+s)
    arm.position.set(s*1.86,y+.86,-1.27)
    panel(arm,carbon,0,0,-1.15,.52,.48,2.6)
    panel(arm,Ti,0,.13,-1.39,.42,.33,2.75)
    panel(arm,Au,0,.1,-2.61,.59,.49,.27)
    panel(arm,nickel,0,.15,-3.08,.33,.34,.75)
    panel(arm,joint,0,.22,-3.35,.58,.57,.34)
    panel(arm,Ti,0,.27,-3.52,.48,.42,.15)
    panel(arm,Au,0,.52,-3.4,.57,.12,.45)
    batch(arm)
    panel(body,nickel,s*1.86,y+.86,-1.27,.82,.75,.68)
    ring(fine,Au,s*1.86,y+.86,-1.64,.3,2)
    // Docking fins and cyan guide strips are fixed to the pickup cradle.
    panel(dock,carbon,s*4.26,y-.34,.95,.62,5.56,1.1)
    panel(dock,Au,s*4.26,y+2.51,.95,.75,.22,1.17)
    line(dock,ice,[[s*4.26,y-2.97,.38],[s*4.26,y+2.33,.38]],.092,true,false)
    panel(dock,Ti,s*3.32,y-2.92,0,1.98,.47,3.02)
    for(const v of [-1,1])panel(dock,water,s*4.26,y+v*1.63,1.61,.69,1.79,.2)
  }
  panel(dock,carbon,0,y-3.16,0,9.33,.68,2.38)
  panel(dock,Ti,0,y-3.43,0,9.09,.35,2.04)
  for(const z of [-1.2,1.2])line(dock,ice,[[-4.24,y-3.12,z],[4.24,y-3.12,z]],.075,true,false)
  // A long graduated sight glass. The bright fill bar moves with the balance.
  panel(body,carbon,0,y,1.94,1.69,1.36,.31,.17)
  panel(body,windowBlue,0,y,2.104,1.46,1.14,.056,.07)
  for(let i=0;i<6;i++)panel(fine,Ti,.44,y-.43+.174*i,2.16,i%5?.27:.42,.024,.042,0)
  const gauge=part(root,water,new T.BoxGeometry(.65,1,.046),-.24,y,2.17,1,1,1,true)
  gauge.name='Water balance'
  // The tap and gravity line retract for transport. Keep both outside
  // the central ATV lane until the tanker is safely parked.
  const [tx,ty,tz]=tapOffset,[,ly,lz]=lipOffset
  line(valve,carbon,[[0,3.81,0],[0,3.39,.86],[0,2.77,1.27],[0,1.08,1.27],[0,.58,1.64],
    [0,.58,lz-.38],[0,ly,lz]],.163)
  line(valve,Ti,[[0,3.69,.26],[0,3.25,.94],[0,2.65,1.27],[0,1.13,1.27]],.186)
  for(const at of [1.26,2.14,2.77])rod(valve,Au,0,at,1.27,.219,.103)
  panel(valve,nickel,0,1.18,1.56,.62,.63,.92)
  wheel(valve,0,1.18,2.13,.28)
  ring(valve,Au,0,ly,lz,.18,2.37)
  line(valve,nickel,[[tx,4.5,.29],[tx,3.14,1.28],[tx,ty+.34,1.28],[tx,ty+.23,tz],[tx,ty,tz]],.098)
  for(const at of [ty+.4,2.11,2.99])rod(valve,Au,tx,at,1.28,.126,.091)
  ring(valve,ice,tx,ty,tz,.111,2.04,true).rotation.x=halfTurn
  wheel(valve,tx,ty+.65,1.51,.17)
  for(const group of [body,fine,dock,valve,far])batch(group)
  return root
}

export function tankerPose(root,tank,level,detail,dt){
  const [body,fine,far,legs,valve,dock]=root.children
  body.visible=detail>0
  fine.visible=detail>1
  far.visible=!detail
  dock.visible=tank.rack!==undefined
  const stowed=!!tank.ship||dock.visible
  const extension=T.MathUtils.damp(root.userData.extension??(stowed?0:1),stowed?0:1,11,dt)
  root.userData.extension=extension
  legs.visible=extension>.01
  for(let i=0;i<4;i++)legs.children[i].scale.y=extension*(1-(tank.feet?.[i]??0)/4.22)
  valve.visible=legs.visible&&detail>0
  valve.position.y=3.8*(1-extension)
  valve.scale.y=extension
  valve.children[0].rotation.z=T.MathUtils.damp(valve.children[0].rotation.z,tank.open?Math.PI*1.59:0,8,dt)
  for(const s of sides){
    const arm=root.getObjectByName('Clamping arm '+s)
    arm.scale.z=T.MathUtils.damp(arm.userData.scale??(tank.ship?1:.18),tank.ship?1:.18,10,dt)
    arm.userData.scale=arm.scale.z
    arm.rotation.x=(1-arm.scale.z)*.22
    arm.visible=detail>0
  }
  const gauge=root.getObjectByName('Water balance')
  gauge.visible=level>0&&detail>0
  gauge.scale.y=.96*level
  gauge.position.y=tankHeight-.48+gauge.scale.y*.5
  if(tank.ship)root.position.set(0,0,tankAft)
  else root.position.copy(tank)
  root.rotation.set(0,tank.ship?0:tank.yaw,0)
}

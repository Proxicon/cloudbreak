import * as T from 'three'
import {Au,Ti,carbon,nickel,joint,ice,layer,part,panel,ring,line,oval,loft,batch,halfTurn,sides} from './forge.ts'
import {tankCapacity,lipOffset,portOffset,pipeReach} from './oasis-hardware.js'
import {tankerModel,tankerPose} from './tanker-model.js'

const teal=0x49c9e8,blue=0x2887ad
const move=(pose,yaw,x,y,z)=>new T.Vector3(pose.x+x*Math.cos(yaw)+z*Math.sin(yaw),
  pose.y+y,pose.z-x*Math.sin(yaw)+z*Math.cos(yaw))
const circle=(root,c,x,y,z,r,depth=1,bright=false)=>{
  const o=ring(root,c,x,y,z,r,depth,bright)
  o.rotation.x=halfTurn
  return o
}
function intake(){
  const root=new T.Group()
  root.name='Deployable water pipe'
  root.position.set(...portOffset)
  const collar=layer(root,'Hull port')
  // Hull flange with an inset boot. Negative Z is forward.
  for(const [c,y,r] of [[nickel,.27,.75],[carbon,.12,.68],[Au,.055,.62],[joint,0,.51],[ice,-.05,.45]])
    circle(collar,c,0,y,0,r,2,c===ice)
  part(collar,carbon,new T.CylinderGeometry(.72,.57,.31,32),0,.18,0)
  for(const s of sides){
    panel(collar,Ti,s*.66,.42,0,.34,.76,.94,.09)
    panel(collar,Au,s*.66,.11,0,.35,.11,.75,.025)
  }
  batch(collar)
  const hose=part(root,carbon,new T.CylinderGeometry(.25,.25,1,32))
  const bell=layer(root,'Ballasted strainer')
  // Individual ducts in the open strainer remain visible at close range.
  loft(bell,nickel,[[-.07,0,.21,.21],[.08,0,.36,.36],[.2,0,.43,.43],
    [.57,0,.4,.4],[.74,0,.31,.31],[.95,0,.24,.24]],1,32).rotation.x=-halfTurn
  for(const [c,y,r] of [[joint,.1,.41],[Au,.16,.43],[joint,.57,.4],[ice,.635,.38],[Au,.77,.32]])
    circle(bell,c,0,y,0,r,2,c===ice)
  for(let i=0;i<18;i++){
    const a=i*Math.PI/9
    panel(bell,joint,.413*Math.sin(a),.368,.413*Math.cos(a),.065,.27,.036,.013).rotation.y=a
  }
  batch(bell)
  const bands=part(root,nickel,new T.CylinderGeometry(.265,.265,.125,24))
  const strip=part(root,teal,new T.CylinderGeometry(.273,.273,.051,20),0,0,0,1,1,1,true)
  // Constant allocation. A single draw per set of couplings and flow lights.
  for(const sample of [bands,strip]){
    const o=new T.InstancedMesh(sample.geometry,sample.material,Math.ceil(pipeReach/2.5))
    o.castShadow=sample.castShadow;o.receiveShadow=sample.receiveShadow
    o.frustumCulled=false
    sample.removeFromParent()
    root.add(o)
  }
  return root
}
const matrix=new T.Matrix4()
function lower(o,pipe,t,d){
  const [,hose,bell,bands,lights]=o.children
  const length=pipe.length
  hose.scale.y=Math.max(.001,length)
  hose.position.y=-length*.5
  bell.visible=length>.28
  bell.position.y=-length
  bands.visible=lights.visible=d<180
  if(!bands.visible)return
  for(const group of [bands,lights]){
    const lit=group===lights
    let count=0
    const travel=lit&&pipe.mode?(t*4%2.5)*(pipe.mode==='fill'?-1:1):0
    for(let i=0;i<40;i++){
      const y=.85+2.5*i+(lit?.15:0)+travel
      if(y>length-.94)break
      if(y>.2)group.setMatrixAt(count++,matrix.makeTranslation(0,-y,0))
    }
    group.count=count
    group.instanceMatrix.needsUpdate=true
  }
}

function cascade(){
  const root=new T.Group()
  root.name='Outlet turbulence'
  const jet=layer(root,'Falling water')
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    const points=Array.from({length:8},(_,j)=>{
      const f=j/7,phase=a+.46*f,r=.085+.106*f*f
      return [r*Math.cos(phase),-f,r*Math.sin(phase)]
    })
    line(jet,i%3?blue:teal,points,.075,i%3===0)
  }
  part(jet,blue,new T.CylinderGeometry(.105,.165,1,16),0,-.5,0)
  batch(jet,false)
  const spray=layer(root,'Foam skirt')
  for(let i=0;i<19;i++){
    const a=i*Math.PI*2/19,r=.37+.16*Math.sin(i*3)
    oval(spray,i%3?teal:ice,r*Math.cos(a),.035+.08*Math.cos(i*2.16),r*Math.sin(a),
      .087+.037*Math.sin(i),.046+.038*Math.cos(i),.095,i%3===0)
  }
  batch(spray,false)
  for(let i=0;i<2;i++)circle(root,i?teal:ice,0,0,0,.7,1,true)
  return root
}
function spray(o,t,length,pouring){
  const [jet,foam,a,b]=o.children
  jet.visible=pouring
  jet.scale.y=Math.max(.05,length)
  jet.rotation.y=t*2.74
  foam.position.y=-length
  foam.rotation.y=t*(pouring?2:-2)
  foam.scale.setScalar(.9+.11*Math.sin(t*12))
  for(const ring of [a,b]){
    const phase=(t*1.4+(ring===a?.5:0))%1
    ring.position.y=.035-length
    ring.scale.setScalar(.42+(pouring?phase:1-phase))
    ring.scale.z=.14
  }
}
function landingMark(){
  const root=new T.Group()
  root.name='Pipe landing marker'
  for(const s of sides){
    line(root,ice,[[s*.73,0,0],[s*1.31,0,0]],.046,true,false)
    line(root,ice,[[0,0,s*.73],[0,0,s*1.31]],.046,true,false)
  }
  circle(root,teal,0,0,0,.73,1,true)
  batch(root,false)
  return root
}

// One reusable model per visible unit. The rigid coupling inherits the
// hull pivot, including roll, pitch, deck motion and departure scale.
export function oasisRig(scene,world){
  const caches=new Map(),templates=new Map()
  function instance(key,make,parent=scene){
    let o=caches.get(key)
    if(!o){
      if(!templates.has(make))templates.set(make,make())
      o=templates.get(make).clone(true)
      caches.set(key,o)
    }
    if(o.parent!==parent)parent.add(o)
    o.visible=true
    return o
  }
  function draw(state,moving,pool,me,crew,pos,dt,t,camera){
    for(const o of caches.values())o.visible=false
    if(!state.oasis)return
    for(const tank of state.oasis.tankers){
      const ship=tank.ship&&pool.get(tank.ship)
      if(tank.ship&&!ship?.used)continue
      const d=camera.position.distanceTo(tank)
      if(d>520)continue
      const o=instance(tank.id,tankerModel,ship?.hull)
      const last=o.userData.detail
      const detail=d<(last===2?103:90)?2:d<(last?255:225)?1:0
      o.userData.detail=detail
      tankerPose(o,tank,tank.waterL/tankCapacity,detail,dt)
      if(tank.open&&detail){
        const stream=instance('outlet-'+tank.id,cascade)
        stream.position.copy(move(tank,tank.yaw,...lipOffset))
        stream.scale.set(.62,1,.62)
        spray(stream,t,tank.drop??.44,true)
      }
    }
    for(const v of state.fleet){
      if(!v.pipe||v.carrier)continue
      const ship=pool.get(v.id)
      if(!ship?.used)continue
      const d=camera.position.distanceTo(v)
      if(d>370)continue
      const pipe=v.pipe
      const o=instance('pipe-'+v.id,intake,ship.hull)
      lower(o,pipe,t,d)
      if(!pipe.tip||!pipe.open||pipe.bed==null)continue
      const tip=pipe.tip
      // Only the visual foam follows the swell. Intake and clearance
      // still use the server's water level, including on other pilots.
      const contact=pipe.level??pipe.bed
      const surface=pipe.level==null?contact:contact+world.sampleWater(tip.x,tip.y,tip.z,t).swell+.14
      if(v.driver===me.id&&tip.y-surface<2.5){
        const mark=instance('landing',landingMark)
        mark.position.set(tip.x,surface+.1,tip.z)
      }
      if(!pipe.mode||tip.y-contact>1.4||pipe.length<.35)continue
      const stream=instance('pressure-'+v.id,cascade)
      stream.position.set(tip.x,Math.max(surface,tip.y),tip.z)
      spray(stream,t,Math.max(0,tip.y-surface),pipe.mode==='pour')
    }
  }
  // Keep flight controls on the same heading. K switches between the
  // chase view and a camera at the working end of the current manoeuvre.
  function camera(camera,state,crew,pos,inside,reduced){
    if(!crew||crew.kind!=='Kestrel'||crew.task||crew.cruise||crew.docked)return
    const hitch=state.oasis?.hitch,pipe=crew.pipe
    const yaw=crew.yaw
    let eye,aim
    if(pipe?.open){
      if(inside){
        eye=move(pos,yaw,.75,.02,portOffset[2]+.62)
        aim=move(pos,yaw,0,-Math.max(4,pipe.length),portOffset[2])
      }else if(!reduced){
        const distance=Math.max(40,pipe.length*1.31+22)
        eye=move(pos,yaw,distance*.81,10,distance*.53)
        aim=move(pos,yaw,0,3-pipe.length*.47,-3)
      }
    }else if(hitch&&hitch.distance<32){
      if(inside){
        eye=move(pos,yaw,0,7.68,6.83)
        aim=move(pos,yaw,0,5.3,15)
      }else if(!reduced){
        eye=move(pos,yaw,23,14,20)
        aim=move(pos,yaw,0,4,9)
      }
    }
    if(eye){
      camera.position.copy(eye)
      camera.lookAt(aim)
    }
  }
  return {draw,camera,dispose(){
    for(const o of caches.values()){
      o.removeFromParent()
      o.traverse(part=>{if(part.isInstancedMesh)part.dispose()})
    }
    for(const o of templates.values())o.traverse(child=>{if(child.isMesh)child.geometry.dispose()})
    caches.clear();templates.clear()
  }}
}

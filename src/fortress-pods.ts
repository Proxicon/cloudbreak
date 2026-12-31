import * as T from 'three'
import {Au,Ti,carbon,joint,nickel,ice,windowBlue,metal,oval,loft,panel,ring,line,layer,batch,sides,type XYZ} from './forge'
import {stations,stationEye,lens} from './bore-stations.js'

// Shared castings. Each fortress gets separate bearings, not another copy
// of the canopy, dashboard, coolant ribs and pressure hull geometry.
let tooling:{shoe:T.Group,ball:T.Group,trim:T.Group,far:T.Group,glass:T.Mesh}|undefined
function* casting(){
  const shoe=new T.Group(),ball=new T.Group(),trim=new T.Group(),far=new T.Group()
  // Recessed throat and tapered yoke. The back flange passes through the
  // outer coaming and fits between the ramp, side tracks and running lights.
  loft(shoe,carbon,[[1.3,-.1,1.46,1.48],[2.24,-.16,1.88,1.64],[4.25,-.42,3.63,2.5],[5.7,-.42,3.7,2.55]])
  loft(shoe,Ti,[[2.54,-.3,2.16,1.7],[2.72,-.33,2.5,2],[4.18,-.39,3.64,2.54],[4.43,-.42,3.72,2.55]],.66)
  for(const s of sides){
    loft(shoe,nickel,[[-.23,0,.34,.85,s*3.19],[.63,0,.42,1.13,s*3.19],
      [3.86,-.29,.64,1.7,s*3.64],[4.73,-.31,.56,1.77,s*3.67]],.67)
    ring(shoe,Au,s*3.6,0,.28,.68,1.4).rotation.y=Math.PI/2
    oval(shoe,carbon,s*3.62,0,.28,.13,.62,.62)
    line(shoe,Au,[[s*3.2,.96,.6],[s*3.39,1.21,2.8],[s*3.57,1.39,4.28]],.06)
  }
  yield
  // The transparent front hemisphere has a real seat and instruments
  // behind it. The bearing and both collimators tilt with the observer.
  const glass=new T.Mesh(new T.SphereGeometry(1,48,30,0,Math.PI),new T.MeshStandardMaterial({
    color:0x317995,transparent:true,opacity:.58,roughness:.13,metalness:.36,
    envMap:metal(windowBlue).envMap,envMapIntensity:1.4,depthWrite:false
  }))
  glass.scale.set(2.23,2.05,2.48);glass.rotation.y=Math.PI
  loft(ball,Ti,[[-.03,0,2.25,2.07],[.35,0,2.3,2.11],[1.02,-.04,2.13,1.9],
    [1.71,-.14,1.64,1.49],[2.06,-.32,.98,.89]],1,40)
  // Sink the rear pressure bulkhead behind the pilot's eye.
  ball.children[0].position.z=.21
  ring(ball,joint,0,0,.14,2.17,1.5).scale.y=2.03
  ring(ball,Au,0,0,.012,2.24,.69).scale.y=2.05
  loft(ball,carbon,[[-2.31,-.82,.6,.1],[-1.76,-1.03,1.57,.53],[-.04,-1.19,2.12,1.01],
    [.82,-1.1,1.93,.94],[1.45,-.88,1.29,.68]],.86)
  loft(ball,Ti,[[-2.25,-.95,.65,.12],[-1.67,-1.27,1.49,.46],[-.23,-1.58,1.92,.69],
    [.62,-1.47,1.74,.61],[1.36,-1.17,1.25,.39]],.88)
  panel(trim,joint,0,-.41,.124,.96,1.62,.22)
  panel(trim,nickel,0,.16,-.01,.66,.41,.13)
  yield
  for(const s of sides){
    // Splayed windscreen frames on the elliptical dome.
    function rail(x:number,r:number,colour:number){
      const arc:XYZ[]=[]
      for(let j=0;j<=14;j++){
        const a=-.47+j*.135,b=x+.12*Math.cos(a)
        arc.push([s*2.23*Math.sin(b)*Math.cos(a),2.05*Math.sin(a),-2.48*Math.cos(b)*Math.cos(a)])
      }
      line(trim,colour,arc,r)
    }
    rail(.57,.071,carbon)
    rail(.536,.021,Au)
    rail(.62,.028,Ti)
    yield
    const x=s*lens.spread,y=-lens.drop
    loft(ball,Ti,[[-2.75,y,.46,.41,x],[-2.36,y,.61,.56,x],[-1.22,y,.69,.78,x],[-.68,y,.58,.83,x],[.84,y+.2,.42,.46,x]],.72)
    loft(ball,carbon,[[-lens.nose+.05,y,.33,.32,x],[-2.84,y,.39,.39,x],[-2.68,y,.53,.47,x],[-2.22,y,.58,.52,x]],1)
    ring(ball,Au,x,y,-lens.nose+.045,.35,2.3)
    oval(ball,ice,x,y,-lens.nose+.022,.23,.23,.022,true)
    for(const z of [-2.89,-3.04,-3.19]){
      ring(trim,z===-3.19?Ti:Au,x,y,z,.4,1.43)
    }
    line(trim,Au,[[s*.08,-.78,-2.29],[s*.84,-.65,-2.12],[s*1.56,-.45,-1.66],[s*2.08,-.29,-.9]],.053)
    line(trim,ice,[[s*1.58,-.69,-1.66],[s*1.93,-.52,-1.13],[s*2.05,-.48,-.72]],.032,true)
    for(let i=0;i<6;i++)panel(trim,joint,s*2.97,y,-2.1+i*.21,.23,.53,.087,.03).rotation.x=.29
    // Inset bank of load indicators, mounted inside the lower sill.
    yield
    panel(trim,nickel,s*.675,-.539,-1.39,.63,.156,.15,.027).rotation.z=s*.06
    panel(trim,joint,s*.675,-.539,-1.31,.605,.127,.063,.023).rotation.z=s*.06
    for(let i=0;i<8;i++){
      const u=.416+.068*i
      line(trim,i>5?Au:ice,[[s*u,-.55+i*.004,-1.27],[s*(u+.042),-.548+i*.004,-1.27]],.009,true)
    }
  }
  // Two draws at long range retain the projecting nose and dark glazing.
  loft(far,Ti,[[-2,-.72,2.9,.61],[.15,-.47,3.26,1.73],[4.78,-.36,4.1,2.46]],.68,12)
  oval(far,windowBlue,0,.1,-.71,2.15,1.86,1.95)
  for(const g of [shoe,ball,trim,far]){
    yield
    batch(g,g!==trim)
  }
  return {shoe,ball,trim,glass,far}
}

type Sight={station?:number,pan?:number,pitch?:number}
export function* fitExcavators(root:T.Group){
  const parts=tooling??=yield* casting()
  const mounts=stations.map(({name,x,z,yaw})=>{
    const mount=layer(root,name+' excavation pod')
    mount.position.set(x,stationEye,z)
    mount.rotation.y=yaw
    const shoe=parts.shoe.clone(),far=parts.far.clone()
    const head=parts.ball.clone(),trim=parts.trim.clone(),glass=parts.glass.clone()
    head.name='Twin cutter'
    head.add(trim,glass)
    mount.add(shoe,head,far)
    return {mount,shoe,head,far,trim,glass}
  })
  const at=new T.Vector3()
  function pointPod(camera:T.Camera,aim?:Sight,inside=false){
    for(const [i,{mount,shoe,head,far,trim,glass}] of mounts.entries()){
      const active=aim?.station===i
      const distance=mount.getWorldPosition(at).distanceTo(camera.position)
      head.visible=active||distance<(head.visible?212:187)
      shoe.visible=head.visible&&(!active||!inside)
      far.visible=!head.visible&&distance<(far.visible?535:490)
      trim.visible=active||distance<(trim.visible?111:99)
      glass.visible=!active||!inside
      head.rotation.set(active?aim.pitch??0:0,active?aim.pan??0:0,0,'YXZ')
    }
  }
  return {pointPod,pivots:mounts.map(m=>m.head)}
}

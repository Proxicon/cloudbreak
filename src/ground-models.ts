import * as T from 'three'
import { layer, sides } from './forge'
import { fitRoadLights } from './road-lights'
import { body, cockpit, distant, linkage, pilot, tyre } from './ground-shells'
import { profiles, type DrivePose, type RoadKind } from './driving'
export { seatEye } from './ground-shells'

type Rig={root:T.Group,wheels:T.Object3D[]}
type Instances=T.InstancedMesh[]
type Assembly={controls?:ReturnType<typeof cockpit>,root:T.Group,tyres:Instances,forks:Instances,dampers:Instances}
type GarageKind=Exclude<RoadKind,'ATV'>
type Detail={close?:Assembly,play?:Assembly,far?:T.Group,mode?:number,riders:T.Object3D[]}
const detail=new WeakMap<T.Object3D,Detail>()

function instances(root:T.Group,template:T.Group,count:number){
 const set:Instances=[]
 for(const child of template.children){
  if(!(child instanceof T.Mesh))continue
  const mesh=new T.InstancedMesh(child.geometry,child.material,count)
  mesh.castShadow=child.castShadow;mesh.receiveShadow=child.receiveShadow
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  // Local bounds enclose all wheels including suspension travel and steering.
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),4.4)
  root.add(mesh);set.push(mesh)
 }
 return set
}

function assemble(rig:Rig,kind:RoadKind,near:boolean):Assembly{
 const root=layer(rig.root,near?'Suspension and close detail':'Driving detail')
 const n=rig.wheels.length
 const tyres=kind==='ATV'?[]:instances(root,tyre(kind,near),n)
 if(kind!=='ATV')root.add(body(kind,near))
 const controls=near&&kind!=='ATV'?cockpit(root,kind):undefined
 return {root,tyres,controls,forks:near?instances(root,linkage(false),n*2):[],
  dampers:near?instances(root,linkage(true),n):[]}
}

export function createGroundModel(parent:T.Object3D,kind:GarageKind,distance=0):Rig{
 const root=layer(parent,kind),p=profiles[kind]
 fitRoadLights(root,kind)
 const wheels:T.Group[]=[]
 for(const side of sides)for(const z of p.axles){
  const pivot=layer(root,'Wheel '+wheels.length)
  pivot.position.set(side*p.track,p.radius,z)
  wheels.push(pivot)
 }
 const rig={root,wheels}
 poseGround(rig,kind,null,distance,0)
 return rig
}

const marker=new T.Object3D(),end=new T.Vector3(),up=new T.Vector3(0,1,0)
function link(parts:Instances,index:number,x:number,y:number,z:number,dx:number,dy:number){
 marker.position.set(x,y,z)
 end.set(dx,dy,0)
 marker.scale.set(1,end.length(),1)
 marker.quaternion.setFromUnitVectors(up,end.normalize())
 marker.updateMatrix()
 for(const mesh of parts)mesh.setMatrixAt(index,marker.matrix)
}

function articulate(a:Assembly,wheels:T.Object3D[],kind:RoadKind,near:boolean){
 const {radius:r,track}=profiles[kind]
 for(let i=0;i<wheels.length;i++){
  const o=wheels[i],{x,y,z}=o.position,s=Math.sign(x)
  if(a.tyres.length){
   marker.position.copy(o.position);marker.quaternion.copy(o.quaternion)
   if(s<0)marker.rotateY(Math.PI)
   marker.scale.setScalar(1);marker.updateMatrix()
   for(const mesh of a.tyres)mesh.setMatrixAt(i,marker.matrix)
  }
  if(!near)continue
  const hub=track-(kind==='Springbok'?.354:.26),bushing=kind==='ATV'?.377:.504
  // Two wishbones share an upright. The coil compresses between the
  // outer end of the lower arm and the tower inside the chassis.
  for(let j=0;j<2;j++){
   const h=j?.098:-.143
   link(a.forks,2*i+j,s*bushing,r+h,z,s*(hub-bushing),y-r)
  }
  const mount=kind==='Springbok'?.711:kind==='ATV'?.519:.742
  const top=kind==='Springbok'?1.588:kind==='ATV'?1.21:1.43
  link(a.dampers,i,s*(hub-.073),y-.106,z,s*(mount-hub+.073),top-y+.106)
 }
 for(const set of [a.tyres,a.forks,a.dampers])for(const mesh of set)mesh.instanceMatrix.needsUpdate=true
}

// Adapts both a garage model and the existing ATV. Fleet callers own the
// transform's position and unwrapped heading, including when on a deck.
export function poseGround(rig:Rig,kind:RoadKind,drive:DrivePose|null|undefined,distance:number,
 _dt:number,quality=1,occupied:number|boolean|readonly number[]=0){
 const {root,wheels}=rig,p=profiles[kind]
 let d=detail.get(root)
 if(!d){d={riders:[]};detail.set(root,d)}
 const scaled=distance/Math.max(.55,Math.min(1.4,quality))
 const mode=kind==='ATV'?Number(scaled>(d.mode===0?42:36)):scaled>(d.mode===2?115:137)?2:scaled>(d.mode===0?46:38)?1:0
 const near=mode===0
 const pitch=drive?.pitch??0,roll=drive?.roll??0
 root.rotation.set(-pitch,root.rotation.y,-roll,'YXZ')
 // Parked fleet members reuse the previous suspension matrices.
 let changed=d.mode!==mode
 for(let i=0;i<wheels.length;i++){
  const o=wheels[i],height=p.radius+(drive?.travel[i]??0)
  const spin=drive?.spin??0,steer=o.position.z>0?drive?.steer??0:0
  if(o.position.y===height&&o.rotation.x===spin&&o.rotation.y===steer)continue
  changed=true
  o.position.y=height
  o.rotation.set(spin,steer,0,'YXZ')
 }
 if(mode===2){
  if(!d.far){d.far=distant(kind);root.add(d.far)}
 }else{
  const a=near?(d.close??=assemble(rig,kind,true)):(d.play??=assemble(rig,kind,false))
  if(changed)articulate(a,wheels,kind,near)
  if(a.controls){
   const {steering,needles}=a.controls
   steering.rotation.z=2.74*(drive?.steer??0)
   needles[0].rotation.z=(drive?.load??0)*4.16-2.08
   needles[1].rotation.z=Math.min(1,Math.abs(drive?.speed??0)/p.speed)*4.16-2.08
  }
 }
 if(d.mode!==mode){
  d.mode=mode
  if(d.close)d.close.root.visible=near
  if(d.play)d.play.root.visible=mode===1
  if(d.far)d.far.visible=mode===2
 }
 for(let j=0;j<p.seats;j++){
  const riding=near&&(typeof occupied==='object'?occupied.includes(j):j<Number(occupied))
  if(riding&&!d.riders[j]){
   d.riders[j]=pilot(kind,j)
   root.add(d.riders[j])
  }
  if(d.riders[j])d.riders[j].visible=riding
 }
}

const hoop=new T.TorusGeometry(1,.011,6,72)
const arc=new T.TorusGeometry(1,.027,6,20,Math.PI*.42)
const membrane=new T.RingGeometry(.76,1,64)
const spark=new T.OctahedronGeometry(1)
export function groundRift(parent:T.Object3D){
 const root=layer(parent,'Garage rift')
 const tint=(color:number)=>new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide})
 const edge=tint(0x91fff8),band=tint(0xffc267),veil=tint(0x2bcfef)
 const floor=new T.Mesh(membrane,veil),sweep=new T.Mesh(hoop,edge)
 const glow=new T.PointLight(0x70eee9,0,7,2)
 const markers=new T.InstancedMesh(spark,edge,24)
 markers.boundingSphere=new T.Sphere(new T.Vector3(0,1.5,0),5)
 root.add(floor,sweep,markers,glow)
 floor.rotation.x=sweep.rotation.x=-Math.PI/2
 const arcs=Array.from({length:4},(_,j)=>{
  const o=new T.Mesh(arc,j%2?band:edge)
  root.add(o);return o
 })
 root.visible=false
 return {root,show(p:{x:number,y:number,z:number,yaw?:number},phase:number,reduced=false,entering=true){
  root.visible=phase>0&&phase<1
  if(!root.visible)return
  root.position.set(p.x,p.y+.076,p.z);root.rotation.y=p.yaw??0
  const pulse=Math.sin(Math.PI*phase),u=entering?phase:1-phase
  const radius=T.MathUtils.smoothstep(phase,0,.19)*(1-T.MathUtils.smoothstep(phase,.76,1))
  edge.opacity=pulse*(reduced?.39:.96);band.opacity=edge.opacity*.91
  veil.opacity=pulse*(reduced?.13:.32)
  glow.intensity=reduced?0:18*pulse
  glow.position.y=sweep.position.y=.07+2.88*u
  floor.scale.set(2.56*radius,3.93*radius,1)
  sweep.scale.set(2.45*radius,3.78*radius,3)
  for(let i=0;i<4;i++){
   const o=arcs[i]
   o.rotation.set(-Math.PI/2,0,Math.PI*.5*i+u)
   o.scale.setScalar((3.2+.42*pulse)*radius)
   o.position.y=.05+.39*pulse
  }
  for(let i=0;i<markers.count;i++){
   const angle=i*Math.PI/12+.48*u,h=(i*.391+u)%1
   marker.position.set(Math.sin(angle)*2.46*radius,h*3,Math.cos(angle)*3.72*radius)
   marker.rotation.set(0,angle,0)
   marker.scale.set(.038,.27*Math.sin(Math.PI*h),.038)
   marker.updateMatrix()
   markers.setMatrixAt(i,marker.matrix)
  }
  markers.instanceMatrix.needsUpdate=true
 }}
}

// One bounded pool per scene for all driven vehicles. Only actual contacts
// shed particles. Landing, loose powder and the ford use the same wheel pose.
type Surface={caves:{level:(x:number,y:number,z:number)=>number},heightAt:(x:number,z:number)=>number}
export function tyreWake(scene:T.Scene){
 const life=.51,budget=72
 const mat=new T.MeshBasicMaterial({transparent:true,opacity:.51,depthWrite:false})
 const grains=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),mat,budget)
 grains.name='Tread spray';grains.frustumCulled=false;grains.count=0;scene.add(grains)
 const pool=Array.from({length:budget},()=>({p:new T.Vector3(),v:new T.Vector3(),color:new T.Color(),age:life,size:0}))
 const phase=new WeakMap<T.Group,number>()
 const p=new T.Vector3()
 let head=0
 return {
  clear(){for(const grain of pool)grain.age=life;grains.count=0},
  scatter(rig:Rig,kind:RoadKind,drive:DrivePose,world:Surface,planet:number,dt:number,low:boolean){
   if(!drive.contacts||Math.abs(drive.speed)<2)return
   const key=rig.root,n=rig.wheels.length
   const last=phase.get(key)??0,now=last+dt*Math.min(low?18:46,Math.abs(drive.speed)*1.96+14*drive.slip)
   phase.set(key,now)
   for(let i=Math.floor(last);i<Math.floor(now);i++){
    const j=i%n
    if(!(drive.contacts&(1<<j)))continue
    const o=rig.wheels[j]
    p.copy(o.position);p.y-=profiles[kind].radius
    p.applyQuaternion(key.quaternion).add(key.position)
    const water=world.caves.level(p.x,p.y,p.z),wet=water>p.y+.046&&water<p.y+1.7
    const snow=drive.powder
    if(!wet&&!snow&&(Math.abs(p.y-world.heightAt(p.x,p.z))>.44||planet!==1&&drive.slip<.2))continue
    const g=pool[head++%budget],s=Math.sign(o.position.x)
    g.p.copy(p);g.p.y=(wet?water:p.y)+.062;g.age=0
    g.color.set(wet?0x9ee0f7:snow?0xe8f6ff:planet===1?0xcf8658:0xbca98e)
    const a=key.rotation.y
    const rear=-drive.speed*(.085+.08*Math.abs(Math.sin(i*16.4))),side=s*(.56+.91*Math.abs(Math.cos(i*7)))
    g.v.set(side*Math.cos(a)+rear*Math.sin(a),(wet?2.58:1.93)+Math.sin(i*4.29),rear*Math.cos(a)-side*Math.sin(a))
    g.size=(wet?.106:snow?.091:.14)*(.72+drive.slip)
   }
  },
  step(dt:number){
   let n=0
   for(const g of pool)if((g.age+=dt)<life){
    g.v.y-=12*dt;g.p.addScaledVector(g.v,dt)
    const h=g.size*(1-g.age/life)
    marker.position.copy(g.p);marker.rotation.set(g.age*7,0,g.age*4)
    marker.scale.set(h,1.21*h,h);marker.updateMatrix()
    grains.setMatrixAt(n,marker.matrix);grains.setColorAt(n++,g.color)
   }
   grains.count=n
   if(n){grains.instanceMatrix.needsUpdate=true;grains.instanceColor!.needsUpdate=true}
  }
 }
}

import * as T from 'three'
import {buildChannel,maxChannelSegments} from '../vendor/allweatherjs/weather/channel.js'

// The storm owns time and position. This module owns only the visible path
// and the two short-lived sources of light on nearby surfaces.
const clamp=T.MathUtils.clamp
const capacity=maxChannelSegments*2+1

// Radiance before exposure. Arrival is the distance travelled down the
// winding channel, so the return reaches the bottom first.
export function radiance(pulse,segment){
 const {t0,t1,level}=segment
 const front=clamp((pulse.leader-t0)/Math.max(t1-t0,.003),0,1)
 if(pulse.age<0)return front*pulse.bolt*(level?2.36:4.7)
 const since=pulse.age-(1-t0)*.014
 const rise=clamp((since+.001)*295,0,1)
 const sustain=level ? .102+.898*Math.exp(-8.6*pulse.age) : 1
 const peak=6.85*pulse.returnStroke+1.17*pulse.bolt
 return front*T.MathUtils.lerp(.023,sustain*peak,rise)
}

function filament(){
 // One soft strip across the core, a round falloff across each halo.
 const side=64,rgba=new Uint8Array(side*side*4).fill(255)
 for(let i=0;i<side*side;i++){
  const x=(i%side+.5)*2/side-1,y=(Math.floor(i/side)+.5)*2/side-1
  const falloff=Math.max(0,1-x*x-y*y)
  rgba[4*i+3]=Math.round(255*falloff**3)
 }
 const tex=new T.DataTexture(rgba,side,side)
 tex.minFilter=tex.magFilter=T.LinearFilter
 tex.needsUpdate=true
 return tex
}

function ribbon(){
 const geometry=new T.BufferGeometry()
 const points=new T.BufferAttribute(new Float32Array(capacity*12),3)
 const colours=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage)
 const uv=new T.BufferAttribute(new Float32Array(capacity*8),2)
 const index=new Uint16Array(capacity*6)
 for(let i=0;i<capacity;i++){
  const j=i*4
  index.set([j,j+1,j+2,j+2,j+1,j+3],i*6)
  // Quad zero is the contact glow, followed by core/halo pairs.
  // Sample the centre row along each core so its ends join cleanly.
  uv.array.set(i%2?[0,.5,1,.5,0,.5,1,.5]:[0,0,1,0,0,1,1,1],i*8)
 }
 geometry.setIndex(new T.BufferAttribute(index,1))
 geometry.setAttribute('position',points)
 geometry.setAttribute('color',colours)
 geometry.setAttribute('uv',uv)
 const texture=filament()
 const material=new T.MeshBasicMaterial({map:texture,vertexColors:true,fog:false,transparent:true,
  side:T.DoubleSide,forceSinglePass:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})
 geometry.userData.discharge=true
 const mesh=new T.Mesh(geometry,material)
 mesh.name='Cloud discharge'
 mesh.renderOrder=6
 mesh.visible=false
 const bounds=new T.Box3(),a=new T.Vector3(),b=new T.Vector3()
 const side=new T.Vector3(),axis=new T.Vector3(),ray=new T.Vector3(),corner=new T.Vector3()
 const weights=new Float32Array(maxChannelSegments)
 const blur=new Float32Array(maxChannelSegments)
 let path=[],count=0
 const attenuation=[1,.47,.27,.15]
 function quad(start,width,extension){
  for(let v=0;v<4;v++){
   corner.copy(v<2?a:b).addScaledVector(axis,v<2?-extension:extension)
    .addScaledVector(side,v%2?width:-width)
   bounds.expandByPoint(corner)
   points.setXYZ(start+v,corner.x,corner.y,corner.z)
  }
 }
 function face(eye){
  axis.subVectors(b,a).normalize()
  ray.subVectors(eye,a)
  side.crossVectors(axis,ray)
  if(side.lengthSq()<1e-9){
   ray.set(Math.abs(axis.x)<.8?1:0,0,Math.abs(axis.x)<.8?0:1)
   side.crossVectors(axis,ray)
  }
  side.normalize()
 }
 function rebuild(segments,eye,contact,source,detail){
  path=segments
  const distance=eye.distanceTo(contact)
  const scale=clamp(distance*.00175,.36,4.6)
  bounds.makeEmpty()
  count=0
  for(const s of path){
   if(s.level>detail)break // The library emits levels in increasing order.
   a.copy(s.a);b.copy(s.b)
   const length=a.distanceTo(b)
   face(eye)
   const width=scale*(s.level ? .39+.52*s.power : 1.26)
   const halo=width*(detail===1?3.8:6)
   const veil=T.MathUtils.smoothstep(source-a.y,0,Math.min(125,(source-contact.y)*.3))
   weights[count]=s.power*veil*attenuation[s.level]
   blur[count]=.28*length/(length+halo)
   quad(count*8+4,width,width*.35)
   quad(count*8+8,halo,halo*.6)
   count++
  }
  // A small pool of scattered light right at the foot of the channel.
  a.copy(contact);b.copy(contact);b.y+=8
  face(eye)
  quad(0,23,19)
  geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
  geometry.setDrawRange(0,(2*count+1)*6)
  points.needsUpdate=true
  mesh.userData.segments=count
 }
 function tint(start,r,g,b){
  for(let v=0;v<4;v++)colours.setXYZ(start+v,r,g,b)
 }
 function paint(s){
  for(let i=0;i<count;i++){
   const k=weights[i]*radiance(s,path[i])
   tint(8*i+4,k*.837,k*.893,k)
   const haze=k*blur[i]
   tint(8*i+8,haze*.32,haze*.54,haze)
  }
  tint(0,s.impact*3.4,s.impact*3.1,s.impact*2.9)
  colours.clearUpdateRanges()
  colours.addUpdateRange(0,(count*2+1)*12)
  colours.needsUpdate=true
 }
 return {mesh,rebuild,paint,dispose(){geometry.dispose();texture.dispose();material.dispose()}}
}

export function discharge(scene,ground,modern=false){
 const native=!!scene.userData.nativeOcean
 const contact=new T.Vector3(),lastEye=new T.Vector3()
 const light=scene.userData.discharge={foot:new T.Vector4(0,0,0,0),channel:new T.Vector4(0,0,0,0)}
 // Keep the Three.js light count constant to avoid recompiling materials
 // on the first flash. Gelatin uses separate inputs outside its lamp budget.
 const lamps=native?[]:[new T.PointLight(0xfff1e2,0,235),new T.PointLight(0xaccdff,0,460)]
 for(const lamp of lamps){
  lamp.userData.strikeOrigin=contact
  scene.add(lamp)
 }
 const strip=ribbon(),mesh=strip.mesh
 // Direct WebGL accumulates the glow in display space. Leave headroom at bends.
 if(!native&&!modern)mesh.material.opacity=.38
 mesh.userData.strikeOrigin=contact
 mesh.matrixAutoUpdate=false
 scene.add(mesh)
 let key='',segments=[],quality=0,previousAge=NaN,previousBolt=NaN
 const source=new T.Vector3(),lower=new T.Vector3()
 function draw(eye,air,covered){
  const s=air.strike
  mesh.visible=false
  light.foot.w=light.channel.w=0
  for(const lamp of lamps)lamp.intensity=0
  if(!s||!(s.bolt>.0001)||eye.y>air.top+230)return
  const y=ground(s.x,s.z,false),top=air.sourceY
  if(![s.x,y,s.z,top,s.cloudX,s.cloudZ].every(Number.isFinite)||top<=y)return
  if(!Number.isInteger(s.seed)||!Number.isInteger(s.index))return
  const samples=scene.userData.cloudSamples??13
  const detail=samples<=6?1:samples>=20?3:2
  const changed=key!==s.id||contact.x!==s.x||contact.z!==s.z||contact.y!==y||
    source.x!==s.cloudX||source.z!==s.cloudZ||source.y!==top
  if(changed){
   key=s.id
   contact.set(s.x,y,s.z)
   source.set(s.cloudX,top,s.cloudZ)
   segments=buildChannel({id:s.index+1,x:s.x,y:top,z:s.z,cloudX:s.cloudX,cloudZ:s.cloudZ},s.seed,y)
   lower.copy(segments.find(v=>v.t1>=.78).b)
  }
  // A moving camera may need new ribbon normals, never a new random path.
  if(changed||quality!==detail||eye.distanceTo(lastEye)>Math.max(5,.08*eye.distanceTo(contact))){
   lastEye.copy(eye)
   quality=detail
   strip.rebuild(segments,eye,contact,top,detail)
   previousAge=NaN
  }
  if(s.age!==previousAge||s.bolt!==previousBolt){
   strip.paint(s)
   previousAge=s.age;previousBolt=s.bolt
  }
  scene.updateWorldMatrix(true,false)
  mesh.matrix.copy(scene.matrixWorld).invert()
  mesh.matrixWorldNeedsUpdate=true
  mesh.visible=true
  if(covered||s.age<0)return
  // Follow the lower trunk so the flash lights the bend above the contact.
  light.foot.set(s.x,y+25,s.z,12500*s.impact)
  light.channel.set(lower.x,lower.y,lower.z,detail===1?0:(detail===2?39000:58000)*s.returnStroke)
  for(let i=0;i<lamps.length;i++){
   const p=i?light.channel:light.foot
   lamps[i].position.set(p.x,p.y,p.z).applyMatrix4(mesh.matrix)
   lamps[i].intensity=p.w
  }
 }
 return {draw,dispose(){
  scene.remove(mesh,...lamps)
  strip.dispose()
  for(const lamp of lamps)lamp.dispose()
  delete scene.userData.discharge
 }}
}

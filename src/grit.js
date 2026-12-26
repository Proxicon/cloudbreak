import * as T from 'three'
import {dustMask,minerals} from './relief.js'
import {dustAxis,rise} from './dust.js'
const {rand:hash}=minerals()
const tau=2*Math.PI
const fract=(x)=>x-Math.floor(x)

// Soft rotating patches provide depth between the solid grains. Generate the
// mask once, and use ordinary instancing so Gelatin and Three see the same pose.
/** @param {T.Scene} scene @param {(x:number,z:number)=>number} floor */
export function grit(scene,floor){
 const mask=new T.DataTexture(dustMask(96),96,96)
 mask.magFilter=mask.minFilter=T.LinearFilter
 mask.needsUpdate=true
 function layer(name,geometry,count,opacity,soft=false){
  const material=new T.MeshBasicMaterial({transparent:true,opacity,map:soft?mask:null,fog:false,depthWrite:false})
  const mesh=new T.InstancedMesh(geometry,material,count)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.name=name;mesh.count=0;mesh.frustumCulled=false;mesh.renderOrder=soft?4:5
  mesh.userData.projectedDust=true
  scene.add(mesh)
  return mesh
 }
 const columns=layer('Dust devils',new T.PlaneGeometry(),720,.21,true)
 const sheets=layer('Blowing dust',new T.PlaneGeometry(),240,.15,true)
 const grains=layer('Ember grit',new T.OctahedronGeometry(1),900,.85)
 const layers=[columns,sheets,grains]
 const matrix=new T.Matrix4(),colour=new T.Color(),centre={x:0,z:0}
 const right=new T.Vector3(),up=new T.Vector3(),normal=new T.Vector3(),north=new T.Vector3(0,1,0)
 const eye=new T.Vector3()
 let light=1,curve=0,radius=0

 function place(mesh,x,y,z,tint){
  if(mesh.count>=mesh.instanceMatrix.count)return
  // At flight height the foot must bend with the terrain. A batch can
  // span more than one column, so project individual centres before upload.
  if(curve>0){
   const dx=x-eye.x,dz=z-eye.z,range=Math.max(.001,Math.hypot(dx,dz))
   const arc=range/radius,k=(radius+y)*Math.sin(arc)/range
   x+=dx*(k-1)*curve;z+=dz*(k-1)*curve
   y+=(radius+y)*(Math.cos(arc)-1)*curve
  }
  matrix.setPosition(x,y,z)
  colour.setRGB(.28+.72*tint,.085+.43*tint,.03+.21*tint).multiplyScalar(light)
  mesh.setMatrixAt(mesh.count,matrix)
  mesh.setColorAt(mesh.count++,colour)
 }

 function puff(mesh,x,y,z,w,h,angle,tint){
  normal.set(eye.x-x,eye.y-y,eye.z-z)
  const distance=normal.length(),fade=rise((distance-.5)/Math.max(2,h*.53))
  if(fade*w<.04)return
  normal.multiplyScalar(1/distance)
  right.crossVectors(north,normal)
  if(right.lengthSq()<1e-6)right.set(1,0,0)
  right.normalize().applyAxisAngle(normal,angle)
  up.crossVectors(normal,right)
  matrix.makeBasis(right.multiplyScalar(w*fade),up.multiplyScalar(h*fade),normal)
  place(mesh,x,y,z,tint)
 }

 // Cells stay fixed in the terrain. A particle crosses part of a cell in one
 // gust, fading at both ends of its flight so the next gust can start cleanly.
 function sweep(air,budget){
  const {flow,time,seed}=air
  const load=air.dust*rise(Math.hypot(flow.x,flow.z)*1.7)
  if(load<.01||Math.abs(eye.y-floor(eye.x,eye.z))>125)return
  const pitch=8,ix=Math.floor(eye.x/pitch),iz=Math.floor(eye.z/pitch)
  const reach=budget===0?4:6
  const speed=Math.hypot(flow.x,flow.z),wx=flow.x/speed,wz=flow.z/speed
  sheets.material.opacity=.34*load
  for(let i=ix-reach;i<=ix+reach;i++)for(let j=iz-reach;j<=iz+reach;j++){
   const a=hash(i,j,seed),b=hash(i,j,seed+97)
   const x0=(i+a)*pitch,z0=(j+b)*pitch
   const weight=rise((pitch*reach-Math.hypot(x0-eye.x,z0-eye.z))/13)
   if(weight<=0)continue
   const pulse=.5+.5*Math.sin(2.8*a+.13*x0-.08*z0-time*2)
   const lift=(.18+.82*pulse)*(.3+.7*flow.gust)
   const amount=1+(budget+1)*2
   for(let k=0;k<amount;k++){
    const f=fract(a+k*.618),g=fract(b+k*.413)
    const age=fract(time/(1.45+g)+f)
    const arc=Math.sin(age*Math.PI),along=(age-.5)*(10+5*g)*Math.min(speed,2),side=6*(f-.5)
    const x=x0+along*wx-side*wz,z=z0+along*wz+side*wx
    const y=floor(x,z)
    if(!Number.isFinite(y)||Math.abs(eye.y-y)>54)continue
    const strength=arc*weight*rise((54-Math.abs(eye.y-y))/29)
    const altitude=.05+arc*(.14+lift*(.95+3*g*g))
    if(!k){
     // Keep the feathered edge at ground level. A dense part of a
     // billboard intersecting the floor leaves a hard horizontal seam.
     const height=(1.4+3.6*lift)*strength
     puff(sheets,x,y+.43*height+.12*altitude,z,(10+11*a)*strength,height,.04*Math.sin(f*6+age),.54+.46*b)
    }else{
     const size=(.012+.047*g)*strength*Math.sqrt(load)
     if(size<.003)continue
     matrix.set(size*1.8*wx,0,-size*wz,0,0,size*.63,0,0,size*1.8*wz,0,size*wx,0,0,0,0,1)
     place(grains,x,y+altitude,z,f)
    }
   }
  }
 }

 function column(d,t,budget){
  const dist=Math.hypot(eye.x-d.x,eye.z-d.z)
  if(dist>1300||eye.y>d.height+1150)return
  const base=floor(d.x,d.z)
  if(!Number.isFinite(base))return
  const fade=d.strength*rise((1300-Math.hypot(dist,eye.y-base))/500)
  if(fade<.003)return
  const r=d.radius,phase=d.phase
  // Overlapping strands of different ages turn around a shared, bending axis.
  // Thin the outside strands first. The central curl persists in distant views.
  const detail=rise((620-dist)/450)
  const count=88+budget*44
  for(let i=0;i<count;i++){
   const a=fract(i*.75487766),b=fract(i*.56984029)
   const u=fract(t*(.083+.014*(i%3))+i*.381966)
   const envelope=rise(u*11)*rise((1-u)*4)
   const size=fade*envelope*(i<88?1:detail)
   if(size<.005)continue
   dustAxis(d,t,u,centre)
   const turn=phase+t*(1.18+.11*(i%3))-u*11+(i%3)*tau/3+(b-.5)*1.65
   const width=r*(.54+.77*u+.4*Math.cos(4*u+1.8))
   const orbit=(.23+.77*a)*width
   const x=centre.x+Math.cos(turn)*orbit,z=centre.z-Math.sin(turn)*orbit
   const y=base+u*d.height
   const span=(1.45+1.28*b)*width*Math.sqrt(size)
   puff(columns,x,y,z,span,span*(1.22+.56*a),turn*.56,.39+.37*Math.cos(turn)+.22*a)
  }
  // A wider, broken spiral connects the skirt to the core. Its outer
  // edge stays visible when the pilot passes through the narrow waist.
  for(let i=0;i<34;i++){
   const age=fract(t*.21+i/34),turn=phase+t*2.9-7.1*age
   const u=.32*age,orbit=r*(1.15-.42*age)
   dustAxis(d,t,u,centre)
   const span=r*fade*detail*Math.sin(Math.PI*age)
   puff(columns,centre.x+orbit*Math.cos(turn),base+d.height*u,centre.z-orbit*Math.sin(turn),
    span*1.7,span,.5*Math.cos(turn),.36+.34*Math.sin(turn))
  }
  // Broad, turbulent skirt. Each tuft takes its height from the moving
  // footprint, so it can climb an edited slope without hovering above it.
  for(let i=0;i<42;i++){
   const a=fract(i*.618),u=fract(t*(.37+.13*a)+i/42)
   const bearing=phase+i*2.4+t*.86-u*1.4
   const radius=r*(.36+u*(1.1+2.5*a))
   const x=d.x+radius*Math.cos(bearing),z=d.z-radius*Math.sin(bearing)
   const y=floor(x,z)
   if(!Number.isFinite(y)||Math.abs(y-base)>r*2)continue
   const span=r*(1.35+a)*Math.sin(u*Math.PI)*fade
   puff(columns,x,y+.42*span,z,1.6*span,span,.15*Math.sin(bearing),.6+.36*a)
  }
  if(dist>230)return
  for(let i=0;i<65+budget*36;i++){
   const a=fract(.732*i),b=fract(.431*i)
   const u=fract(t/(1.65+2.4*a)+b),lift=Math.sin(u*Math.PI)
   const altitude=lift*(.06+.44*b*b)
   dustAxis(d,t,altitude,centre)
   const bearing=phase+i*2.4+u*(6+3*a),orbit=r*(.52+.58*a+u*u*(1.4+b))
   const x=centre.x+Math.cos(bearing)*orbit,z=centre.z-Math.sin(bearing)*orbit
   const size=(.05+.2*a*a)*lift*fade*rise((230-dist)/120)
   if(size<.004)continue
   const ground=floor(x,z)
   if(!Number.isFinite(ground))continue
   // Rejoin local ground at both ends, even on a freshly cut slope.
   const y=Math.max(ground,ground+(base-ground)*rise(lift)+altitude*d.height)
   matrix.makeRotationY(bearing*3).scale(right.set(size*1.6,size*.49,size))
   place(grains,x,y,z,.05+.63*b)
  }
 }
 function draw(camera,air,quality){
  eye.copy(camera)
  light=air.daylight
  radius=air.radius
  curve=radius?T.MathUtils.smoothstep(eye.y,55,260):0
  sweep(air,quality)
  for(const d of air.devils)column(d,air.time,quality)
  for(const m of layers){
   if(!m.count)continue
   m.visible=true;m.instanceMatrix.needsUpdate=true
   if(m.instanceColor)m.instanceColor.needsUpdate=true
  }
  return {grit:grains.count,columns:columns.count}
 }
 function clear(){for(const m of layers){m.count=0;m.visible=false}}
 return {draw,clear,dispose(){
  for(const m of layers){scene.remove(m);m.dispose();m.material.dispose();m.geometry.dispose()}
  mask.dispose()
 }}
}

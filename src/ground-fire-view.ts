import * as T from 'three'
import {sound} from './audio'
import {createFireVolume,type FlamePort} from './fire-volume'
import {centre,jitter,pitch,spread} from './ground-fire'
import type {FireImpact} from './fire-impacts'
import type {createWorld} from './world'

type World=ReturnType<typeof createWorld>
const smooth=T.MathUtils.smoothstep,offset=(i:number)=>(i%9-4)*pitch,row=(i:number)=>(Math.floor(i/9)-4)*pitch
const bin=(x:number,z:number)=>Math.floor(x/4)+Math.floor(z/4)*1048576

function footprint(world:World,b:FireImpact){
 const {x,z,y,grass}=b
 function ground(u:number,v:number){
  if(!u&&!v)return y
  const a=x+u,c=z+v,h=world.bedAt(a,c)
  if(!world.grows(a,c)||world.water(a,c)>h||world.ice.top(a,c)>h||Math.abs(h-y-u*b.dx-v*b.dz)>.42)return NaN
  return h
 }
 const front=spread(b,ground)
 return {x,z,y,grass,seed:b.seed,front,ground,check:0,fade:0,rank:new Float32Array(8),picks:new Int16Array(8)}
}
type Patch=ReturnType<typeof footprint>

// Both the vegetation tint and the transparent ground film sample the same
// burn scar. No change to the tile cache, cleared cells, resources or saves.
function marks(scene:T.Scene){
 const bins=new Map<number,Patch[]>()
 function tint(x:number,z:number){
  const patches=bins.get(bin(x,z))
  let amount=0
  if(patches)for(const p of patches){
   const i=Math.round((x-p.x)/pitch)+4,j=Math.round((z-p.z)/pitch)+4
   if(i<0||i>8||j<0||j>8)continue
   amount=Math.max(amount,Math.min(1,p.front.grid.char[9*j+i]*16)*p.fade)
  }
  return 1-.91*amount
 }
 function add(p:Patch){
  if(!p.grass)return
  for(let x=p.x-2;x<=p.x+2;x+=4)for(let z=p.z-2;z<=p.z+2;z+=4){
   const k=bin(x,z)
   let a=bins.get(k)
   if(!a)bins.set(k,a=[])
   a.push(p)
  }
  scene.userData.burnTint=tint
 }
 return {add,clear(){bins.clear();scene.userData.burnTint=undefined}}
}

function wisps(scene:T.Scene){
 const shape=new T.PlaneGeometry(1,1),pose=new T.Object3D()
 const pixels=new Uint8Array(32*32*4)
 for(let i=0;i<1024;i++){
  const r=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)/16
  pixels.set([255,255,255,Math.round(255*(1-smooth(r,.08,.98)))],i*4)
 }
 const map=new T.DataTexture(pixels,32,32)
 map.minFilter=map.magFilter=T.LinearFilter
 map.needsUpdate=true
 function batch(color:number,opacity:number,count:number,hot=false){
  const mat=new T.MeshBasicMaterial({color,map,transparent:true,opacity,depthWrite:false,side:T.DoubleSide,
    blending:hot?T.AdditiveBlending:T.NormalBlending})
  mat.forceSinglePass=true
  if(hot)mat.userData.surface=27
  const mesh=new T.InstancedMesh(shape,mat,count)
  mesh.frustumCulled=false;mesh.count=0
  mesh.name=hot?'Flying embers':'Surface burn'
  scene.add(mesh)
  return mesh
 }
 const soot=[.11,.24,.39,.58].map(a=>batch(0x1d100b,a,1024))
 const ash=batch(0x514742,.14,68),mist=batch(0xd6e5ec,.22,54),spark=batch(0xffb13e,.95,148,true)
 const all=[...soot,ash,mist,spark]
 const slope=new T.Matrix4()
 function patch(b:FireImpact,x:number,y:number,z:number,width:number,level:number){
  if(level<.015)return
  const mesh=soot[Math.min(3,Math.floor(level*4))]
  if(mesh.count===mesh.instanceMatrix.count)return
  const r=width*smooth(level,0,.23)
  slope.set(r,0,0,x,r*b.dx,-r*b.dz,1,y+.027,0,-r,0,z,0,0,0,1)
  mesh.setMatrixAt(mesh.count++,slope)
 }
 function draw(mesh:typeof spark,x:number,y:number,z:number,w:number,h:number){
  if(w<=.002||mesh.count===mesh.instanceMatrix.count)return
  pose.position.set(x,y,z);pose.scale.set(w,h,1);pose.updateMatrix()
  mesh.setMatrixAt(mesh.count++,pose.matrix)
 }
 return {patch,draw,ash,mist,spark,
  begin(camera:T.Camera){for(const mesh of all)mesh.count=0;pose.quaternion.copy(camera.quaternion)},
  end(){for(const mesh of all)if(mesh.count)mesh.instanceMatrix.needsUpdate=true},
  dispose(){for(const mesh of all){scene.remove(mesh);mesh.dispose();mesh.material.dispose()}shape.dispose();map.dispose()}}
}

function fireSound(){
 let last=-Infinity,planet=-1
 const seen=new Set<number>()
 return (events:readonly FireImpact[],time:number,id:number)=>{
  const continuous=id===planet&&time>=last&&time-last<.5
  const fresh=(at:number)=>continuous&&at>last&&at<=time&&time-at<.25
  let bed:FireImpact|undefined
  for(const b of events){
   if(time<b.start)continue
   const rate=.91+.17*jitter(b.seed)
   if(b.kind==='ice'||b.quenched!==undefined){
    if(b.quenched!==undefined?fresh(b.quenched):continuous&&!seen.has(b.id)&&time-b.start<.25)
     sound.play('firequench','environment',.32,rate,b,40,.2)
   }else if(b.kind==='soil'){
    if(!b.flare&&continuous&&!seen.has(b.id)&&time-b.start<.25)
     sound.play('firecatch','environment',.82,rate,b,45,.18)
    if(fresh(b.end))sound.play('fireout','environment',.18,rate*.81,b,30,.21)
    if(!bed&&b.end>time)bed=b
   }
  }
  if(bed)sound.bed('firebrush','environment',(.56+.14*Math.min(1,bed.grass))*smooth(bed.end-time,0,.38),
   .95+.08*jitter(bed.seed),bed,43,true,'ground brush')
  seen.clear()
  for(const b of events)seen.add(b.id)
  last=time;planet=id
 }
}

export function groundFireView(scene:T.Scene,world:World,modern:boolean){
 const volume=createFireVolume(scene,modern),film=wisps(scene),grass=marks(scene),play=fireSound()
 const lamps=[0,1].map(()=>{
  const lamp=new T.PointLight(0xff7f2a,0,6,1.6)
  lamp.name='Ground fire spill'
  scene.add(lamp)
  return lamp
 })
 const ports:FlamePort[]=[],cache=new Map<number,Patch>(),visible:FireImpact[]=[]
 const stats={active:0,ports:0,marks:0,steam:0,lights:0}
 let now=0,planet=-1
 function update(events:readonly FireImpact[],time:number,camera:T.Camera,low:boolean,quiet:boolean){
  const eye=camera.position,seed=world.seed(),wind=world.air().flow
  if(time<now||seed!==planet)cache.clear()
  planet=seed;now=time
  const limit=low?26:74
  const distance=(b:FireImpact)=>(eye.x-b.x)**2+(eye.y-b.y)**2+(eye.z-b.z)**2
  visible.length=ports.length=0
  stats.active=stats.marks=stats.steam=stats.lights=0
  for(const b of events)if(time>=b.start&&time<b.fade&&distance(b)<(low?115:190)**2)visible.push(b)
  visible.sort((a,b)=>distance(a)-distance(b))
  for(const id of cache.keys())if(!visible.some(b=>b.id===id))cache.delete(id)
  for(const lamp of lamps)lamp.intensity=0
  film.begin(camera);grass.clear()
  for(const b of visible){
   const {x,y,z,dx,dz,kind,seed,quenched}=b
   const age=time-b.start,left=b.end-time,d=Math.sqrt(distance(b))
   const steam=kind==='ice'||quenched!==undefined
   const fire=!steam&&kind==='soil'&&left>0
   const gain=smooth(age,0,.15)*smooth(left,0,.67)
   const fade=smooth(b.fade-time,0,Math.min(55,b.fade-b.end))
   const height=(b.arc?1.16:.73)+Math.min(1.7,b.grass)*.91
   let smoke=0
   if(steam)stats.steam++
   else if(kind==='rock'){
    film.patch(b,x,y,z,1.2,fade*.83)
    stats.marks++
   }else{
    let p=cache.get(b.id)
    if(!p||p.x!==x||p.y!==y||p.z!==z||p.grass!==b.grass||p.seed!==seed){
     p=footprint(world,b);cache.set(b.id,p)
    }
    const {grid,cells,advance,block}=p.front
    if(time>=p.check&&fire){
     p.check=time+.1
     for(const i of cells)if(i!==centre&&grid.fuel[i]>0&&!Number.isFinite(p.ground(offset(i),row(i))))block(i)
    }
    advance(age)
    p.fade=fade;grass.add(p)
    p.rank.fill(0);p.picks.fill(-1)
    const zones=low||d>50?4:8
    for(const i of cells){
     const u=offset(i),v=row(i),burn=Math.min(1,grid.char[i]*16)
     smoke+=grid.smoke[i]
     if(burn<=0)continue
     film.patch(b,x+u,grid.elevation[i],z+v,b.grass?.82:1.57,fade*burn)
     if(!fire||i===centre||d>86)continue
     const sector=Math.floor((Math.atan2(v,u)+Math.PI)*zones/(2*Math.PI))%zones
     const rank=grid.heat[i]*burn*(.15+Math.min(1,Math.hypot(u,v)))*(.78+.22*jitter(seed+i))
     if(rank>p.rank[sector]){p.picks[sector]=i;p.rank[sector]=rank}
    }
    stats.marks++
    if(fire){
     stats.active++
     if(ports.length<limit)ports.push({x,y,z,dx,dz,seed,width:b.grass?1.18:.94,height,gain})
     for(const i of p.picks){
      if(i<0||ports.length>=limit)continue
      ports.push({x:x+offset(i),y:grid.elevation[i],z:z+row(i),dx,dz,width:.82,
       height:height*(.64+.38*jitter(seed-i)),seed:seed+i,gain:gain*smooth(grid.heat[i],.19,.8)})
     }
     if(d<45&&stats.lights<lamps.length){
      const lamp=lamps[stats.lights++]
      lamp.position.set(x,y+.39*height,z)
      lamp.intensity=gain*(quiet?2.4:5.7+.83*Math.sin(12*time+seed))*height*(1-smooth(d,34,45))
     }
    }
   }
   if(d>70)continue
   if(steam||smoke>.001&&left>-.86){
    const life=steam?time-(quenched??b.start):age
    for(let j=0;j<(low?2:5);j++){
     const a=steam?life*1.24-j*.087:(time*.52+j*.2)%1
     if(a<0||a>1||!steam&&a*1.92>life)continue
     const w=(steam?.95:.4+.55*Math.min(1,smoke))*Math.sin(a*Math.PI)**.6*(steam?1:smooth(left,-.86,.16))
     const side=.38*Math.sin(seed+j*59+a*3)
     film.draw(steam?film.mist:film.ash,x+side+a*wind.x*.35,y+.07+(steam?1.4:height+1.6)*a,z-side+a*wind.z*.35,w,w*1.24)
    }
   }
   if(!quiet&&!steam&&(fire||kind==='rock'&&age<.46)){
    for(let j=0;j<(low?4:10);j++){
     const a=fire?(time*1.18+j*.1)%1:age/.46
     if(fire&&a>age*1.18)continue
     const angle=6.28*jitter(seed+j),r=a*(fire?.87:1.28)*(.55+.45*jitter(seed-j))
     const w=(.023+.028*jitter(seed+2*j))*(fire?gain:1)*Math.sin(a*Math.PI)
     film.draw(film.spark,x+r*Math.sin(angle)+a*wind.x*.13,y+.14+height*(a*.72+2.3*a*(1-a)),z+r*Math.cos(angle)+a*wind.z*.13,w,w*2.15)
    }
   }
  }
  film.end()
  volume.update(ports,time,wind,low,quiet)
  stats.ports=ports.length
 }
 return {update,stats,audio:()=>play(visible,now,planet),
  dispose(){volume.dispose();film.dispose();grass.clear();cache.clear();scene.remove(...lamps)}}
}

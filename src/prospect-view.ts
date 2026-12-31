import * as T from 'three'
import {items} from './industry'
import {rockTint,weatheredRock} from './rock-mesh'
import {outcropArt} from './outcrop-art.js'
import {lithicForms} from './outcrop-data.js'
import {hash,smooth,planet} from './terrain-data'
import {fallDuration,minerals,sprout,stem,wood,type Patch,type Prospect} from './prospect'
import {rootSink,treeSection} from './tree-section'
import type {Pull} from './harvest'
import type {ForestTree} from './forest'

type Vertex=[number,number,number]
const blend=(a:Vertex,b:Vertex,t:number):Vertex=>[a[0]*(1-t)+b[0]*t,a[1]*(1-t)+b[1]*t,a[2]*(1-t)+b[2]*t]
function facets(){
  const positions:number[]=[],colours:number[]=[]
  const polygon=(v:Vertex[],tone:number)=>{
    for(let n=2;n<v.length;n++)for(const p of [v[0],v[n-1],v[n]]){
      positions.push(...p);colours.push(tone,tone,tone)
    }
  }
  function finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
    g.computeVertexNormals()
    return g
  }
  return {polygon,finish}
}
// Subdivide the actual planes. Ore ribbons and branching faults share every
// vertex with the facet underneath, so a shallow cut cannot shimmer in motion.
export function stoneFaces(form:number,wear:number,far=false){
  const {polygon,finish}=facets()
  for(const [j,{vertices:v,band}] of minerals[form].entries()){
    const shine=(.66+hash(j,form,516)*.55)*(.72+band*.102)
    if(v.length!==4||far){
      polygon(v,shine*(wear?.72:1))
      continue
    }
    const at=(u:number,t:number)=>blend(blend(v[0],v[3],u),blend(v[1],v[2],u),t)
    const line=(u:number)=>{
      const peak=hash(j,form,7)>.6
      const mid=.28+hash(j,form,131)*.36+.13*Math.sin(u*4+j)
      const fault=.07+.84*hash(Math.round(u*6),form,j+371)
      const vein=peak?.055:.022
      const crack=wear*.011
      return [0,.016,mid-vein,mid+vein,.975,1,...(wear?[fault-crack,fault+crack]:[])].sort((a,b)=>a-b)
    }
    const steps=wear?6:2
    for(let m=0;m<steps;m++){
      const u=m/steps,w=(m+1)/steps,a=line(u),b=line(w)
      for(let n=1;n<a.length;n++){
        let tone=n===1||n===a.length-1?1.37:n===3?1.85:shine
        if(wear){
          const fault=.07+.84*hash(Math.round(u*6),form,j+371)
          const edge=Math.abs((a[n-1]+a[n])*.5-fault)
          if(edge<=wear*.013)tone=.036
          else if(edge<.095)tone=1.8
          else tone*=1-wear*.055
        }
        polygon([at(u,a[n-1]),at(u,a[n]),at(w,b[n]),at(w,b[n-1])],tone)
      }
    }
  }
  return finish()
}
function notch(wear:number){
  const {polygon,finish}=facets(),arc=.57+.32*wear
  const at=(j:number,r:number,y:number):Vertex=>{
    const a=(j/14-.5)*arc*2
    return [Math.sin(a)*r,y,Math.cos(a)*r]
  }
  for(let n=0;n<14;n++){
    const top=(j:number)=>.06+wear*.034+.035*hash(j,8,71)
    const cut=(j:number)=>.11+.06*Math.sin(j*3)
    const tones=[.6,1.86,.13,1.37]
    const line=(j:number)=>[
      at(j,.61,-top(j)),at(j,1,-top(j)*.87),at(j,1.035,-cut(j)*.4),
      at(j,1.035,cut(j)*.35),at(j,.88,top(j))
    ]
    const a=line(n),b=line(n+1)
    for(let j=0;j<4;j++)polygon([a[j],b[j],b[j+1],a[j+1]],tones[j])
  }
  return finish()
}

type Batch={mesh:T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>,last:number}
export function prospectView(scene:T.Scene,prospect:Prospect,land?:(x:number,y:number,z:number,drop:number)=>void){
  const rock=new T.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.24})
  const mineral=new T.MeshStandardMaterial({vertexColors:true,roughness:.87})
  mineral.userData.surface=25
  const bark=new T.MeshStandardMaterial({vertexColors:true,roughness:.89,side:T.DoubleSide})
  const batches=new Map<string,Batch>(),matrix=new T.Matrix4(),colour=new T.Color()
  const sections=new Map<string,ReturnType<typeof treeSection>&{last:number}>()
  let pulls:Map<string,Pull>|undefined
  const dummy=new T.Object3D()
  let frame=0,seconds=0,low=false,moving=false,previous=false
  const eye=new T.Vector3()
  function release(b:Batch){
    scene.remove(b.mesh);b.mesh.geometry.dispose();b.mesh.dispose()
  }
  function add(id:string,construct:()=>T.BufferGeometry,mat:T.MeshStandardMaterial,tint:number|T.Color){
    let b=batches.get(id)
    if(!b){
      const mesh=new T.InstancedMesh(construct(),mat,32)
      mesh.count=0
      mesh.name='Prospecting · '+id
      mesh.frustumCulled=mat===mineral;mesh.receiveShadow=true
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      b={mesh,last:frame};batches.set(id,b)
    }
    if(b.mesh.count===b.mesh.instanceMatrix.count){
      const old=b.mesh,next=new T.InstancedMesh(old.geometry,mat,old.count*2)
      next.name=old.name;next.receiveShadow=true;next.frustumCulled=old.frustumCulled
      next.count=old.count
      next.instanceMatrix.setUsage(T.DynamicDrawUsage)
      next.instanceMatrix.array.set(old.instanceMatrix.array)
      next.setColorAt(0,colour)
      next.instanceColor!.array.set(old.instanceColor!.array)
      scene.remove(old);old.dispose();b.mesh=next;scene.add(next)
    }
    b.last=frame
    const mesh=b.mesh,i=mesh.count++
    mesh.setMatrixAt(i,matrix)
    mesh.setColorAt(i,typeof tint==='number'?colour.setHex(tint):tint)
  }
  function shard(p:Patch,tint:number,wear:number,far:boolean){
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    matrix.set(c*p.rx,c*p.shear*p.rx,s*p.rz,p.x, 0,p.ry,0,p.y,
      -s*p.rx,-s*p.shear*p.rx,c*p.rz,p.z, 0,0,0,1)
    const stage=far?0:wear
    add('ore '+p.form+' '+stage+(far?' far':''),()=>stoneFaces(p.form,stage,far),rock,tint)
  }
  // Cache the padded site query separately from distance and wear. An
  // excavation or travel invalidates it even if the camera did not move.
  let sx=NaN,sz=NaN,seed=NaN,epoch=-1,range=0
  let sites:ReturnType<Prospect['formations']>=[]
  const detail=new Map<string,number>()
  function formations(){
    const x=Math.floor(eye.x/32),z=Math.floor(eye.z/32),limit=low?208:338
    if(x!==sx||z!==sz||seed!==prospect.worldSeed||epoch!==prospect.revision||range!==limit){
      if(seed!==prospect.worldSeed)detail.clear()
      sx=x;sz=z;range=limit;seed=prospect.worldSeed;epoch=prospect.revision
      sites=prospect.formations(32*x+16,32*z+16,range+24)
      const active=new Set(sites.map(site=>site.id))
      for(const key of detail.keys())if(!active.has(key))detail.delete(key)
    }
    const [r,g,b]=rockTint[planet(seed)]
    for(const site of sites){
      const {id,x,y,z,form,scale,yaw}=site
      if(site.fallen&&pulls?.has('rock:'+id))continue
      if(site.fallen&&scene.userData.activeSlides?.has(Math.round(10*x)+','+Math.round(10*z))){
        moving=true
        continue
      }
      const d=Math.hypot(eye.x-x,eye.y-y,eye.z-z)
      if(d>=limit)continue
      const previousTier=detail.get(id)??0
      const size=scale*(site.fallen?.45:1)
      const tier=!low&&d<size*(previousTier===2?53:44)?2:
        d<size*(low?63:126)*(previousTier===0?1:1.15)?1:0
      if(tier!==previousTier)moving=true
      detail.set(id,tier)
      const wear=tier?Math.ceil(site.wear*3):0
      const name=lithicForms[form].name
      const shade=(.92+.16*hash(x,z,seed))*(site.fallen?1.16:1)
      colour.setRGB(r*shade,g*shade,b*shade)
      if(site.fallen)colour.lerp(dummyTint.setHex(items[site.item].color),.23)
      const fade=1-smooth(.86*limit,limit,d)
      matrix.makeRotationY(yaw).scale(dummy.scale.setScalar(scale*fade)).setPosition(x,y,z)
      add('rock '+name+' '+tier+' '+wear,()=>weatheredRock(outcropArt[form][tier],wear/3),mineral,colour)
    }
  }
  const dummyTint=new T.Color()
  function begin(camera:T.Vector3,quality:boolean){
    frame++;eye.copy(camera);low=quality;moving=prospect.movingOre
    pulls=scene.userData.harvestPulls
    for(const b of batches.values())b.mesh.count=0
    if(camera.y>1800)return
    formations()
    const limit=low?145:218
    for(const b of prospect.deposits(eye.x,eye.z,limit)){
      for(const [n,p] of b.patches.entries()){
        const distance=Math.hypot(p.x-eye.x,p.y-eye.y,p.z-eye.z)
        if(distance>limit)continue
        const wear=prospect.wear(b,n)
        if(wear>=p.max||pulls?.size&&pulls.has(b.id+'#'+n))continue
        shard(p,items[b.item].color,wear,distance>Math.max(45,p.ry*(low?21:32)))
      }
    }
    // Keep the original, authoritative hit volume until the last strike.
    // The visible facets contract towards the point on the exposed face,
    // never the centre of a half-buried crystal below the ground.
    if(pulls?.size){
      moving=true
      for(const {hit,scale,x,y,z} of pulls.values()){
        if(scale<.005)continue
        const s=hit.shape
        const u=x+(s.x-hit.x)*scale,v=y+(s.y-hit.y)*scale,w=z+(s.z-hit.z)*scale
        const wear=hit.max-hit.health+1
        if(s.type==='shard'){
          shard({...s,x:u,y:v,z:w,rx:s.rx*scale,ry:s.ry*scale,rz:s.rz*scale},items[hit.item].color,wear,false)
        }else if(s.type==='rock'){
          matrix.makeRotationY(s.yaw).scale(dummy.scale.setScalar(s.scale*scale)).setPosition(u,v,w)
          const tier=low?1:2,stage=Math.ceil(3*wear/hit.max)
          colour.fromArray(rockTint[planet(seed)]).multiplyScalar(1.16).lerp(dummyTint.setHex(items[hit.item].color),.23)
          add('rock '+lithicForms[s.form].name+' '+tier+' '+stage,()=>weatheredRock(outcropArt[s.form][tier],stage/3),mineral,colour)
        }
      }
    }
  }
  function draw(t:ForestTree){
    const m=prospect.cut(t)
    if(!m)return
    const age=m.cut===undefined?-1:Math.max(0,seconds-m.cut)
    const delta=seconds-m.when
    const scale=prospect.growth(t,seconds),angle=m.angle
    let tilt=0
    let stump:T.BufferGeometry|undefined,crown:T.BufferGeometry|undefined
    if((t.x-eye.x)**2+(t.z-eye.z)**2<140**2){
      const r=stem(t),tint=items[wood(t)].color
      if(age>=0&&age<sprout&&!m.removed&&!m.crushed){
        let part=sections.get(t.key)
        if(!part){
          part={...treeSection(t,age<fallDuration),last:frame}
          sections.set(t.key,part)
        }
        part.last=frame
        stump=part.stump
        if(age<fallDuration)crown=part.crown
        else part.crown=undefined
        matrix.makeRotationY(t.yaw).scale(dummy.scale.setScalar(t.height)).setPosition(t.x,t.y-rootSink(t.height),t.z)
        const cap=part.cap
        add('end grain '+t.key,()=>cap,bark,tint)
      }
      if(m.wear&&!m.removed){
        matrix.makeRotationY(angle+Math.PI).scale(dummy.scale.set(r*.86,.26,r*.86)).setPosition(t.x,t.y+(age<0?.72:.38),t.z)
        add('kerf '+m.wear,()=>notch(m.wear),bark,0x533120)
      }
      if(delta>=0&&delta<.65){
        moving=true
        for(let j=0;j<9;j++){
          const a=angle+Math.PI+(hash(j,9,t.seed)-.5)*2.7
          const s=r+delta*(.88+hash(j,1,t.seed)*2.2)
          const y=(age>=0&&m.wear?.44:.76)+delta*(.8+hash(j,2,t.seed)*1.52)-4.9*delta**2
          if(y<=0)continue
          dummy.rotation.set(a+delta*8,delta*7,j)
          dummy.position.set(t.x+Math.sin(a)*s,t.y+y,t.z+Math.cos(a)*s)
          dummy.scale.set(.026,.049,.095)
          dummy.updateMatrix();matrix.copy(dummy.matrix)
          add('splinters',()=>stoneFaces(1,0,true),bark,tint)
        }
      }
    }
    if(m.crushed&&age<3){
      // A bumper pushes the whole stem over at the root. Press the crown
      // against the slope and leave it visible as the rear tyres pass.
      moving=true
      const progress=Math.min(1,age/.24)
      tilt=prospect.restingTilt(t,m.crushed,angle)*progress*(2-progress)
      return {scale:m.crushed,tilt,angle,flatten:smooth(.07,.31,age),fade:smooth(1.95,3,age)}
    }
    if(age>=0&&age<fallDuration&&!m.removed){
      moving=true
      const f=age/fallDuration
      tilt=1.51*Math.min(1,(f/.83)**2)-.047*Math.sin((f-.83)*18)*Number(f>.83)
      return {scale:1,tilt,angle,stump,crown,fade:smooth(.72,1,f)}
    }
    return {scale,tilt,angle,stump}
  }
  let lastRevision=-1
  function end(){
    // Geometry belongs to the corresponding render batch. Release our
    // lookup once the section has left the active grid.
    for(const [id,s] of sections)if(frame-s.last>180)sections.delete(id)
    for(const [id,b] of batches){
      if(frame-b.last>300){release(b);batches.delete(id);continue}
      const mesh=b.mesh
      mesh.visible=mesh.count>0
      if(!mesh.visible)continue
      mesh.castShadow=!low
      if(!low||mesh.frustumCulled)mesh.computeBoundingSphere()
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true
    }
    const changed=previous||moving||lastRevision!==prospect.revision
    previous=moving;lastRevision=prospect.revision
    return changed
  }
  return {begin,draw,end,growth:(t:ForestTree)=>prospect.growth(t,seconds),
    time:(t:number)=>{if(Number.isFinite(t)){seconds=t;prospect.gravity(t,land)}},
    dispose(){for(const b of batches.values())release(b);batches.clear();sections.clear();detail.clear();rock.dispose();mineral.dispose();bark.dispose()}}
}

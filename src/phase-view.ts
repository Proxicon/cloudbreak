import * as T from 'three'
import type {PlanetFluids} from './planet-fluids.js'
import {sampleThermalColor} from '../vendor/fireyjs/thermal.js'

// Keep the authoritative deposits separate from the existing distant sea
// and lava fields. One reusable buffer per material, independent of tile count.
export function phaseView(scene:T.Scene,ground?:(x:number,z:number,y:number)=>number){
 function layer<M extends T.Material>(name:string,material:M){
  const mesh=new T.Mesh(new T.BufferGeometry(),material)
  mesh.name=name;mesh.visible=false;mesh.frustumCulled=false;mesh.receiveShadow=true
  scene.add(mesh)
  let count=0
  function point(x:number,y:number,z:number,r:number,g:number,b:number){
   const attr=mesh.geometry.attributes
   attr.position.setXYZ(count,x,y,z)
   attr.color.setXYZ(count,r,g,b)
   attr.uv.setXY(count,(x+y*.33)/23,(z+y*.78)/23)
   count++
  }
  function start(size:number){
   count=0
   if(!size)return
   if((mesh.geometry.attributes.position?.count??0)>=size)return
   mesh.geometry.dispose();mesh.geometry=new T.BufferGeometry()
   const capacity=Math.max(256,Math.ceil(size*1.3))
   for(const attr of ['position','color','normal','uv']){
    const n=attr==='uv'?2:3
    mesh.geometry.setAttribute(attr,new T.BufferAttribute(new Float32Array(capacity*n),n))
   }
  }
  function face(x:number,z:number,y:number,bottom:number,r:number,g:number,b:number,corner?:(x:number,z:number)=>number,drop?:(u:number,v:number)=>number){
   for(const [u,v] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const a=x+2*(u+v),c=z+2*(v-u),d=x+2*(u-v),e=z+2*(v+u)
    const h=corner?.(a,c)??y,k=corner?.(d,e)??y
    point(x,y,z,r,g,b);point(d,k,e,r*.9,g*.9,b*.9);point(a,h,c,r*.9,g*.9,b*.9)
    const foot=drop?drop(u,v):bottom
    if(foot>=Math.min(h,k))continue
    const red=drop?r*.65:.036,green=drop?g*.65:.029,blue=drop?b*.65:.028
    point(a,h,c,r,g,b);point(d,k,e,r,g,b);point(a,foot,c,red,green,blue)
    point(d,k,e,r,g,b);point(d,foot,e,red,green,blue);point(a,foot,c,red,green,blue)
   }
  }
  function finish(){
   mesh.visible=count>0
   if(!count)return
   mesh.geometry.userData.liveVertices=count
   mesh.geometry.setDrawRange(0,count)
   if(!(material instanceof T.MeshBasicMaterial))mesh.geometry.computeVertexNormals()
   for(const v of Object.values(mesh.geometry.attributes))v.needsUpdate=true
  }
  return {mesh,face,start,finish,get count(){return count},dispose(){scene.remove(mesh);mesh.geometry.dispose();material.dispose()}}
 }
 const stone=layer('Cooled basalt',new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide}))
 stone.mesh.castShadow=true
 stone.mesh.material.userData.surface=20
 const liquid=layer('Molten channels',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
 liquid.mesh.material.userData.surface=28
 const pools=layer('Runoff and trapped pools',new T.MeshStandardMaterial({vertexColors:true,roughness:.17,side:T.DoubleSide}))
 let prior:PlanetFluids|undefined,version=-1,cx=0,cz=0
 const ink=[0,0,0]
 type Channel=PlanetFluids['rock']['layers'][number]
 const phases=new WeakMap<Channel,{u:number,v:number}>()
 const streams:{cell:Channel,start:number,end:number}[]=[]
 let elapsed=0,stoneVersion=-1,texture:T.Texture|null=null
 // Integrate the last accepted flow between packets. The texture moves
 // downstream because the sample coordinates move against the velocity.
 function animate(dt:number){
  elapsed+=dt
  if(!streams.length)return
  const {position,uv}=liquid.mesh.geometry.attributes
  for(const {cell:s,start,end} of streams){
   let phase=phases.get(s)
   if(!phase){phase={u:0,v:0};phases.set(s,phase)}
   const speed=Math.hypot(s.u,s.v)
   const k=Math.min(1,3/Math.max(.01,speed))*dt/23
   phase.u=(phase.u-s.u*k)%1;phase.v=(phase.v-s.v*k)%1
   const eddy=.024*Math.max(0,1-speed/.25)
   const u=phase.u+eddy*Math.sin(elapsed*.84+s.z*.03),v=phase.v+eddy*Math.cos(elapsed*.74+s.x*.03)
   for(let i=start;i<end;i++){
    const y=position.getY(i)
    uv.setXY(i,(position.getX(i)+y*.33)/23+u,(position.getZ(i)+y*.78)/23+v)
   }
  }
  uv.needsUpdate=true
 }
 function update(state:PlanetFluids,x:number,z:number,crust:T.Texture|null,dt=0){
  if(crust&&texture!==crust){
   texture=crust
   liquid.mesh.material.map?.dispose()
   const map=crust.clone()
   map.offset.set(0,0);map.needsUpdate=true
   liquid.mesh.material.map=map;liquid.mesh.material.needsUpdate=true
  }
  const revision=state.revision+state.rock.revision
  const moved=state!==prior||Math.abs(cx-x)>=48||Math.abs(cz-z)>=48
  if(!moved&&revision===version){animate(dt);return}
  const rebuild=moved||stoneVersion!==state.rock.stoneRevision
  prior=state;version=revision
  if(moved){cx=x;cz=z}
  const rock=state.rock.layers.filter(s=>Math.abs(cx-s.x)<360&&Math.abs(cz-s.z)<360&&!s.source)
  if(rebuild){stone.start(rock.length*36);stoneVersion=state.rock.stoneRevision}
  streams.length=0;liquid.start(rock.length*36)
  for(const s of rock){
   const y=s.low+s.rock
   // Preserve the centre and the collision lip. The edge contracts
   // slightly as it cools. Keep the crust below any remaining melt.
   // Sample just inside this cell. A shallow front on a ramp can be
   // thinner than the rise from the centre to the upstream corner.
   function bed(a:number,b:number){
    if(!ground)return y
    const h=ground(a+(s.x-a)*.001,b+(s.z-b)*.001,s.low)
    return Math.abs(h-s.low)<=2?h+s.rock:y
   }
   const edge=(a:number,b:number)=>bed(a,b)-Math.min(s.rock*.25,.075)*(1+.55*Math.sin(a*2.13+b*3.47))
   if(rebuild&&s.rock>0)stone.face(s.x,s.z,y,s.low,.058,.041,.054,edge)
   if(s.depth>(s.rock?.003:.0001)){
    sampleThermalColor('basalt',s.heat,0,ink)
    const top=Math.min(s.high-.012,y+s.depth)
    // A film over cooling basalt reveals the dark crust underneath.
    const glow=s.rock?.05+.95*T.MathUtils.smoothstep(s.depth,.004,.11):1
    const start=liquid.count
    liquid.face(s.x,s.z,top,top,glow*ink[0],glow*ink[1]*.22,glow*ink[2]*.064,(a,b)=>{
     let sum=top,n=1,diagonal:Channel|undefined
     for(const other of s.links){
      if(Math.abs(other.x-a)>2||Math.abs(other.z-b)>2||!other.source&&!other.depth)continue
      sum+=other.source?16:other.low+other.rock+other.depth;n++
      if(!diagonal)diagonal=other.links.find((d:Channel)=>d.x===2*a-s.x&&d.z===2*b-s.z&&
       (d.source||d.depth>0)&&d.low<s.high&&d.high>s.low)
     }
     if(diagonal){sum+=diagonal.source?16:diagonal.low+diagonal.rock+diagonal.depth;n++}
     const lip=s.depth<.4?bed(a,b):y
     return Math.min(s.high-.01,Math.max(lip+.002,T.MathUtils.clamp(sum/n,top-.18,top+.18)))
    },(u,v)=>{
     const n=s.links.find((q:Channel)=>q.x===s.x+4*u&&q.z===s.z+4*v&&(q.depth>.0001||q.source))
     if(!n)return Infinity
     const downstream=Math.min(n.high-.012,n.source?16:n.low+n.rock+n.depth)
     if(top-downstream<.34)return Infinity
     return Math.max(n.low+n.rock,downstream-.18)
    })
    streams.push({cell:s,start,end:liquid.count})
   }
  }
  if(rebuild)stone.finish()
  liquid.finish();animate(dt)
  const wet=Array.from(state.water.values()).filter(c=>c.h>.0001&&Math.abs(x-c.x)<256&&Math.abs(z-c.z)<256)
  pools.start(wet.length*12)
  // Pin the centre to the physical depth but meet at a shared corner.
  // Ignore dry neighbours to avoid pulling a puddle up a retaining wall.
  function corner(x:number,z:number){
   let sum=0,count=0
   for(const i of [-2,2])for(const j of [-2,2]){
    const c=state.lookup(x+i,z+j)
    if(c&&c.h>.0001){sum+=c.bed+c.h;count++}
   }
   return sum/Math.max(count,1)+.003
  }
  for(const c of wet){
   const y=c.bed+c.h+.003,f=Math.min(.6,c.foam)
   pools.face(c.x,c.z,y,y,.036+f,.26+f,.36+f,corner)
  }
  pools.finish()
 }
 return {update,dispose(){stone.dispose();liquid.mesh.material.map?.dispose();liquid.dispose();pools.dispose()}}
}

// Preserve the unmodified slope tint. A frozen sky must not accumulate a
// second coat every render. Gelatin consumes the same per-vertex fraction.
export function snowTint(g:T.BufferGeometry,state:PlanetFluids,time:number){
 const {position:p,color,normal}=g.attributes
 if(!g.attributes.uv)g.setAttribute('uv',new T.BufferAttribute(new Float32Array(p.count*2),2))
 const base=g.userData.substrate??=color.array.slice()
 if(!g.attributes.snowDepth)g.setAttribute('snowDepth',new T.BufferAttribute(new Float32Array(p.count),1))
 const layer=g.attributes.snowDepth
 let changed=false
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i)
  const cover=(state.cover(x-1,z-1,time)+state.cover(x+1,z-1,time)+state.cover(x-1,z+1,time)+state.cover(x+1,z+1,time))*.25
  const w=Math.fround(cover*T.MathUtils.smoothstep(normal.getY(i),.4,.95)*.86)
  if(w===layer.getX(i))continue
  changed=true;layer.setX(i,w)
  color.setXYZ(i,base[3*i]*(1-w)+w*.91,base[3*i+1]*(1-w)+w,base[3*i+2]*(1-w)+w*1.09)
 }
 if(changed)layer.needsUpdate=color.needsUpdate=true
}

export function coastTint(g:T.BufferGeometry,state:PlanetFluids){
 const {position:p,color}=g.attributes
 const base=g.userData.substrate??=color.array.slice()
 if(!g.attributes.coast)g.setAttribute('coast',new T.BufferAttribute(new Float32Array(p.count).fill(1),1))
 const layer=g.attributes.coast
 let changed=false
 for(let i=0;i<p.count;i++){
  const c=state.lookup(p.getX(i),p.getZ(i))
  const wet=c?Math.fround(-1-c.wet):1
  if(layer.getX(i)===wet)continue
  changed=true;layer.setX(i,wet)
  const f=c?1-.35*c.wet:1
  color.setXYZ(i,f*base[3*i],f*base[3*i+1],f*base[3*i+2])
 }
 if(changed)layer.needsUpdate=color.needsUpdate=true
}

import * as T from 'three'
import type {PlanetFluids} from './planet-fluids.js'
import {sampleThermalColor} from '../vendor/fireyjs/thermal.js'

// Keep the authoritative deposits separate from the existing distant sea
// and lava fields. One reusable buffer per material, independent of tile count.
export function phaseView(scene:T.Scene){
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
  function face(x:number,z:number,y:number,bottom:number,r:number,g:number,b:number,corner?:(x:number,z:number)=>number){
   for(const [u,v] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const a=x+2*(u+v),c=z+2*(v-u),d=x+2*(u-v),e=z+2*(v+u)
    const h=corner?.(a,c)??y,k=corner?.(d,e)??y
    point(x,y,z,r,g,b);point(d,k,e,r*.9,g*.9,b*.9);point(a,h,c,r*.9,g*.9,b*.9)
    if(bottom>=y)continue
    point(a,h,c,r,g,b);point(d,k,e,r,g,b);point(a,bottom,c,.036,.029,.028)
    point(d,k,e,r,g,b);point(d,bottom,e,.036,.029,.028);point(a,bottom,c,.036,.029,.028)
   }
  }
  function finish(){
   mesh.visible=count>0
   if(!count)return
   mesh.geometry.setDrawRange(0,count)
   mesh.geometry.computeVertexNormals()
   for(const v of Object.values(mesh.geometry.attributes))v.needsUpdate=true
  }
  return {mesh,face,start,finish,dispose(){scene.remove(mesh);mesh.geometry.dispose();material.dispose()}}
 }
 const stone=layer('Cooled basalt',new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide}))
 stone.mesh.castShadow=true
 stone.mesh.material.userData.surface=20
 const liquid=layer('Molten channels',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
 liquid.mesh.material.userData.surface=23
 const pools=layer('Runoff and trapped pools',new T.MeshStandardMaterial({vertexColors:true,roughness:.17,side:T.DoubleSide}))
 let prior:PlanetFluids|undefined,version=-1,cx=0,cz=0
 const ink=[0,0,0]
 function update(state:PlanetFluids,x:number,z:number,crust:T.Texture|null){
  if(crust&&liquid.mesh.material.map!==crust){
   liquid.mesh.material.map=crust;liquid.mesh.material.needsUpdate=true
  }
  const revision=state.revision+state.rock.revision
  if(state===prior&&revision===version&&Math.abs(cx-x)<48&&Math.abs(cz-z)<48)return
  prior=state;version=revision;cx=x;cz=z
  const rock=state.rock.layers.filter(s=>Math.abs(x-s.x)<360&&Math.abs(z-s.z)<360&&!s.source)
  stone.start(rock.length*36);liquid.start(rock.length*12)
  for(const s of rock){
   const y=s.low+s.rock
   // Preserve the centre and the collision lip. The edge contracts
   // slightly as it cools. Keep the crust below any remaining melt.
   const edge=(a:number,b:number)=>y-Math.min(s.rock*.25,.075)*(1+.55*Math.sin(a*2.13+b*3.47))
   if(s.rock>0)stone.face(s.x,s.z,y,s.low,.058,.041,.054,edge)
   if(s.depth>(s.rock?.003:.0001)){
    sampleThermalColor('basalt',s.heat,0,ink)
    const top=Math.min(s.high-.012,y+s.depth)
    // A film over cooling basalt reveals the dark crust underneath.
    const glow=s.rock?.05+.95*T.MathUtils.smoothstep(s.depth,.004,.11):1
    liquid.face(s.x,s.z,top,top,glow*ink[0],glow*ink[1]*.22,glow*ink[2]*.064,(a,b)=>{
     let sum=top,n=1
     for(const other of s.links){
      if(Math.abs(other.x-a)>2||Math.abs(other.z-b)>2||!other.source&&!other.depth)continue
      sum+=other.source?16:other.low+other.rock+other.depth;n++
     }
     return T.MathUtils.clamp(sum/n,Math.max(y,top-.18),Math.min(top+.18,s.high-.01))
    })
   }
  }
  stone.finish();liquid.finish()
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
 return {update,dispose(){stone.dispose();liquid.dispose();pools.dispose()}}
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

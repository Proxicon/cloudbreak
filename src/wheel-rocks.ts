import * as T from 'three'
import {fieldRockY,fieldTiles,specimen,stone,type Exterior,type lunarCover} from './field-tile'
import {planet,type TerrainData} from './terrain-data'
import {basaltMesh,groveStones} from './coast'
import {frontierSites,ridgeShapes} from './frontier'
import {frontierChunk,homeStones} from './stone-sites'
import {boulder,stoneBlocks,stoneSupport,type TyreStone} from './stone-contact'
import type {Drive,RoadProfile} from './driving'
import type {Prospect,RoadStump} from './prospect'

type Model=Parameters<typeof specimen>[0]|'coast'|{feature:boolean,id:number,roll:number}
type Stone=TyreStone & {id:string,model:Model}
export type StoneShape={type:'stone',model:Model,matrix:number[],x:number,y:number,z:number,extent:number}
const shapes=new Map<string,ReturnType<typeof specimen>>()
let basalt:ReturnType<typeof basaltMesh>|undefined,ridges:ReturnType<typeof ridgeShapes>|undefined
export function stoneGeometry(kind:Model){
  if(typeof kind==='object')return (ridges??=ridgeShapes()).shape(true,kind.feature,kind.id,kind.roll)
  if(kind==='coast')return basalt??=basaltMesh()
  let mesh=shapes.get(kind)
  if(!mesh){
    mesh=specimen(kind)
    mesh.computeBoundingBox()
    shapes.set(kind,mesh)
  }
  return mesh
}
function site(id:string,model:Model,m:T.Matrix4,base:number):Stone{
  return {...boulder(stoneGeometry(model),m,base),id,model}
}

// Use the actual triangles, including the gaps between spires. Work in
// prototype space so aiming never changes the tyre contact cache.
const local=new T.Ray(),inverse=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),face=new T.Vector3()
function contact(ray:T.Ray,q:Stone,reach:number){
  if(!ray.intersectsBox(q.box))return reach
  const {geometry,matrix}=q.shape,points=geometry.attributes.position,index=geometry.index!.array
  local.copy(ray).applyMatrix4(inverse.copy(matrix).invert())
  for(let i=0;i<index.length;i+=3){
    a.fromBufferAttribute(points,index[i]);b.fromBufferAttribute(points,index[i+1]);c.fromBufferAttribute(points,index[i+2])
    if(local.intersectTriangle(a,b,c,true,face))reach=Math.min(reach,face.applyMatrix4(matrix).distanceTo(ray.origin))
  }
  return reach
}

// Use the full-size mesh aligned to the visible terrain. Distance fade, quality,
// camera culling and GPU instance capacity must never change the wheel path.
export function wheelRocks(get:()=>TerrainData,clearings:()=>Set<string>,
  water:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean,exterior:Exterior,
  seconds:()=>number,spent:(id:string)=>boolean=()=>false,forest?:Pick<Prospect,'roadStumps'|'revision'>,
  coverAt?:ReturnType<typeof lunarCover>){
  const seed=fieldTiles(water,opened,true)
  const tiles=new Map<number,{rocks:Stone[],period:number}>()
  const chunks=new Map<number,Stone[]>()
  let data:TerrainData,cleared:Set<string>,removed=0
  function tile(a:number,b:number){
    const id=a*200001+b
    // A bank can flood or drain without an edit. Like the visible field,
    // revisit resident tiles in turn, including previously empty tiles.
    const period=Math.floor((seconds()+(id%37)*.05)/2)
    const cached=tiles.get(id)
    if(cached?.period===period)return cached.rocks
    const rocks:Stone[]=[]
    for(const p of seed(a,b,data,cleared).stems){
      if(!stone(p.kind))continue
      const mesh=stoneGeometry(p.kind),{min,max}=mesh.boundingBox!,k=p.size
      const y=fieldRockY(p,mesh,k,data,exterior)
      if(!Number.isFinite(y))continue
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      const matrix=new T.Matrix4().set(c*k,0,s*k,p.x, 0,k,0,y, -s*k,0,c*k,p.z, 0,0,0,1)
      const q=site(p.stoneId!,p.kind,matrix,p.y)
      const dx=(max.x+min.x)*k*.5,dz=(max.z+min.z)*k*.5
      q.shoulder={x:p.x+dx*c+dz*s,z:p.z-dx*s+dz*c,c,s,
        u:(max.x-min.x)*k*.5,v:(max.z-min.z)*k*.5}
      rocks.push(q)
    }
    // Bound memory while allowing a full garage on each of sixteen pilots.
    if(!cached&&tiles.size>=1024)tiles.delete(tiles.keys().next().value!)
    tiles.set(id,{rocks,period})
    return rocks
  }
  // The 128 m near stream owns the bigger tipped stones, coastal basalt
  // and frontier ridges. Their placement changes only with edits.
  function chunk(cx:number,cz:number){
    const id=cx*200001+cz,cached=chunks.get(id)
    if(cached)return cached
    const rocks:Stone[]=[]
    const bed=(x:number,z:number)=>data.height(x,z)
    if(frontierChunk(cx,cz,data.seed)){
      const {id,feature,roll,instances}=frontierSites(cx,cz,data,cleared,opened)
      const model={feature,id,roll}
      instances(0,(m,i,_r,_h,base)=>rocks.push(site('r:'+cx+','+cz+':'+i,model,m,base)))
    }else if(!planet(data.seed)){
      const grove=groveStones(cx,cz,bed,cleared,(m,_i,base,id)=>
        rocks.push(site(id,'coast',m,base)),opened)
      if(!grove)homeStones(cx,cz,data,cleared,opened,(m,visible,_i,id)=>{
        if(visible)rocks.push(site(id,'stone',m,m.elements[13]-.45))
      })
    }
    if(chunks.size>=128)chunks.delete(chunks.keys().next().value!)
    chunks.set(id,rocks)
    return rocks
  }
  type Cell={tick:number,rocks:Stone[],stumps?:RoadStump[],revision?:number}
  const cells=new Map<number,Cell>()
  function invalidate(){tiles.clear();chunks.clear();cells.clear()}
  function nearby(x:number,z:number):Cell{
    const current=get(),cuts=clearings()
    if(current!==data||cleared!==cuts||removed!==cuts.size){
      invalidate()
      data=current;cleared=cuts;removed=cuts.size
    }
    // Share a short candidate list across all wheel, belly and hull probes
    // within one 8 m cell. Four metres covers the largest half-diagonal.
    const i=Math.floor(x/8),j=Math.floor(z/8),id=i*200001+j
    const tick=Math.floor(seconds()*20),cached=cells.get(id)
    if(cached?.tick===tick)return cached
    const rocks:Stone[]=[]
    const cx=i*8+4,cz=j*8+4
    function keep(list:Stone[]){
      for(const q of list){
        const {min,max}=q.box
        if(min.x<=cx+8&&max.x>=cx-8&&min.z<=cz+8&&max.z>=cz-8)rocks.push(q)
      }
    }
    // A field root extends <2.5 m. Large coast rocks can span nearly 30 m.
    for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++)keep(tile(a,b))
    for(let a=Math.floor((cx-38)/128);a<=Math.floor((cx+38)/128);a++)
      for(let b=Math.floor((cz-38)/128);b<=Math.floor((cz+38)/128);b++)keep(chunk(a,b))
    if(!cached&&cells.size>=128)cells.delete(cells.keys().next().value!)
    const entry={tick,rocks}
    cells.set(id,entry)
    return entry
  }
  // One live query per occupied cell, shared by all axles and the skid
  // plate. A cut or uproot can invalidate contacts inside the same tick.
  // Keep timber out of the stone targeting and inventory paths.
  function stumpTop(cell:Cell,x:number,z:number,radius:number){
    if(!forest)return -Infinity
    if(!cell.stumps||cell.revision!==forest.revision){
      cell.stumps=forest.roadStumps(Math.floor(x/8)*8+4,Math.floor(z/8)*8+4,8)
      cell.revision=forest.revision
    }
    let top=-Infinity
    for(const q of cell.stumps){
      const d=Math.hypot(x-q.x,z-q.z)-q.r
      // Same rounded tread as a stone edge, zero radius under the belly.
      if(d>radius*1.5)continue
      const shoulder=d>0?d*d/(1.5*radius):0
      top=Math.max(top,q.y+q.height-shoulder)
    }
    return top
  }
  const removedStone=(q:Stone)=>spent(q.id)||!!q.shoulder&&q.top<q.base+.04
  function rise(x:number,z:number,floor:number,radius:number,contact?:{large:boolean,wood?:boolean},previousHubBottomY?:number){
    const cell=nearby(x,z)
    let lift=0,large=false
    for(const q of cell.rocks){
      if(removedStone(q))continue
      const h=stoneSupport(q,x,z,floor,radius,false,previousHubBottomY)
      if(h>lift){lift=h;large=q.top-q.base>radius}
    }
    const stump=stumpTop(cell,x,z,radius)-floor,wood=stump>lift
    if(wood){lift=stump;large=true}
    // Never support a wheel on an object overhead in a shaft or on a deck.
    if(lift&&(Math.abs(data.height(x,z)-floor)>=.03||opened(x,z)))lift=0
    if(contact){contact.large=large&&lift>0;contact.wood=wood&&lift>0}
    return lift
  }
  rise.plate=(x:number,z:number,radius:number,rolling=false,undersideY?:number)=>{
    const pad=rolling?2*radius:0
    const cell=nearby(x,z)
    let top=stumpTop(cell,x,z,rolling?radius:0),bed:number|undefined
    if(top>-Infinity){
      bed=data.height(x,z)
      if(top<=bed)top=-Infinity
    }
    for(const q of cell.rocks){
      if(removedStone(q))continue
      const {min,max}=q.box
      if(q.top-q.base<=radius||x+pad<min.x||x-pad>max.x||z+pad<min.z||z-pad>max.z)continue
      const floor=bed??=data.height(x,z),lift=stoneSupport(q,x,z,floor,radius,!rolling,undersideY)
      if(lift&&q.top-q.base>radius)top=Math.max(top,floor+lift)
    }
    return top>-Infinity&&!opened(x,z)?top:-Infinity
  }
  rise.blocked=(x:number,y:number,z:number,yaw:number,p:RoadProfile,previous?:Drive)=>{
    for(const q of nearby(x,z).rocks)if(!removedStone(q)&&stoneBlocks(q,x,y,z,yaw,p,previous))return true
    return false
  }
  const ray=new T.Ray(),seen=new Set<Stone>()
  rise.target=(x:number,y:number,z:number,dx:number,dy:number,dz:number,reach:number)=>{
    if(y>1800+reach)return
    const covered=planet(get().seed)===7?coverAt?.():undefined
    ray.origin.set(x,y,z);ray.direction.set(dx,dy,dz)
    seen.clear()
    // Each cell has a 4 m margin. Include the end of a short or vertical ray.
    let picked:Stone|undefined
    for(let t=0;;t=Math.min(t+8,reach)){
      for(const q of nearby(x+t*dx,z+t*dz).rocks){
        if(seen.has(q)||spent(q.id))continue
        seen.add(q)
        if(covered&&q.shoulder){
          const e=q.shape.matrix.elements
          if(covered(e[12],q.base,e[14],e[5]))continue
        }
        const d=contact(ray,q,reach)
        if(d<reach){reach=d;picked=q}
      }
      if(t>=reach)break
    }
    if(!picked)return
    const {id,model,shape:{matrix,geometry}}=picked,e=matrix.elements
    // Price the unrotated model, independent of heading, LOD and wheel use.
    const size=geometry.boundingBox!.getSize(a).multiply(b.setFromMatrixScale(matrix))
    const extent=.5*Math.max(size.x,size.y,size.z)
    const stage=extent<.35?0:extent<.9?1:extent<2?2:extent<4?3:4
    const shape:StoneShape={type:'stone',model,matrix:matrix.toArray(),x:e[12],y:e[13],z:e[14],extent}
    const item=model==='basalt'||model==='coast'||model==='lavaChip'?'basalt':'stone'
    return {id,d:reach,shape,item,rock:stage?'boulder' as const:'pebble' as const,
      max:[2,3,4,6,8][stage],amount:[1,2,4,8,12][stage]}
  }
  rise.invalidate=invalidate
  return rise
}

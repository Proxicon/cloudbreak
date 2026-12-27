import * as T from 'three'
import {fieldRockY,fieldTiles,specimen,stone,type Exterior} from './field-tile'
import {planet,type TerrainData} from './terrain-data'
import {basaltMesh,groveStones} from './coast'
import {frontierSites,ridgeShapes} from './frontier'
import {frontierChunk,homeStones} from './stone-sites'
import {boulder,stoneBlocks,stoneSupport,type TyreStone} from './stone-contact'
import type {Drive,RoadProfile} from './driving'

const shapes=new Map<string,ReturnType<typeof specimen>>()
let basalt:ReturnType<typeof basaltMesh>|undefined,ridges:ReturnType<typeof ridgeShapes>|undefined
function shape(kind:Parameters<typeof specimen>[0]){
  let mesh=shapes.get(kind)
  if(!mesh){
    mesh=specimen(kind)
    mesh.computeBoundingBox()
    shapes.set(kind,mesh)
  }
  return mesh
}

// Use the full-size mesh aligned to the visible terrain. Distance fade, quality,
// camera culling and GPU instance capacity must never change the wheel path.
export function wheelRocks(get:()=>TerrainData,clearings:()=>Set<string>,
  water:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean,exterior:Exterior,
  seconds:()=>number){
  const seed=fieldTiles(water,opened,true)
  const tiles=new Map<number,{rocks:TyreStone[],period:number}>()
  const chunks=new Map<number,TyreStone[]>()
  let data:TerrainData,cleared:Set<string>,removed=0
  function tile(a:number,b:number){
    const id=a*200001+b
    // A bank can flood or drain without an edit. Like the visible field,
    // revisit resident tiles in turn, including previously empty tiles.
    const period=Math.floor((seconds()+(id%37)*.05)/2)
    const cached=tiles.get(id)
    if(cached?.period===period)return cached.rocks
    const rocks:TyreStone[]=[]
    for(const p of seed(a,b,data,cleared).stems){
      if(!stone(p.kind))continue
      const mesh=shape(p.kind),{min,max}=mesh.boundingBox!,k=p.size
      const y=fieldRockY(p,mesh,k,data,exterior),top=y+k*max.y
      if(!Number.isFinite(top)||top<p.y+.04)continue
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      const matrix=new T.Matrix4().set(c*k,0,s*k,p.x, 0,k,0,y, -s*k,0,c*k,p.z, 0,0,0,1)
      const q=boulder(mesh,matrix,p.y)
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
    const rocks:TyreStone[]=[]
    const bed=(x:number,z:number)=>data.height(x,z)
    if(frontierChunk(cx,cz,data.seed)){
      const {id,feature,roll,instances}=frontierSites(cx,cz,data,cleared,opened)
      const mesh=(ridges??=ridgeShapes()).shape(true,feature,id,roll)
      instances(0,(m,_i,_r,_h,base)=>rocks.push(boulder(mesh,m,base)))
    }else if(!planet(data.seed)){
      const grove=groveStones(cx,cz,bed,cleared,(m,_i,base)=>
        rocks.push(boulder(basalt??=basaltMesh(),m,base)),opened)
      if(!grove)homeStones(cx,cz,data,cleared,opened,(m,visible)=>{
        if(visible)rocks.push(boulder(shape('stone'),m,m.elements[13]-.45))
      })
    }
    if(chunks.size>=128)chunks.delete(chunks.keys().next().value!)
    chunks.set(id,rocks)
    return rocks
  }
  const cells=new Map<number,{tick:number,rocks:TyreStone[]}>()
  function invalidate(){tiles.clear();chunks.clear();cells.clear()}
  function nearby(x:number,z:number){
    const current=get(),cuts=clearings()
    if(current!==data||cleared!==cuts||removed!==cuts.size){
      invalidate()
      data=current;cleared=cuts;removed=cuts.size
    }
    // Share a short candidate list across all wheel, belly and hull probes
    // within one 8 m cell. Four metres covers the largest half-diagonal.
    const i=Math.floor(x/8),j=Math.floor(z/8),id=i*200001+j
    const tick=Math.floor(seconds()*20),cached=cells.get(id)
    if(cached?.tick===tick)return cached.rocks
    const rocks:TyreStone[]=[]
    const cx=i*8+4,cz=j*8+4
    function keep(list:TyreStone[]){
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
    cells.set(id,{tick,rocks})
    return rocks
  }
  function rise(x:number,z:number,floor:number,radius:number,contact?:{large:boolean},previousHubBottomY?:number){
    let lift=0,large=false
    for(const q of nearby(x,z)){
      const h=stoneSupport(q,x,z,floor,radius,false,previousHubBottomY)
      if(h>lift){lift=h;large=q.top-q.base>radius}
    }
    // Never support a wheel on a rock overhead in a shaft or on a deck.
    if(lift&&(Math.abs(data.height(x,z)-floor)>=.03||opened(x,z)))lift=0
    if(contact)contact.large=large&&lift>0
    return lift
  }
  rise.plate=(x:number,z:number,radius:number,rolling=false,undersideY?:number)=>{
    const pad=rolling?2*radius:0
    let top=-Infinity,bed:number|undefined
    for(const q of nearby(x,z)){
      const {min,max}=q.box
      if(q.top-q.base<=radius||x+pad<min.x||x-pad>max.x||z+pad<min.z||z-pad>max.z)continue
      const floor=bed??=data.height(x,z),lift=stoneSupport(q,x,z,floor,radius,!rolling,undersideY)
      if(lift&&q.top-q.base>radius)top=Math.max(top,floor+lift)
    }
    return top>-Infinity&&!opened(x,z)?top:-Infinity
  }
  rise.blocked=(x:number,y:number,z:number,yaw:number,p:RoadProfile,previous?:Drive)=>{
    for(const q of nearby(x,z))if(stoneBlocks(q,x,y,z,yaw,p,previous))return true
    return false
  }
  rise.invalidate=invalidate
  return rise
}

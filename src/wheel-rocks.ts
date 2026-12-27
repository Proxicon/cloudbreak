import {fieldRockY,fieldTiles,specimen,stone,type Exterior} from './field-tile'
import type {TerrainData} from './terrain-data'

type Shoulder={x:number,z:number,c:number,s:number,u:number,v:number,top:number}
const shapes=new Map<string,ReturnType<typeof specimen>>()

// Use the full-size mesh aligned to the visible terrain. Distance fade, quality,
// camera culling and GPU instance capacity must never change the wheel path.
export function wheelRocks(get:()=>TerrainData,clearings:()=>Set<string>,
  water:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean,exterior:Exterior,
  seconds:()=>number){
  const seed=fieldTiles(water,opened,true)
  const tiles=new Map<number,{rocks:Shoulder[],period:number}>()
  let data:TerrainData,cleared:Set<string>,removed=0
  function tile(a:number,b:number){
    const id=a*200001+b
    // A bank can flood or drain without an edit. Like the visible field,
    // revisit resident tiles in turn, including previously empty tiles.
    const period=Math.floor((seconds()+(id%37)*.05)/2)
    const cached=tiles.get(id)
    if(cached?.period===period)return cached.rocks
    const rocks:Shoulder[]=[]
    for(const p of seed(a,b,data,cleared).stems){
      if(!stone(p.kind))continue
      let mesh=shapes.get(p.kind)
      if(!mesh){
        mesh=specimen(p.kind)
        mesh.computeBoundingBox()
        shapes.set(p.kind,mesh)
      }
      const {min,max}=mesh.boundingBox!,k=p.size
      const top=fieldRockY(p,mesh,k,data,exterior)+k*max.y
      if(!Number.isFinite(top)||top<p.y+.04)continue
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      const dx=(max.x+min.x)*k*.5,dz=(max.z+min.z)*k*.5
      rocks.push({x:p.x+dx*c+dz*s,z:p.z-dx*s+dz*c,c,s,
        u:(max.x-min.x)*k*.5,v:(max.z-min.z)*k*.5,top})
    }
    // Bound memory while allowing a full garage on each of sixteen pilots.
    if(!cached&&tiles.size>=1024)tiles.delete(tiles.keys().next().value!)
    tiles.set(id,{rocks,period})
    return rocks
  }
  function rise(x:number,z:number,floor:number,radius:number){
    const current=get(),cells=clearings()
    if(current!==data||cleared!==cells||removed!==cells.size){
      tiles.clear()
      data=current;cleared=cells;removed=cells.size
    }
    // The largest root extends <2.5 m. Round the shoulder over the rolling
    // radius so that even a single-wheel approach starts before the centre.
    const pad=.75*radius,span=2.5+pad
    let lift=0
    for(let a=Math.floor((x-span)/8);a<=Math.floor((x+span)/8);a++){
      for(let b=Math.floor((z-span)/8);b<=Math.floor((z+span)/8);b++){
        for(const q of tile(a,b)){
          const dx=x-q.x,dz=z-q.z
          const u=(dx*q.c-dz*q.s)/(q.u+pad),v=(dx*q.s+dz*q.c)/(q.v+pad)
          const t=1-u*u-v*v
          if(t<=0)continue
          // Weathered towers and overlapping stones cannot launch a car.
          // The tallest support wins. Ease both ends of the tyre stroke.
          const h=Math.min(radius,q.top-floor)
          lift=Math.max(lift,h*t*t*(3-2*t))
        }
      }
    }
    // Only the original exterior carries the field. Never support a wheel
    // on a rock overhead in a shaft or on a separate deck or outcrop.
    return lift&&Math.abs(data.height(x,z)-floor)<.03&&!opened(x,z)?lift:0
  }
  rise.invalidate=()=>tiles.clear()
  return rise
}

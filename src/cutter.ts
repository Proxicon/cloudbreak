import {cellId} from './cave-water'
import type {VoidCell} from './caverns'
import type {TerrainData} from './terrain-data'

// A profile is tied to the lowest empty cell. When another tool cuts
// underneath, the lower row wins without renumbering the water graph.
export type Grade=[number,number,number,number,number,number]
// Solo saves materialise each row for IndexedDB and JSON import. Keep the
// reader and writer in step. Family worlds have a packed SQLite checkpoint
// and a separate live memory guard. A session can load millions of old rows.
export const soloCellLimit=2_000_000
const sweepBudget=18_000
export const gradeKey=(g:Grade)=>cellId(g[0],g[1],g[2])
export function grades(list:Grade[]=[]){
  const result=new Map<number,Grade>()
  for(const g of list)result.set(gradeKey(g),g)
  return result
}
export function validGrades(list:Grade[]){
  return Array.isArray(list)&&list.length<=soloCellLimit&&list.every(g=>Array.isArray(g)&&g.length===6&&
    g.slice(0,3).every(n=>Number.isInteger(n)&&Math.abs(n)<80000)&&g.every(Number.isFinite)&&
    g[3]>=g[1]*4&&g[3]<g[1]*4+4.86&&Math.hypot(g[4],g[5])<=.31)
}
export function surface(g:Grade|undefined,y:number,x:number,z:number){
  return g?g[3]+(x-4*g[0]-2)*g[4]+(z-4*g[2]-2)*g[5]:y*4
}
export function solidAt(cells:Map<number,VoidCell>,ramps:Map<number,Grade>,x:number,y:number,z:number){
  const i=Math.floor(x/4),j=Math.floor(y/4),k=Math.floor(z/4),id=cellId(i,j,k)
  if(!cells.has(id)){
    const lip=ramps.get(id+1)
    return !lip||y<surface(lip,j+1,x,z)
  }
  for(let n=id;n>=id-1;n--){
    const g=ramps.get(n)
    if(g&&!cells.has(n-1))return y<surface(g,g[1],x,z)
  }
  return false
}
// Half span including turning clearance, below reference, headroom, feed m/s.
const sizes:Record<string,number[]>={
  Pilot:[1.6,0,3.4,6], ATV:[4,0,5,9], Sol:[5,0,11,8], Nova:[6,0,12,8],
  Kestrel:[21,6,16,14], Bubble:[8,4,5,7], Anchor:[21,5,21,8], Rail:[6,0,10,8],
  Alpha:[59,0,41,6],Bravo:[59,0,41,6],Delta:[59,0,41,6]
}
export function head(kind:string){return sizes[kind]}
type Point={x:number,y:number,z:number}
export function cutterPose(kind:string,p:Point,yaw:number,pitch:number){
  const [width,below,above,speed]=sizes[kind]
  const slope=kind==='Anchor'||kind==='Rail'?0:Math.sign(pitch)*Math.min(.3,Math.max(0,Math.abs(pitch)-.30)*.7)
  const reach=width+7
  return {kind,x:p.x,y:p.y,z:p.z,dx:-Math.sin(yaw),dz:-Math.cos(yaw),width,below,above,speed,reach,slope}
}
export type Pose=ReturnType<typeof cutterPose>&{strike?:[number,number,number]}
export function section(land:TerrainData,cells:Map<number,VoidCell>,p:Pose,ramps:Map<number,Grade>){
  const rows:VoidCell[]=[],profiles:Grade[]=[]
  let reason=''
  const {dx,dz,width,below,above,reach,slope}=p
  const gx=slope*dx,gz=slope*dz,span=Math.ceil((reach+width)/4)+1
  // Terrain consists of two linear triangles per column. Adjacent columns
  // share corners, and an interior sample can never exceed their maximum.
  const heights=new Map<number,number>()
  function corner(i:number,k:number){
    const id=i*160001+k
    let h=heights.get(id)
    if(h===undefined){
      h=land.height(i*4,k*4)
      heights.set(id,h)
    }
    return h
  }
  let nearest=Infinity
  p.strike=undefined
  const ix=Math.floor(p.x/4),iz=Math.floor(p.z/4)
  // When a channel is still filling, following the hull vertically would
  // cut another five metres on every pass. Use the existing channel bed.
  let datum=p.y-below
  if(p.kind==='Anchor'){
    for(let j=Math.floor(p.y/4);j>=Math.floor(datum/4);j--){
      const id=cellId(ix,j,iz),g=ramps.get(id)
      if(g&&!cells.has(id-1)){datum=Math.max(datum,g[3]);break}
    }
  }
  footprint:for(let i=ix-span;i<=ix+span;i++)for(let k=iz-span;k<=iz+span;k++){
    const x=i*4+2,z=k*4+2,u=x-p.x,v=z-p.z,d=u*dx+v*dz
    if(d< -width-2||d>reach+2||Math.abs(u*dz-v*dx)>width+2)continue
    let floor=datum+slope*d,existing:Grade|undefined
    // Use the already-cut face as the datum when reversing a grade.
    // The operator can still be several metres behind this face.
    if(width<=6||p.kind==='Anchor'){
      const stepX=Math.abs(dx)>Math.abs(dz)?Math.sign(dx):0
      const stepZ=stepX?0:Math.sign(dz)
      const prior=(a:number,b:number)=>{
        const base=Math.floor(floor/4)
        for(let n=base+2;n>=base-2;n--){
          const id=cellId(a,n,b),g=ramps.get(id)
          if(g&&!cells.has(id-1)&&Math.abs(g[3]-floor)<7)return g
        }
      }
      existing=prior(i,k)
      // A taller suit can extend the ceiling without lowering a walking ramp.
      if(existing)floor=existing[3]
      else if(d>0){
        const face=prior(i-stepX,k-stepZ)
        if(face)floor=surface(face,face[1],x-stepX*2,z-stepZ*2)+2*(stepX*gx+stepZ*gz)
      }
    }
    const low=existing?.[1]??Math.floor((floor-2*(Math.abs(gx)+Math.abs(gz)))/4),top=p.kind==='Anchor'?Infinity:floor+above+below
    // Most of a moving Kestrel's footprint is already empty.
    const first=cellId(i,low,k)
    let start=low
    while(start*4<top&&cells.has(first+start-low))start++
    if(start*4>=top)continue
    const high=Math.max(corner(i,k),corner(i+1,k),corner(i,k+1),corner(i+1,k+1))
    if(high<=floor-2*(Math.abs(gx)+Math.abs(gz)))continue
    const last=Math.ceil(Math.min(high,top)/4)-1
    // Keep an existing floor on re-entry. Never backfill an old chamber.
    if(start>last||start===low&&cells.has(first+1)&&d<width+2)continue
    if(start*4<land.raw(x,z)-2112||Math.max(Math.abs(i),Math.abs(start),Math.abs(last),Math.abs(k))>=80000){reason='World limit';break footprint}
    if([[0,0],[-2,-2],[2,-2],[-2,2],[2,2]].some(([a,b])=>land.protected(x+a,z+b))){reason='Protected terrain';break footprint}
    for(let j=start;j<=last;j++){
      if(j>start&&cells.has(first+j-low))continue
      // Anchor the fracture to newly removed rock near the cutting axis.
      const target=floor+below+(p.kind==='Pilot'?1.23:above*.38)
      const y=Math.min(high-.05,Math.max(j*4+.1,Math.min(j*4+3.9,target)))
      const distance=(d-reach)**2+(u*dz-v*dx)**2+(target-y)**2
      if(distance<nearest){nearest=distance;p.strike=[x,y,z]}
      if(j===low&&!cells.has(cellId(i,j-1,k)))profiles.push([i,j,k,floor,gx,gz])
      rows.push([i,j,k,-10000])
      if(rows.length>sweepBudget){reason='Section too large · Try a shallower cut';break}
    }
    if(reason)break footprint
  }
  if(reason){p.strike=undefined;return {rows:[],profiles:[],reason}}
  return {rows,profiles,reason}
}

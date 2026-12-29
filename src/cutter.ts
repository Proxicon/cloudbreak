import {cellId,trappedAir} from './cave-water'
import {gallery,isFortress,stationPose} from './bore-stations.js'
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
    g[3]>=g[1]*4&&g[3]<g[1]*4+6&&Math.hypot(g[4],g[5])<=.700001)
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
  ...Object.fromEntries(['Alpha','Bravo','Delta'].map(kind=>[kind,[gallery.halfWidth,gallery.below,gallery.above,6]]))
}
export function head(kind:string){return sizes[kind]}
type Point={x:number,y:number,z:number}
// Eye heights are measured from the authoritative actor, not the emitter.
// Chase cameras converge on the reticle by sending angles only.
export const eyes:Record<string,number>={Pilot:1.73,Kestrel:6.5,Sol:9,Nova:9,Anchor:4.8,Bubble:1.1,ATV:2.3,Alpha:34,Bravo:34,Delta:34,Rail:7}
// The Kestrel and its mining variant share an airframe. Extend the sight
// and the authoritative centre ray without enlarging a single cut.
export const cutRange=(kind:string)=>kind==='Kestrel'?164:isFortress(kind)?gallery.reach:Math.max(24,sizes[kind][0]+20)
export function cutterPose(kind:string,p:Point,yaw:number,pitch:number,station?:number,heading=0){
  const [width,below,above,speed]=sizes[kind]
  const ray=station===undefined?{x:p.x,y:p.y,z:p.z,dx:-Math.sin(yaw),dz:-Math.cos(yaw),
    flat:Math.cos(pitch),dy:Math.sin(pitch),eye:eyes[kind],station:undefined}:
    stationPose(p,heading,station,yaw,pitch)
  return {kind,...ray,width,below,above,speed,reach:cutRange(kind)}
}
export type Pose=ReturnType<typeof cutterPose>&{strike?:[number,number,number],harvest?:import('./harvest').Harvest}

// Resolve the first solid surface, including previously sculpted floors.
// Use the same solid test as movement. Nothing within the beam's width is
// eligible until the centre ray actually meets rock.
function contact(land:TerrainData,cells:Map<number,VoidCell>,ramps:Map<number,Grade>,p:Pose){
  const at=(t:number)=>{
    const x=p.x+p.dx*p.flat*t,y=p.y+p.eye+p.dy*t,z=p.z+p.dz*p.flat*t
    return y<=land.height(x,z)&&solidAt(cells,ramps,x,y,z)
  }
  for(let d=0;d<=p.reach;d+=.25){
    if(!at(d))continue
    let lo=Math.max(0,d-.25),hi=d
    for(let i=0;i<10;i++){
      const mid=(lo+hi)*.5
      if(at(mid))hi=mid
      else lo=mid
    }
    return hi
  }
}

export function section(land:TerrainData,cells:Map<number,VoidCell>,p:Pose,ramps:Map<number,Grade>){
  const rows:VoidCell[]=[],profiles:Grade[]=[]
  let reason=''
  p.strike=undefined
  const hit=contact(land,cells,ramps,p)
  if(hit===undefined)return {rows,profiles,reason}
  const {dx,dz,width,below,above,flat,dy,eye}=p
  const origin=p.y+eye
  // Keep the wet approach and forward cuts floodable. Above a submerged
  // upward cut, newly exposed air has to find a vent before water can rise.
  const air=p.kind==='Bubble'&&dy>0&&p.y<land.height(p.x,p.z)?Math.ceil((p.y-.01)/4):Infinity
  p.strike=[p.x+dx*flat*hit,origin+dy*hit,p.z+dz*flat*hit]
  // If the ray has broken through the flat crown, keep the adjacent
  // shelf at that elevation. A slightly off-vertical view would otherwise
  // shave the entire landing below the waterline.
  const crown=Math.round(p.strike[1]/4)*4
  const shelf=air<Infinity&&dy>flat&&Math.abs(crown-p.strike[1])<.001?crown:-Infinity
  // Intersect each column with a short box in the beam's own frame.
  // Its near and far planes turn with the sight, even for a vertical shaft.
  // Leave space for the trailing wing when the first hit is closer
  // than a hull length. A vertical cut only extends into the target.
  const heavy=p.station!==undefined
  // Widen the approach as well as the face. The cutter sits outside the
  // deck, so leave one cell of overlap at the mount, not a hull behind it.
  const near=heavy?-4*flat:hit-width*flat
  // A horizontal Kestrel cut needs the original 28 m clearance beyond
  // contact so its nose clears a sloping lip as the beam exits into air.
  const far=hit+(heavy?gallery.depth:Math.max(6,width*.55,p.kind==='Kestrel'?(width+7)*flat:0))
  // Bound an oblique gallery including the approach and cell rounding.
  // Retain the normal per-tool budget and both save guards.
  const budget=heavy?32_000:sweepBudget
  const half=2*(Math.abs(dx)+Math.abs(dz))
  // Ease into a walkway where the beam meets the floor. A grazing
  // shot should remove a shallow slice, not leave an eye-high step.
  const depth=p.kind==='Pilot'&&dy<0?
    Math.min(eye,Math.max(eye+dy*hit,.35+2.5*Math.abs(dy))):eye+below
  // While boring straight up, the bow and stern have to fit through
  // the same cut as the outside pods, even in a single vertical pass.
  const hull=p.kind==='Bubble'?Math.max(0,dy)*width:0
  const lower=Math.max(hull,depth*Math.max(flat,Math.abs(dy)))
  let channel=-Infinity
  // An Anchor floating down into a filling canal should not deepen it
  // repeatedly on horizontal passes. Downward shots always cut the bed.
  if(p.kind==='Anchor'&&dy>=0){
    const i=Math.floor(p.x/4),k=Math.floor(p.z/4)
    for(let j=Math.floor(p.y/4);j>=Math.floor((p.y-below)/4);j--){
      const id=cellId(i,j,k),g=ramps.get(id)
      if(g&&!cells.has(id-1)){channel=g[3];break}
    }
  }
  const upper=Math.max(above-eye,1,hull)
  const startD=flat*near-Math.max(dy*upper,-dy*lower)
  const endD=flat*far-Math.min(dy*upper,-dy*lower)
  const mid=(startD+endD)*.5
  const span=Math.ceil((width+(endD-startD)*.5+half)/4)+1
  const ix=Math.floor((p.x+dx*mid)/4),iz=Math.floor((p.z+dz*mid)/4)
  // A floor profile can span two adjacent 4 m bands. Steeper cuts still
  // follow the full ray, with each column clipped to its own band pair.
  const tangent=dy/Math.max(flat,1e-8)
  const grade=Math.max(-.7,Math.min(.7,tangent))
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
  footprint:for(let i=ix-span;i<=ix+span;i++)for(let k=iz-span;k<=iz+span;k++){
    const x=i*4+2,z=k*4+2,u=x-p.x,v=z-p.z,d=u*dx+v*dz
    if(d+half<startD||d-half>endD||Math.abs(u*dz-v*dx)>width+half)continue
    // Project the lower and upper faces onto this column. Near vertical,
    // the end caps determine depth and the side planes determine width.
    const along=flat*d
    const bottomCap=dy<0?(far-along+half*flat)/dy:dy>0?(near-along-half*flat)/dy:-Infinity
    const topCap=dy<0?(near-along-half*flat)/dy:dy>0?(far-along+half*flat)/dy:Infinity
    const sideFloor=(dy*d-lower)/Math.max(flat,1e-8)
    const skirt=half*Math.max(0,Math.abs(tangent)-Math.abs(grade))
    let floor=Math.max(channel,shelf,origin+Math.max(bottomCap,sideFloor-skirt))
    const top=origin+Math.min(topCap,(dy*d+upper)/Math.max(flat,1e-8)+half*Math.abs(tangent))
    const slope=floor===shelf||bottomCap>=sideFloor-skirt?0:grade
    if(floor-half*Math.abs(slope)>=top)continue
    let gx=slope*dx,gz=slope*dz
    let low=Math.floor((floor-half*Math.abs(slope))/4)
    // Where a new ramp crosses an old floor, lower only. Never put
    // material back into an existing chamber or lock to its previous height.
    const prior=ramps.get(cellId(i,low,k))??ramps.get(cellId(i,low+1,k))
    if(prior&&!cells.has(gradeKey(prior)-1)){
      const spread=2*(Math.abs(gx-prior[4])+Math.abs(gz-prior[5]))
      const beforeFace=dy>=0&&d<flat*hit&&(i!==Math.floor(p.strike[0]/4)||k!==Math.floor(p.strike[2]/4))
      if(floor-spread>=prior[3]-.001||beforeFace){
        floor=prior[3];gx=prior[4];gz=prior[5]
      }else if(floor+spread>prior[3]){
        // Interpolate the lower endpoints of the crossing planes.
        // The chord stays below both surfaces at every corner.
        const weight=(prior[3]+spread-floor)/(2*spread)
        floor=prior[3]-spread*weight
        gx=prior[4]+weight*(gx-prior[4])
        gz=prior[5]+weight*(gz-prior[5])
      }
      low=Math.floor((floor-2*(Math.abs(gx)+Math.abs(gz)))/4)
    }
    const first=cellId(i,low,k)
    const old=ramps.get(first)
    const replace=cells.has(first)&&!cells.has(first-1)&&old&&floor<old[3]-.001
    let start=low
    while(start*4<top&&cells.has(first+start-low))start++
    if(!replace&&start*4>=top)continue
    const high=Math.max(corner(i,k),corner(i+1,k),corner(i,k+1),corner(i+1,k+1))
    if(high<=floor-2*(Math.abs(gx)+Math.abs(gz)))continue
    const last=Math.ceil(Math.min(high,top)/4)-1
    if(!replace&&start>last)continue
    if(low*4<land.raw(x,z)-2112||Math.max(Math.abs(i),Math.abs(low),Math.abs(last),Math.abs(k))>=80000){reason='World limit';break}
    if([[0,0],[-2,-2],[2,-2],[-2,2],[2,2]].some(([a,b])=>land.protected(x+a,z+b))){reason='Protected terrain';break}
    if(replace||start===low&&!cells.has(first-1))profiles.push([i,low,k,floor,gx,gz])
    for(let j=start;j<=last;j++){
      if(j>start&&cells.has(first+j-low))continue
      rows.push([i,j,k,j>=air?trappedAir:-10000])
      if(rows.length>budget){reason='Section too large';break footprint}
    }
  }
  if(reason){p.strike=undefined;return {rows:[],profiles:[],reason}}
  return {rows,profiles,reason}
}

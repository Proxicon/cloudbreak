import {cellId,network,trappedAir} from '../src/cave-water.ts'
import {cutterPose,head,gradeKey} from '../src/cutter.ts'
import {stations,isFortress} from '../src/bore-stations.js'
import {addStock} from '../src/industry.ts'
import {trace} from './bases.mjs'
import {Support} from './support.mjs'
import {HeadChanges} from './cave-runs.mjs'

const check=(value,message)=>{if(!value)throw Error(message)}
const grid=x=>Math.floor(x/4)
const key=(i,k)=>i*160001+k
// Record already paid or previously harvested fill, including after digging it
// out again. These columns cannot be mined repeatedly for free Stone.
export function fillIndex(w){
  const index=new Map()
  for(const c of w.p.fillHistory??[])index.set(key(c[0],c[1]),c)
  w.refilled=(x,y,z)=>{
    const c=index.get(key(grid(x),grid(z)))
    return c&&y>=c[2]-.4&&y<=c[3]+.4
  }
  w.markFill=(i,k,low,high)=>{
    const id=key(i,k),old=index.get(id)
    if(old){old[2]=Math.min(old[2],low);old[3]=Math.max(old[3],high)}
    else{
      const c=[i,k,low,high]
      index.set(id,c)
      ;(w.p.fillHistory??=[]).push(c)
    }
  }
}
function occupied(g,w,x,z,y,top,r){
  if(w.guarded({x,y:(y+top)/2,z,h:(top-y)/2},r,true)||w.terrain.protected(x,z))return true
  const near=(q,d,below,above)=>q.planet===w.p.id&&Math.abs(x-q.x)<r+d&&Math.abs(z-q.z)<r+d&&
    y<q.y+above&&top>q.y-below
  for(const p of Object.values(g.s.players))if(!p.seat&&near(p,.65,.08,2.2))return true
  for(const v of Object.values(g.s.fleet))if(!v.carrier&&near(v,...(isFortress(v.kind)?[64,6,50]:v.kind==='Kestrel'?[21,6,16]:[6,1,7])))return true
  return g.s.tankers.some(t=>near(t,5,.15,5))
}
function strike(w,pose){
  let last
  for(let n=.25;n<=pose.reach;n+=.25){
    const x=pose.x+pose.dx*pose.flat*n,y=pose.y+pose.eye+pose.dy*n,z=pose.z+pose.dz*pose.flat*n
    if(w.rock(x,y,z)){
      check(!trace(w.p,{x:pose.x,y:pose.y+pose.eye,z:pose.z},{x,y,z}),'Clear the beam path')
      return {x,y,z,last}
    }
    last=w.cells.get(cellId(grid(x),grid(y),grid(z)))
  }
  throw Error('Aim at the ground or the inside of a cut')
}
// Plan the entire displacement before mutating any head. Flooded cells
// may vent through an existing mouth or into connected spare capacity.
// A sealed, saturated passage remains unchanged until an outlet is cut.
function displace(w,remove){
  const rows=w.p.caves
  const base=c=>{
    const id=gradeKey(c)
    return w.cells.has(id-1)?4*c[1]:Math.min(4*c[1]+4,w.ramps.get(id)?.[3]??4*c[1])
  }
  const volume=c=>16*Math.min(4,Math.max(0,c[3]-base(c)))
  const wet=[...remove].filter(c=>volume(c)>0)
  if(!wet.length)return
  const graph=w.graph??network(rows.slice(),w.terrain,w.p.modules??[],undefined,w.ramps)
  const fills=new Map(),spills=new Map()
  for(const c of wet){
    let left=volume(c)
    const reach=new Set([rows.indexOf(c)])
    for(const i of reach){
      const row=rows[i]
      if(graph.outlets.has(i)){
        spills.set(row,(spills.get(row)??0)+left)
        left=0
        break
      }
      if(!remove.has(row)){
        const old=fills.get(row)??volume(row),delta=Math.min(64-old,left)
        if(delta>0)fills.set(row,old+delta)
        left-=delta
        if(left<1e-7)break
      }
      for(let n=0;n<graph.degree(i);n++){
        const j=graph.faceAt(i,n)
        if(rows[j][3]!==trappedAir)reach.add(j)
      }
    }
    check(left<1e-7,'Provide a water outlet before sealing this cut')
  }
  const applied=[]
  for(const [[i,,k],amount] of spills){
    const x=i*4+2,z=k*4+2,q=w.exchange(x,z,-amount)
    if(q)applied.push([x,z,-q])
    if(Math.abs(q+amount)>1e-7){
      for(const args of applied)w.exchange(...args)
      throw Error('Provide a water outlet before sealing this cut')
    }
  }
  for(const [row,amount] of fills)row[3]=base(row)+amount/16
}
function plug(g,w,c,radius){
  const [i,j,k]=c
  const remove=new Set(),time=g.s.tick
  for(let a=-radius;a<=radius;a++)for(let b=-radius;b<=radius;b++){
    if(a*a+b*b>radius*radius)continue
    const row=w.cells.get(cellId(i+a,j,k+b))
    if(!row)continue
    // Sealing the row below a graded floor reactivates its slope.
    // Avoid moving the support plane through an existing water charge.
    const above=gradeKey(row)+1
    if(w.ramps.has(above)&&w.cells.get(above)?.[3]>4*(j+1))continue
    const x=row[0]*4+2,z=row[2]*4+2
    if(occupied(g,w,x,z,j*4,j*4+4,2))continue
    remove.add(row)
  }
  check(remove.size,'Clear the fill area or drain the flooded tunnel')
  if(!w.takeGraph())return false
  displace(w,remove)
  for(const row of remove){
    const [x,y,z]=row
    w.markFill(x,z,y*4,y*4+4)
    w.cells.delete(cellId(x,y,z))
    w.ramps.delete(cellId(x,y,z))
  }
  w.p.caves=w.p.caves.filter(row=>!remove.has(row))
  if(w.p.ramps)w.p.ramps=w.p.ramps.filter(row=>w.ramps.has(gradeKey(row)))
  w.graph=undefined
  w.support=new Support(w.terrain)
  for(const row of w.p.caves)w.support.record(row)
  w.unsavedHeads=new HeadChanges()
  w.dirtyBlocks.clear()
  w.knownHeads=new Uint8Array(0)
  for(let n=0;n<w.p.caves.length;n++)if(w.p.caves[n][3]>-10000)w.noteHead(n)
  w.p.caveEpoch=(w.p.caveEpoch??0)+1
  w.p.poolRev=(w.p.poolRev??0)+1
  w.p.revision++
  w.wetRevision++
  w.rockRise?.invalidate()
  w.prospect.invalidateTrees()
  w.restartWaterAt=time+40
  return true
}
function raise(g,p,w,hit,radius){
  const edits=[]
  let paid=false,needs=false
  const terrain=w.terrain
  for(let i=grid(hit.x-radius);i<=Math.ceil((hit.x+radius)/4);i++){
    for(let k=grid(hit.z-radius);k<=Math.ceil((hit.z+radius)/4);k++){
      const x=i*4,z=k*4,d=Math.hypot(x-hit.x,z-hit.z)/radius
      if(d>=1)continue
      const old=terrain.vertex(i,k),natural=Math.fround(terrain.raw(x,z))
      const depth=Math.max(.06,1.25*(1-d*d)),repair=old<natural-.0001
      const top=repair?Math.min(natural,old+depth):old+depth
      if(top>natural+96||occupied(g,w,x,z,old,top,3.99))continue
      if(!repair&&!p.stock.stone){needs=true;continue}
      if(!repair)paid=true
      edits.push({x,z,radius:3.9,depth:old-top})
    }
  }
  check(edits.length,needs?'Raise ground · 1 Stone needed in pack':'Clear the bank before raising it')
  if(paid){check(addStock(p.stock,'stone',-1),'1 Stone needed');g.s.industry.rev++}
  for(const e of edits){
    const old=terrain.vertex(e.x/4,e.z/4)
    w.deform(e.x,e.z,e.radius,e.depth)
    w.p.changes.push(e)
    for(const i of [-1,0])for(const k of [-1,0])w.markFill(e.x/4+i,e.z/4+k,old-2,old-e.depth+2)
  }
  w.p.revision++
  return paid
}
export function restoreGround(g,p,a,m){
  const v=g.s.fleet[p.seat],t=v??p,kind=v?.kind??'Pilot'
  check(!a.held&&!p.transit&&head(kind)&&(!v||v.driver===p.id&&!v.carrier&&!v.task&&!v.docked&&!v.lock&&!v.inLock&&!v.pipe),'Equip the ground tool first')
  check(Number.isFinite(m.yaw)&&Number.isFinite(m.pitch)&&Math.abs(m.pitch)<=Math.PI/2,'Invalid ground tool aim')
  check(m.station===undefined||isFortress(kind)&&Number.isInteger(m.station)&&stations[m.station],'Invalid station')
  if(g.s.tick<(a.nextCut??0))return false
  check(!a.input?.cut,'Release the cutter first')
  const pose=cutterPose(kind,t,m.yaw,m.pitch,isFortress(kind)?m.station??0:undefined,t.yaw)
  const w=g.world(p.planet)
  check(!w.lowMemory(),'Filling paused to protect saves')
  const hit=strike(w,pose)
  const radius=Math.max(4.7,Math.min(13,pose.width*.63))
  let paid=false
  if(hit.last){
    if(!plug(g,w,hit.last,Math.floor(radius/5)))return false
  }else paid=raise(g,p,w,hit,radius)
  a.nextCut=g.s.tick+4
  a.lockInput=a.press=a.contact=a.harvest=a.lastCutter=undefined
  a.restoring={...pose,planet:p.planet,id:t.id,tick:g.s.tick,restore:true,ready:true,paid,contact:true,strike:[hit.x,hit.y,hit.z]}
  w.recheck(hit.x,hit.z,radius+4)
  return true
}

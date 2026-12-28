import {cellId} from './cave-water'
import type {Grade} from './cutter'

// Each uninterrupted vertical stretch of air is a single passage. A
// two-kilometre shaft costs one entry, while a slab between tunnels keeps
// their lighting independent. Coordinates are cell indices, heights metres.
type Passage={
  x:number,z:number,lo:number,hi:number,mouth:boolean,
  rim:number,reach:number,source?:Passage,distance:number,light:number
}
const side=[[1,0],[0,1],[-1,0],[0,-1]]
const range=28
const probes=[[1,24],[3,20],[6,16],[10,12]]
export const lightRadius=(range+10+1)*4
const key=(x:number,z:number)=>x*160001+z

export function caveLight(column:(x:number,z:number)=>Set<number>|undefined,
  vertex:(x:number,z:number)=>number,ramps:Map<number,Grade>){
  const spans=new Map<number,Passage[]>()
  const ready=new Map<number,boolean>()
  function at(x:number,z:number){
    const k=key(x,z),cached=spans.get(k)
    if(cached)return cached
    const rows=column(x,z)
    if(!rows)return
    const list:Passage[]=[]
    const surface=Math.min(vertex(x,z),vertex(x+1,z),vertex(x,z+1),vertex(x+1,z+1))
    for(const y of rows){
      if(rows.has(y-1))continue
      let top=y+1
      while(rows.has(top))top++
      const lo=ramps.get(cellId(x,y,z))?.[3]??y*4
      list.push({x,z,lo,hi:top*4,mouth:top*4>=surface&&top*4>lo,distance:Infinity,rim:surface,reach:0,light:0})
    }
    spans.set(k,list)
    return list
  }
  // The column next to a shaft can be a long chamber ending just under
  // solid rock. Spread bounced light only over shared, open vertical faces.
  // A fixed apron makes results independent of section or restore order.
  function prepare(tx:number,tz:number){
    const tile=key(tx,tz)
    const lit=ready.get(tile)
    if(lit!==undefined)return lit
    const queue:Passage[]=[],inner:Passage[]=[],pad=range+1
    const left=tx*16-pad,right=tx*16+15+pad,back=tz*16-pad,front=tz*16+15+pad
    for(let x=left;x<=right;x++)for(let z=back;z<=front;z++){
      const list=at(x,z)
      if(!list)continue
      for(const p of list){
        if(x>=left+range&&x<=right-range&&z>=back+range&&z<=front-range)inner.push(p)
        p.distance=p.mouth?0:Infinity
        p.source=undefined
        if(!p.mouth)continue
        // Estimate the angle subtended by a real opening. A vent a cell
        // across admits much less skylight at depth than a broad quarry.
        if(!p.reach){
          p.reach=14
          for(const [dx,dz] of side)for(const [r,weight] of probes){
            if(!at(x+dx*r,z+dz*r)?.some(q=>q.mouth&&q.lo<p.hi&&q.hi>p.lo))break
            p.reach+=weight
          }
        }
        queue.push(p)
      }
    }
    for(const p of queue){
      if(p.distance+1>=range)continue
      for(const [dx,dz] of side){
        const x=p.x+dx,z=p.z+dz
        if(x<left||x>right||z<back||z>front)continue
        const list=spans.get(key(x,z))
        if(!list)continue
        for(const q of list){
          if(q.distance<=p.distance+1||q.lo>=p.hi||q.hi<=p.lo)continue
          q.distance=p.distance+1
          q.source=p.source??p
          queue.push(q)
        }
      }
    }
    // Neighbouring tiles reuse the same queue fields in their aprons.
    // Publish only complete results, including the shared vertex ring.
    for(const p of inner){
      p.light=p.distance<range?(1-p.distance/range)**2:0
      if(p.source){p.rim=p.source.rim;p.reach=p.source.reach}
    }
    const daylight=inner.some(p=>p.light>0)
    ready.set(tile,daylight)
    return daylight
  }
  function sample(x:number,y:number,z:number){
    const u=x*.25,v=z*.25
    let sky=0,bounce=0,count=0
    for(let i=Math.ceil(u)-1;i<=u;i++)for(let j=Math.ceil(v)-1;j<=v;j++){
      const list=spans.get(key(i,j))
      if(!list)continue
      for(const p of list){
        if(y<p.lo-2||y>p.hi+.001)continue
        count++
        if(!p.light)continue
        const energy=Math.exp(-Math.max(0,p.rim-y)/p.reach)
        if(p.mouth)sky+=energy
        bounce+=energy*p.light
      }
    }
    return count?[bounce/count,sky/count]:[0,0]
  }
  function invalidate(left:number,right:number,back:number,front:number){
    // Preserve the vertical runs outside the cut and the aperture probes.
    // Large, sparse deltas can be much cheaper to discard than to walk.
    ready.clear()
    const x0=Math.floor(left/4)-11,x1=Math.ceil(right/4)+11
    const z0=Math.floor(back/4)-11,z1=Math.ceil(front/4)+11
    if((x1-x0+1)*(z1-z0+1)>spans.size)return spans.clear()
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)spans.delete(key(x,z))
  }
  return {prepare,sample,invalidate,reset(){spans.clear();ready.clear()}}
}

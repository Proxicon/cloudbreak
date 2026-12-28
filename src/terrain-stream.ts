import type {BufferAttribute} from 'three'

type Tile={cx:number,cz:number,step:number}
type Ticket=Tile & {generation:number}
type Direction={x:number,z:number}

// Keep nearby sections first, with a bias towards the flight path when
// there is a choice. Looking straight down still gives a radial queue.
export function streamDistance(dx:number,dz:number,view:Direction){
  const d=dx*dx+dz*dz
  return d-.55*Math.sqrt(d)*(dx*view.x+dz*view.z)
}

// The central 3,072 m of the horizon uses four 32 m cells per streamed
// section. Copy runs of visible triangles, leaving the stretched outer
// rings untouched. This avoids 37,000 cell tests on each arriving mesh.
export function horizonIndices(source:BufferAttribute['array'],target:BufferAttribute['array'],
                               width:number,hx:number,hz:number,loaded:ReadonlyMap<string,unknown>){
  let start=0,count=0
  function copy(end:number){
    if(start<end){target.set(source.subarray(start,end),count);count+=end-start}
  }
  for(let z=-12;z<12;z++){
    let mask=0
    for(let x=-12;x<12;x++)if(loaded.has(`${hx/128+x},${hz/128+z}`))mask|=1<<(x+12)
    if(!mask)continue
    for(let row=0;row<4;row++){
      const offset=(width/2+z*4+row)*width+width/2
      for(let x=-12;x<12;x++){
        if(!(mask&(1<<(x+12))))continue
        const end=6*(offset+x*4)
        copy(end)
        start=end+24
      }
    }
  }
  copy(source.length)
  return count
}

// One serial worker can stay busy across long frames without building an
// unbounded backlog. A ticket belongs to one tile and one snapshot of its
// neighbouring edits. Unrelated edits do not discard usable work.
export function terrainStream<Mesh extends Ticket>(capacity:number){
  const jobs=new Map<string,{ticket:Ticket,obsolete:boolean,mesh?:Mesh}>()
  let generation=0
  function invalidate(id:string){
    const job=jobs.get(id)
    if(job)job.obsolete=true
  }
  function retarget(want:Map<string,Tile>){
    for(const [id,job] of jobs)if(want.get(id)?.step!==job.ticket.step)job.obsolete=true
  }
  function receive(id:string,mesh:Mesh){
    const job=jobs.get(id)
    if(job?.ticket.generation!==mesh.generation)return
    if(job.obsolete)jobs.delete(id)
    else job.mesh=mesh
  }
  function drain(want:Map<string,Tile>,redraw:Set<string>,install:(mesh:Mesh)=>void){
    const until=performance.now()+2
    let count=0
    for(const [id,job] of jobs){
      const m=job.mesh
      if(!m)continue
      jobs.delete(id)
      if(job.obsolete||want.get(id)?.step!==m.step)continue
      install(m)
      redraw.delete(id)
      if(++count===3||performance.now()>=until)break
    }
  }
  function fill(want:Map<string,Tile>,loaded:Map<string,{step:number}>,redraw:Set<string>,
                x:number,z:number,view:Direction,post:(ticket:Ticket)=>void,limit=capacity){
    if(jobs.size>=limit)return
    const picks:{id:string,tile:Tile,score:number}[]=[]
    for(const [id,tile] of want){
      if(jobs.has(id))continue
      const dirty=redraw.has(id),current=loaded.get(id)
      if(!dirty&&current?.step===tile.step)continue
      const dx=tile.cx+.5-x/128,dz=tile.cz+.5-z/128
      // Refresh nearby damage ahead of far streaming. Keep existing
      // higher detail until missing ground and visible edits are ready.
      const priority=dirty?0:!current||tile.step===4?1:2
      const score=streamDistance(dx,dz,view)+priority*4
      picks.push({id,tile,score})
    }
    picks.sort((a,b)=>a.score-b.score)
    for(const {id,tile} of picks){
      const ticket={...tile,generation:++generation}
      jobs.set(id,{ticket,obsolete:false})
      post(ticket)
      if(jobs.size>=limit)break
    }
  }
  return {invalidate,retarget,receive,drain,fill,reset:()=>jobs.clear(),get pending(){return jobs.size}}
}

import {side,ds,moduleBlocked,tread} from '../src/modules.ts'

// All base queries use the occupied part of the bay, including the face
// offset. The protection distance is from the nearest point, not the pivot.
export function bounds(m){
  let {x,y,z,k}=m
  if(k===undefined)return {x,y:y+.3,z,w:2,h:.3,d:2}
  const [a,b]=ds[m.r]
  if(side(k)){
    const thickness=k===6?1.8:.3
    return {x:x+a*6,y:y+3,z:z+b*6,w:a?thickness:6,h:3,d:b?thickness:6}
  }
  if(k>=11)return {x,y:y+.725,z,w:a?.88:1.6,h:.725,d:a?1.6:.88}
  if(k===3)return {x,y:y+5.8,z,w:.55,h:.2,d:.55}
  if(k===7||k===8||k===9)return {x,y:y+3,z,w:6,h:3,d:6}
  return {x,y:y+(k===2?6:tread(m))-.25,z,w:6,h:.25,d:6}
}
export function distance(a,b){
  const x=Math.max(0,Math.abs(a.x-b.x)-a.w-(b.w??0))
  const y=Math.max(0,Math.abs(a.y-b.y)-a.h-(b.h??0))
  const z=Math.max(0,Math.abs(a.z-b.z)-a.d-(b.d??0))
  return Math.sqrt(x*x+y*y+z*z)
}
export const members=w=>[...w.buildings,...w.modules??[]]
export const adjacent=(a,b)=>distance(bounds(a),bounds(b))<.65||
  a.k!==undefined&&b.k!==undefined&&a.x===b.x&&a.z===b.z&&a.y===b.y

export function migrate(s){
  if(s.industry)return
  s.industry={rev:0,bases:{},stores:{},history:{}}
  for(const p of Object.values(s.players))p.stock={}
  // Never infer a shared structure's primary owner from build order or
  // connection order. Retain builder credits and include breached parts.
  for(const w of Object.values(s.planets)){
    const remaining=new Set(members(w))
    while(remaining.size){
      const first=remaining.values().next().value
      const base='base-'+s.nextId++
      s.industry.bases[base]={id:base,planet:w.id,owner:null,shared:false,build:false}
      const queue=[first]
      remaining.delete(first)
      for(const piece of queue){
        piece.base=base;piece.uid='part-'+s.nextId++
        if(piece.k===undefined)piece.hp=100
        for(const other of remaining)if(adjacent(piece,other)){
          queue.push(other);remaining.delete(other)
        }
      }
    }
  }
}
export function listBases(s){
  const bases=[]
  for(const w of Object.values(s.planets)){
    const seen=new Set()
    for(const {base,x,y,z} of members(w))if(!seen.has(base)){
      seen.add(base)
      bases.push({...s.industry.bases[base],x,y,z})
    }
  }
  return bases
}
export function claimBase(s,base,id){
  if(typeof base!=='string'||!Object.hasOwn(s.industry.bases,base)||typeof id!=='string'||!Object.hasOwn(s.players,id))throw Error('Select a base and pilot')
  const b=s.industry.bases[base]
  if(b.owner!==null)throw Error('Base already assigned')
  b.owner=id;s.industry.rev++
}
export const online=(g,b)=>!!b?.owner&&g.active.has(b.owner)
export const canBuild=(g,b,id)=>online(g,b)&&(b.owner===id||b.build)
export function shield(g,planet,q,r=0,all=false){
  for(const list of [planet.modules,planet.buildings])if(list)for(const m of list){
    if(!m.hp||Math.abs(q.x-m.x)>24.5+r+(q.w??0)||Math.abs(q.z-m.z)>24.5+r+(q.d??0))continue
    const protectedBase=!online(g,g.s.industry.bases[m.base])
    if((all||protectedBase)&&distance(bounds(m),q)<=r+(protectedBase?12:0))return true
  }
  return false
}

// Slab intersection returns the first struck panel, including a sub-metre
// floor crossed between consecutive samples of a fast projectile.
export function trace(planet,from,to){
  let first=Infinity,part
  for(const list of [planet.modules,planet.buildings])if(list)for(const m of list){
    if(!m.hp||Math.abs(from.x-m.x)>13+Math.abs(to.x-from.x)||Math.abs(from.z-m.z)>13+Math.abs(to.z-from.z))continue
    const box=bounds(m)
    let start=0,end=1
    for(const [axis,half] of [['x','w'],['y','h'],['z','d']]){
      const n=to[axis]-from[axis],lo=box[axis]-box[half]-from[axis],hi=lo+2*box[half]
      if(!n){if(lo>0||hi<0){start=2;break}}
      else{
        start=Math.max(start,(n>0?lo:hi)/n)
        end=Math.min(end,(n>0?hi:lo)/n)
      }
    }
    if(start>end||start>=first)continue
    if(m.k===6||m.open&&side(m.k)){
      // An airlock has two moving leaves, 1.65m from its centre, not
      // a single wall. Step the clipped interval only inside the door.
      const length=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z)
      const steps=Math.max(1,Math.ceil(length*(end-start)/.1))
      let contact
      for(let i=0;i<=steps;i++){
        const t=start+(end-start)*i/steps,q=interpolate(from,to,t)
        if(moduleBlocked([m],q.x,q.y,q.z,.02,.02)){contact=t;break}
      }
      if(contact===undefined)continue
      start=contact
      if(start>=first)continue
    }
    first=start;part=m
  }
  if(part)return {part,at:interpolate(from,to,first)}
}
function interpolate(a,b,t){
  return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z)}
}

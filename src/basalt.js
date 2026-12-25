import {createThermalBody} from '../vendor/fireyjs/thermal.js'

// Layers refer to empty space, never to an index in the append-only cave
// journal. One column may contain several chambers separated by intact rock.
const tile=(x,z)=>Math.floor(x/4)*200001+Math.floor(z/4)
const dirs=[[4,0],[-4,0],[0,4],[0,-4]]
export class Basalt {
 constructor(land){
  this.land=land
  this.columns=new Map()
  this.layers=[]
  this.injected=0
  this.mined=0
  this.revision=0
 }
 add(x,z,low,high,source=false,depth=0,rock=0,heat=1){
  const id=tile(x,z),col=this.columns.get(id)??[]
  const s={x,z,low,high,source,depth,rock,heat,links:[]}
  col.push(s);this.columns.set(id,col);this.layers.push(s)
  for(const [dx,dz] of dirs)for(const n of this.columns.get(tile(x+dx,z+dz))??[]){
   if(Math.min(high,n.high)<=Math.max(low,n.low))continue
   s.links.push(n);n.links.push(s)
  }
  this.revision++
  return s
 }
 // Refresh an opening only after an actual terrain change. The camera
 // cannot create sources and closing a channel cannot reset its contents.
 open(x,z,low,high){
  if(low>=16||high<=low)return
  const id=tile(x,z),col=this.columns.get(id)??[]
  const overlap=col.filter(s=>s.low<=high&&s.high>=low)
  if(overlap.length===1&&overlap[0].low<=low&&overlap[0].high>=high)return
  let depth=0,rock=0,energy=0
  for(const s of overlap){
   low=Math.min(s.low,low);high=Math.max(s.high,high)
   depth+=s.depth;rock+=s.rock;energy+=s.depth*s.heat
   for(const n of s.links)n.links.splice(n.links.indexOf(s),1)
   col.splice(col.indexOf(s),1);this.layers.splice(this.layers.indexOf(s),1)
  }
  const source=high===Infinity&&this.land.raw(x,z)<16&&depth+rock===0
  this.add(x,z,low,high,source,depth,rock,depth?energy/depth:1)
  for(const [dx,dz] of dirs){
   const a=x+dx,b=z+dz
   if(!this.columns.has(tile(a,b))&&this.land.raw(a,b)<16&&this.land.height(a,b)<16)
    this.add(a,b,this.land.height(a,b),Infinity,true)
  }
 }
 cut(rows,profiles=[]){
  const slopes=new Map(profiles.map(p=>[p.slice(0,3).join(),p]))
  for(const [i,j,k] of rows){
   const x=i*4+2,z=k*4+2,bed=this.land.height(x,z)
   const grade=slopes.get([i,j,k].join())
   this.open(x,z,grade?.[3]??j*4,(j+1)*4>=bed?Infinity:(j+1)*4)
  }
 }
 solid(x,y,z){
  return this.columns.get(tile(x,z))?.find(s=>s.rock>0&&s.low<=y&&y<s.low+s.rock)
 }
 floor(x,z,y=Infinity){
  let top=-Infinity
  for(const s of this.columns.get(tile(x,z))??[])
   if(s.rock>0&&s.low<=y&&s.high>=y)top=Math.max(top,s.low+s.rock)
  return top
 }
 mine(x,y,z,r){
  let hit=false
  for(const s of this.layers){
   if(!s.rock||Math.hypot(s.x-x,s.z-z)>r+2||y-r>s.low+s.rock||y+r<s.low)continue
   this.mined+=16*s.rock;s.rock=0;hit=true
  }
  if(hit)this.revision++
  return hit
 }
 drill(p,solid){
  if(!this.layers.length)return false
  for(let t=0;t<=p.reach;t+=.25){
   const x=p.x+t*p.dx*p.flat,y=p.y+p.eye+t*p.dy,z=p.z+t*p.dz*p.flat
   if(this.solid(x,y,z)){
    p.strike=[x,y,z]
    return this.mine(x,y,z,Math.max(2,p.width))
   }
   if(solid(x,y,z))break
  }
  return false
 }
 step(dt,blocked,wall){
  if(!this.layers.length)return
  for(const s of this.layers){
   s.in=0;s.out=0;s.energy=0
   s.bed=s.low+s.rock
   s.head=s.source?16:Math.min(s.high,s.bed+s.depth)
   s.space=s.source?0:Math.max(0,Math.min(16,s.high)-s.bed-s.depth)
  }
  let changed=false
  for(const s of this.layers){
   if(!s.source&&s.depth<=0)continue
   const mobility=s.source?1:Math.max(0,(s.heat-.56)/.44)
   let budget=s.source?.36*dt:s.depth
   for(const b of s.links){
    if(budget<=0)break
    const drop=s.head-Math.max(b.head,s.bed,b.bed)
    if(drop<=0||b.space<=0||Math.min(b.high,s.high)<=Math.max(s.bed,b.bed)||wall?.(s,b))continue
    const h=Math.min(budget,b.space,drop*.25,dt*mobility*Math.sqrt(drop)*.68)
    if(h<=0||blocked?.(b.x,b.z,b.head,b.head+b.in+h))continue
    b.in+=h;b.space-=h;b.energy+=s.heat*h
    if(s.source)this.injected+=16*h
    else s.out+=h
    budget-=h
   }
  }
  for(const s of this.layers){
   if(s.source||!(s.depth||s.in))continue
   const left=Math.max(0,s.depth-s.out)
   s.depth=left+s.in
   if(s.depth>0){
    const mix=(left*s.heat+s.energy)/s.depth
    const body=createThermalBody({material:'basalt',heat:Math.min(1,mix)})
    s.heat=body.step(dt,{cooling:.04/(1+s.depth)}).heat
    if(s.heat<.56&&!blocked?.(s.x,s.z,s.bed,s.bed+s.depth)){
     s.rock+=s.depth;s.depth=0
    }
   }
   changed=true
  }
  if(changed)this.revision++
 }
 rows(near){
  return (near?this.layers.filter(near):this.layers).map(s=>[s.x,s.z,s.low,s.high===Infinity?null:s.high,+s.source,s.depth,s.rock,s.heat])
 }
 restore(rows){
  this.columns.clear();this.layers=[]
  for(const [x,z,l,h,source,d,r,t] of rows)this.add(x,z,l,h??Infinity,!!source,d,r,t)
 }
}

import {fieldTiles} from './field-tile'
import {hash,key,planet,type TerrainData} from './terrain-data'
import {thickness} from './strata'
import {fronts} from './fronts.js'
import {radii} from './globe'

// Simulation seconds, in the same time domain as the world. Only these
// anchors cross the wire. Particle, spread and lighting state stay local.
export type FireImpact={
 id:number,x:number,y:number,z:number,dx:number,dz:number,seed:number
 start:number,end:number,fade:number,arc:boolean,grass:number
 windX:number,windZ:number,rain:number
 kind:'soil'|'rock'|'ice',quenched?:number,flare?:boolean
}
type Surface={
 terrain:()=>TerrainData,cleared:()=>Set<string>
 water:(x:number,z:number)=>number,ice:(x:number,z:number)=>number
 rock:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean
 wind?:()=>number
}
type Point={x:number,y:number,z:number}
const limit=96

export function createImpactStore(surface:Surface,clock=0){
 const records:FireImpact[]=[],tile=fieldTiles(surface.water,surface.opened)
 let now=clock,revision=0,next=1,check=clock,slice=0,legacySeen=new WeakSet<object>()
 function support(x:number,z:number){
  const d=surface.terrain(),i=Math.floor(x/4),j=Math.floor(z/4)
  const u=x/4-i,v=z/4-j,lower=u+v<=1,a=d.vertex(i+1,j),b=d.vertex(i,j+1)
  const c=lower?d.vertex(i,j):d.vertex(i+1,j+1)
  const y=lower?c+(a-c)*u+(b-c)*v:c+(b-c)*(1-u)+(a-c)*(1-v)
  const rock=surface.rock(x,z)
  if(rock>y)return {x,z,y:rock,dx:0,dz:0}
  return {x,z,y,dx:(lower?a-c:c-b)/4,dz:(lower?b-c:c-a)/4}
 }
 function dry(p:Point){
  return !surface.terrain().protected(p.x,p.z)&&!surface.opened(p.x,p.z)&&
   surface.water(p.x,p.z)<=p.y&&surface.ice(p.x,p.z)<=p.y
 }
 // Use exactly the roots and heights drawn by WeedsJS, even on a headless
 // server or outside the camera's stream radius. A probe costs one 8 m tile.
 function tuft(x:number,z:number,r:number){
  const {stems}=tile(Math.floor(x/8),Math.floor(z/8),surface.terrain(),surface.cleared())
  let best,range=r*r
  for(const p of stems){
   if(p.kind!=='lawn'&&p.kind!=='meadow'&&p.kind!=='painterly')continue
   const dist=(x-p.x)**2+(z-p.z)**2
   if(dist<range&&dry(p)){best=p;range=dist}
  }
  return best
 }
 function add(p:Point&{dx:number,dz:number},kind:FireImpact['kind'],grass=0,arc=false,age?:number){
  const {x,y,z,dx,dz}=p,start=now-(age??0),end=start+(kind!=='soil'?0:arc?9:3)
  const fade=kind==='ice'?start+1:age===undefined?end+90:start+160
  if(fade<=now)return
  const index=records.findIndex(b=>(b.kind==='ice')===(kind==='ice')&&
   (b.x-x)**2+(b.z-z)**2<(arc||b.arc?2.5:1.6)**2)
  if(index!==-1){
   const b=records[index]
   // A volley can lower the floor beneath a still burning impact. Keep
   // the ignition time and seed so refreshes never replay the attack.
   if(b.quenched===undefined&&(b.end>now||kind===b.kind&&now-b.start<.35)){
    if(age!==undefined)return
    const later=b.end>now?Math.max(b.end,now+(arc?9:3)):b.end
    Object.assign(b,{x,y,z,dx,dz,end:later,fade:kind==='ice'?b.fade:Math.max(b.fade,later+90),arc:b.arc||arc,
     grass:Math.max(b.grass,grass),kind:later>now?'soil':kind})
    revision++
    return
   }
   records.splice(index,1)
  }
  if(records.length>=limit){
   // Spend old marks before active flames.
   const oldest=records.findIndex(b=>b.end<=now)
   records.splice(Math.max(0,oldest),1)
  }
  const world=surface.terrain().seed,id=next++*8+planet(world)
  const seed=Math.floor(hash(Math.round(x*16),Math.round(z*16),world^id)*2147483647)
  const {flow,rain}=fronts(world,radii[planet(world)],x,z,start,surface.wind?.()??1)
  records.push({id,x,y,z,dx,dz,kind,start,end,fade,grass,arc,seed,flare:age!==undefined||undefined,
   windX:flow.x,windZ:flow.z,rain})
  revision++
 }
 function ice(x:number,y:number,z:number){
  if(Number.isFinite(y)&&!surface.terrain().protected(x,z))add({x,y,z,dx:0,dz:0},'ice')
 }
 function prepare({x,y,z}:Point,radius:number,arc=false){
  const d=surface.terrain(),p=support(x,z),lid=surface.ice(x,z)
  if(lid>p.y&&y>=lid-.5){ice(x,lid,z);return}
  if(Math.abs(y-p.y)>.5||!dry(p))return
  const id=planet(d.seed)
  const rock=surface.rock(x,z)>=p.y||id===4||d.raw(x,z)-p.y>2.3*thickness(d.seed,x,z)
  const grass=rock?0:tuft(x,z,1.9)?.size??0
  // Follow the real outermost changed vertices, not the projectile's
  // nominal radius. Only the primary chart contributes, never seam copies.
  const angle=hash(Math.floor(x),Math.floor(z),d.seed)*Math.PI*2
  const edges=Array.from({length:radius>=12?3:0},(_,i)=>{
   const a=angle+i*Math.PI*2/3
   return {u:Math.cos(a),v:Math.sin(a),x,z,reach:0}
  })
  return {
   changed:edges.length?(a:number,b:number)=>{
    for(const e of edges){
     const reach=(a-x)*e.u+(b-z)*e.v
     if(reach>e.reach){e.reach=reach;e.x=a;e.z=b}
    }
   }:undefined,
   finish(){
    const floor=support(x,z)
    if(dry(floor))add(floor,rock?'rock':'soil',edges.some(e=>e.reach>0)?0:grass,arc)
    for(const e of edges){
     if(e.reach<8)continue
     const root=tuft(e.x+e.u*5,e.z+e.v*5,3.5)
     if(root&&Math.hypot(root.x-e.x,root.z-e.z)<=7)add(root,'soil',root.size)
    }
   }
  }
 }
 function step(time:number){
  if(time<now)check=time
  now=time
  const sample=now>=check
  if(sample){check=now+.1;slice=(slice+1)%10}
  for(let i=records.length-1;i>=0;i--){
   const b=records[i]
   if(now>=b.fade){records.splice(i,1);revision++;continue}
   if(!sample||b.kind==='ice'||b.quenched!==undefined)continue
   // Recheck spent marks in batches, so later digging cannot leave soot
   // hanging in the air. Only burning patches need prompt flood detection.
   if(b.end<=now&&i%10!==slice)continue
   const {x,z}=b
   if(b.end>now&&(surface.water(x,z)>b.y||surface.ice(x,z)>b.y)){
    b.quenched=b.end=now;b.fade=now+1;revision++
   }else if(surface.opened(x,z)||Math.abs(support(x,z).y-b.y)>.2){
    records.splice(i,1);revision++
   }else if(b.grass&&surface.cleared().has(key(Math.floor(x/4),Math.floor(z/4)))){
    b.grass=0;revision++
   }
  }
 }
 return {records,get now(){return now},get revision(){return revision},step,prepare,ice,
  arc(x:number,y:number,z:number){prepare({x,y,z},0,true)?.finish()},
  // A dormant planet may still receive a previously dropped charge.
  // Transfer only transient anchors. Legacy burns use their own saved ages.
  resume(previous:FireImpact[],time:number){
   for(const b of previous)if(!b.flare&&b.fade>time){
    records.push(b)
    next=Math.max(next,Math.floor(b.id/8)+1)
   }
   check=time;step(time);revision++
  },
  // The existing takeoff mechanic and old saves retain their own timers.
  // Import each once, never restart a flame as the camera moves past it.
  legacy(b:{x:number,z:number,t:number}){
   if(legacySeen.has(b))return
   legacySeen.add(b)
   const p=support(b.x,b.z)
   if(dry(p))add(p,'soil',tuft(b.x,b.z,1.9)?.size??0,true,b.t)
  },
  reset(time=0){records.length=0;legacySeen=new WeakSet();now=check=time;revision++}
 }
}

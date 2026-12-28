import {fronts} from './fronts.js'
import {Swash} from './swash.js'
import {Basalt} from './basalt.js'

const centre=x=>4*Math.floor(x/4)+2
export const cell=(x,z)=>Math.floor(x/4)*200001+Math.floor(z/4)
const neighbours=[[4,0],[-4,0],[0,4],[0,-4]]
const home=(x,z)=>Math.abs(x)<=9216&&Math.abs(z)<=8448
const limit=(v,a)=>Math.min(a,Math.max(-a,v))

// A shelf survey can touch thousands of cells. Keep only the possible
// floes for each 64 m square, in their original order. Always leave the
// final containment test to iceTop. Floes drift between surveys.
function floeBuckets(floes){
 if(!floes||floes.length<16)return
 const blocks=new Map(),empty=[]
 for(const f of floes){
  const [x,z,r]=f
  if(!(r>=0&&r<=64&&Math.abs(x)<=300000&&Math.abs(z)<=300000))return
  for(let i=Math.floor((x-r)/64);i<=Math.floor((x+r)/64);i++)
   for(let j=Math.floor((z-r)/64);j<=Math.floor((z+r)/64);j++){
    const k=i*200001+j
    let list=blocks.get(k)
    if(!list)blocks.set(k,list=[])
    list.push(f)
   }
 }
 return (x,z)=>blocks.get(Math.floor(x/64)*200001+Math.floor(z/64))??empty
}

export function validFluids(v){
 if(!v||v.version!==1||!Number.isSafeInteger(v.tick)||v.tick<0||
   ![v.remainder,v.input,v.output,v.precipitation,v.injected,v.mined].every(x=>Number.isFinite(x)&&x>=0)||
   v.remainder>=.101||!Array.isArray(v.water)||!Array.isArray(v.lava)||
   v.water.length+v.lava.length>2000000)return false
 const ids=new Set()
 for(const row of v.water){
  if(!Array.isArray(row)||row.length!==15||!row.every(Number.isFinite))return false
  const [x,z,bed,h,pack,wet,foam,u,w,lid,sea]=row,k=cell(x,z)
  if(x!==centre(x)||z!==centre(z)||Math.max(Math.abs(x),Math.abs(z))>300000||
    Math.abs(bed)>10000||h<0||h>10000||pack<0||pack>10||wet<0||wet>1||
    foam<0||foam>2||Math.abs(u)>1000||Math.abs(w)>1000||row.slice(11).some(v=>Math.abs(v)>1000)||![0,1].includes(lid)||![0,1].includes(sea)||ids.has(k))return false
  ids.add(k)
 }
 const spans=new Map()
 for(const row of v.lava){
  if(!Array.isArray(row)||row.length!==8||!row.every((x,i)=>Number.isFinite(x)||i===3&&x===null))return false
  const [x,z,low,high,source,d,r,t]=row,k=cell(x,z),top=high??Infinity
  if(x!==centre(x)||z!==centre(z)||Math.max(Math.abs(x),Math.abs(z))>300000||low< -10000||low>=16||
    top<=low||top>10000&&top!==Infinity||d+r>Math.min(16,top)-low+1e-6||!([0,1].includes(source))||d<0||r<0||d+r>10000||t<0||t>1)return false
  const prior=spans.get(k)??[]
  if(prior.some(([a,b])=>low<b&&top>a))return false
  prior.push([low,top]);spans.set(k,prior)
 }
 return true
}

export function offshoreDrift(id){
 return id===2?{u:.26,v:.15}:{u:.15,v:-.18}
}

// Commit the live face and both checkpoint directions in one traversal.
function writeFaces(edges,speeds){
 for(let i=0;i<edges.length;i++){
  const e=edges[i],speed=speeds[i]
  e.speed=speed
  if(e.east){e.a.e=speed;e.b.west=speed}
  else if(e.pole){
   if(e.a.z>0){e.a.s=speed;e.b.s=-speed}
   else{e.b.north=speed;e.a.north=-speed}
  }else{e.a.s=speed;e.b.north=speed}
 }
}

// Mirrored northern faces store the signed speed on the owner's north
// side. Re-read the saved directions even when the link itself survives.
function faceSpeed(owner,a,east,pole){
 return (a.sea||pole&&owner.z<0?(east?owner.west:owner.north):(east?a.e:a.s))??0
}

// One finite store per exposed 4 m square. Only a neighbour outside the
// edited catchment with a naturally submerged bed can supply the ocean.
export class PlanetFluids {
 constructor(land,id,radius){
  this.land=land;this.id=id;this.radius=radius
  this.half=Math.round(Math.PI*radius/4)*4;this.pole=Math.round(this.half/8)*4
  this.rock=new Basalt(land);this.flowing=false;this.lidsChanged=0
  this.water=new Map();this.restored=0;this.tick=0;this.remainder=0;this.revision=0
  this.input=0;this.output=0;this.precipitation=0
  this.lid=(x,z)=>-Infinity;this.shelter=(x,y,z)=>false
  this.obstructed=(x,z,y,top)=>false;this.wall=(a,b)=>false;this.wallKey=()=>undefined
  this.occupied=(x,z,y,top)=>this.obstructed(x,z,y,top)
  this.shore=(x,z,t)=>0
  this.solver=new Swash(writeFaces)
  this.edges=[];this.all=[];this.dirty=false;this.climate=new Map();this.interval=-1
 }
 owns(x,z){return this.id===6||this.id===2||this.id===0&&!home(x,z)}
 // Canonicalise tile centres, including mirrored charts streamed across
 // a pole. Round the half-circuit once so opposite faces share an id.
 wrap(x,z){
  const pole=this.pole,span=this.half
  if(Math.abs(z)>pole){
   z=Math.sign(z)*(pole*2-Math.abs(z))
   x+=span
  }
  if(Math.abs(x)>span)x-=Math.sign(x)*2*span
  return [x,z]
 }
 lookup(x,z){
  if(Math.abs(x)>this.half||Math.abs(z)>this.pole)return this.water.get(cell(...this.wrap(x,z)))
  return this.water.get(cell(x,z))
 }
 level(x,z){
  const c=this.lookup(x,z)
  if(!c||c.sea||c.lid)return .6
  return c.h>1e-7?c.bed+c.h:-10000
 }
 current(x,z){
  const c=this.lookup(x,z)
  return !c||c.sea?offshoreDrift(this.id):{u:limit(c.u,3),v:limit(c.v,3)}
 }
 ensure(x,z,legacy=false){
  const prior=this.lookup(x,z)
  if(prior)return prior
  const wrapped=this.wrap(centre(x),centre(z))
  x=wrapped[0];z=wrapped[1]
  const floor=this.land.height(x,z),natural=this.land.raw(x,z)
  const ice=this.id===2?this.lid(x,z):-Infinity
  const lid=ice>floor&&natural<.6,bed=lid?ice:floor
  const h=lid?0:Math.max(0,.6-(legacy?bed:natural))
  // Use the same field order for new, restored and open-sea cells so
  // the solver can gather mixed shores with one object layout. Swash
  // assigns index on each gather. It is never part of a checkpoint.
  const c={x,z,bed,h,pack:0,wet:h?1:0,foam:0,e:0,s:0,lid,sea:false,north:0,west:0,u:0,v:0,index:-1}
  this.water.set(cell(x,z),c);this.dirty=true
  return c
 }
 patch(x,z,r,legacy=false){
  this.banks?.clear()
  for(let a=centre(x-r);a<=x+r+2;a+=4)for(let b=centre(z-r);b<=z+r+2;b+=4){
   if(Math.hypot(a-x,b-z)>r+3)continue
   if(this.id===4){
    this.rock.open(a,b,this.land.height(a,b),Infinity)
   }else if(this.owns(a,b)){
    const c=this.ensure(a,b,legacy)
    if(!c.lid)c.bed=this.land.height(c.x,c.z)
   }
  }
  this.flowing=true;this.dirty=true;this.revision++
 }
 // Snowfall is integrated at fixed seconds. Do not count visible particles.
 // Seed newly reached ground from recent local storms, independent of
 // render distance. Once tracked, only measured deposition and thaw apply.
 background(x,z,time){
  const interval=Math.floor(time/6)
  if(this.interval!==interval){this.interval=interval;this.climate.clear()}
  const a=Math.floor(x/128)*128+64,b=Math.floor(z/128)*128+64,id=cell(a,b)
  if(this.climate.has(id))return this.climate.get(id)
  let depth=0
  for(let i=Math.max(1,interval-19);i<=interval;i++){
   const s=fronts(this.land.seed,this.radius,a,b,6*i,1,true)
   depth=Math.max(0,depth+6*(s.snow*.00052-(s.snow<.025&&s.cloud<.68?.00014:0)))
  }
  this.climate.set(id,depth)
  return depth
 }
 observe(x,z,time=0){
  if(this.id!==2&&this.id!==6)return
  for(let i=centre(x)-32;i<=x+32;i+=4)for(let j=centre(z)-32;j<=z+32;j+=4){
   if(this.lookup(i,j))continue
   const y=this.land.height(i,j)
   if(this.id===6){
    if(y> -1.8&&y<2)this.ensure(i,j)
   }else if(y>.6||this.lid(i,j)>.6){
    const initial=this.background(i,j,time)
    if(!initial&&time<1)continue
    const c=this.ensure(i,j)
    if(!this.shelter(i,c.bed,j)){
     c.pack=initial
     this.precipitation+=16*c.pack
    }
   }
  }
 }
 // A tenth of a metre of fresh powder has 10 mm of water equivalent.
 snowDepth(x,z,time=0){return 10*(this.lookup(x,z)?.pack??(time?this.background(x,z,time):0))}
 cover(x,z,time=0){return Math.min(1,this.snowDepth(x,z,time)/.12)}
 grip(x,y,z){
  const c=this.lookup(x,z)
  if(!c||!c.pack||Math.abs(y-c.bed)>1.4)return 1
  return 1-.47*this.cover(x,z)
 }
 weather(time,hour,wind=1){
  const bands=new Map(),sun=Math.max(0,Math.sin((hour-6)*Math.PI/12))
  const near=floeBuckets(this.floes?.())
  for(const c of this.water.values()){
   const {x,z}=c
   if(c.sea)continue
   const top=c.lid?this.lid(x,z,near?.(x,z)):-Infinity
   if(c.lid&&!(top>.6)){
    this.output+=(c.pack+c.h)*16;c.pack=c.h=0;c.bed=this.land.height(x,z);c.lid=false
    if(c.bed<.6){c.h=.6-c.bed;this.input+=c.h*16}
    this.dirty=true;this.lidsChanged++
   }
   if(!c.lid&&c.bed<=.6&&c.h>.02){this.thaw(c,c.pack);continue}
   const a=Math.floor(x/64)*64+32,b=Math.floor(z/64)*64+32,key=cell(a,b)
   let air=bands.get(key)
   if(!air){air=fronts(this.land.seed,this.radius,a,b,time,wind,true);bands.set(key,air)}
   const exposed=!this.shelter(x,c.bed,z)
   const snow=exposed?Math.min(.12-c.pack,air.snow*.00052):0
   if(snow>0){c.pack+=snow;this.precipitation+=16*snow}
   if(air.snow<.025&&air.cloud<.68&&c.pack>0)this.thaw(c,.000035+.00017*sun)
  }
 }
 thaw(c,amount){
  const q=Math.min(c.pack,amount)
  if(!q)return
  c.pack-=q;c.h+=q;this.flowing=true
 }
 exchange(x,z,request,head){
  if(!this.owns(x,z))return 0
  const c=this.ensure(centre(x),centre(z))
  if(c.lid)return 0
  let q=Math.min(request,16*c.h)
  if(head!==undefined){
   const room=16*(c.bed+c.h-head)
   q=q<0?Math.max(q,Math.min(0,room)):Math.min(q,Math.max(0,room))
  }
  c.h=Math.max(0,c.h-q/16);this.flowing=true
  return q
 }
 // A hull or impact displaces an equal volume into adjoining wet cells.
 disturb(x,z,power){
  if(!this.owns(x,z))return
  const a=this.lookup(x,z)
  if(!a||a.h<=0||a.lid)return
  const targets=neighbours.map(([u,v])=>this.lookup(a.x+u,a.z+v)).filter(b=>b&&b.h>0&&!b.lid&&!this.wall(a,b))
  if(!targets.length)return
  const delta=Math.min(a.h*.25,Math.abs(power)*.04)
  this.revision++;this.flowing=true
  a.h-=delta
  for(const b of targets){b.h+=delta/targets.length;b.foam=Math.min(1,b.foam+delta)}
 }
 // Only the dedicated Frostfall owner can invalidate all terrain reads.
 // Never cache tide, floes or ice cover alongside the fixed bank.
 bank(x,z,k){
  if(!this.banks)return {bed:this.land.height(x,z)}
  let entry=this.banks.get(k)
  if(!entry){
   entry={bed:this.land.height(x,z)}
   if(this.banks.size<65536)this.banks.set(k,entry)
  }
  return entry
 }
 connect(){
  const prior=this.all,edges=this.edges,boundary=this.boundary,starts=this.starts
  const count=this.water.size
  this.all=[...this.water.values()]
  // Growth appends cells. An interior square already has four tracked
  // neighbours, so neither its links nor their order can change. Check
  // the full prefix before reuse in case a restore replaced the store.
  let retained=starts?starts.length-1:0
  if(retained>count)retained=0
  for(let i=0;i<retained;i++)if(prior[i]!==this.all[i]){retained=0;break}
  this.starts=new Int32Array(count+1)
  this.edges=[];this.boundary=[]
  const sea=new Map(),near=floeBuckets(this.floes?.())
  let outer=0
  for(let i=0;i<count;i++){
   const c=this.all[i]
   this.starts[i]=this.edges.length
   if(i<retained){
    if(boundary[outer]!==c){
     for(let j=starts[i];j<starts[i+1];j++){
      const e=edges[j]
      e.speed=faceSpeed(c,e.a,e.east,e.pole)
      this.edges.push(e)
     }
     continue
    }
    outer++
   }
   this.connectBoundary(c,sea,near)
  }
  this.starts[count]=this.edges.length
  this.dirty=false
 }
 connectBoundary(c,sea,near){
  for(const [dx,dz] of neighbours){
   const pole=Math.abs(c.z+dz)>this.pole
   const [x,z]=this.wrap(c.x+dx,c.z+dz)
   const k=cell(x,z)
   let b=this.water.get(k)
   if(!b){
    // Only an untracked neighbour can start a new patch. Keep the
    // original traversal order even when several faces are exposed.
    if(this.boundary.at(-1)!==c)this.boundary.push(c)
    b=sea.get(k)
    if(!b){
     const bank=this.bank(x,z,k),bed=bank.bed
     if(bed>=.6||(bank.raw??=this.land.raw(x,z))>=.6||this.id===2&&this.lid(x,z,near?.(x,z))>.6)continue
     b={x,z,bed,h:.6-bed,pack:0,wet:1,foam:0,e:0,s:0,lid:false,sea:true,north:0,west:0,u:0,v:0,index:-1}
     sea.set(k,b);this.all.push(b)
    }
   }else if(pole?x<c.x:dx+dz<0)continue
   const east=dx!==0,sign=dx+dz>0
   const a=sign?c:b
   this.edges.push({a,b:sign?b:c,east,pole,speed:faceSpeed(c,a,east,pole),axis:undefined})
  }
 }
 step(dt,time,hour,wind=1){
  if(!this.water.size&&!this.rock.layers.length)return
  this.remainder+=dt
  while(this.remainder>=.1-1e-9){
   this.remainder=Math.max(0,this.remainder-.1);this.tick++
   this.rock.step(.1,this.obstructed,this.wall,this.occupied)
   if(!this.water.size)continue
   const now=time-this.remainder
   if(this.id===2&&this.tick%10===0)this.weather(now,hour,wind)
   if(this.id===2&&this.tick%10!==0&&!this.flowing&&!this.dirty)continue
   if(this.dirty)this.connect()
   // Leave dry snowfields without solver buffers. Once allocated, sample
   // the tide and choose substeps in the solver's single gather pass.
   const level=c=>Math.max(0,.6+this.shore(c.x,c.z,now)-c.bed)
   const ready=this.all.length<=this.solver.capacity&&this.edges.length<=this.solver.capacity*2
   let max=0
   if(ready)max=this.solver.gather(this.all,level)
   else for(const c of this.all){
    if(c.sea)c.h=level(c)
    max=Math.max(max,c.h)
   }
   this.flowing=max>0
   if(!this.flowing){this.revision++;continue}
   const n=Math.max(1,Math.ceil(.1*(Math.sqrt(9.81*max)+6)/1.5))
   this.solver.step(this.all,this.edges,.1/n,4,.92,this.wall,n,this,this.wallKey(),ready)
   if(this.tick%5===0)this.spread()
   this.revision++
  }
 }
 spread(){
  const next=[]
  for(const c of this.boundary){
   if(c.h<.001)continue
   // A new patch needs a bed at or above sea level and below this
   // head. Skip submerged banks without caching terrain across edits.
   const head=c.bed+c.h-.0001
   if(head<=.6)continue
   for(const [dx,dz] of neighbours){
    const x=c.x+dx,z=c.z+dz
    if(this.lookup(x,z)||!this.owns(x,z))continue
    const bed=this.banks?this.bank(x,z,cell(x,z)).bed:this.land.height(x,z)
    if(bed>=.6&&bed<head)next.push([x,z])
   }
  }
  for(const [x,z] of next)this.ensure(x,z)
 }
 save(near=undefined){
  if(!this.water.size&&!this.rock.layers.length)return undefined
  const water=[]
  for(const c of this.water.values())if(!near||near(c))
   water.push([c.x,c.z,c.bed,c.h,c.pack,c.wet,c.foam,c.e,c.s,+c.lid,+c.sea,c.north,c.west,c.u,c.v])
  return {version:1,tick:this.tick,remainder:this.remainder,input:this.input,output:this.output,
   precipitation:this.precipitation,injected:this.rock.injected,mined:this.rock.mined,
   water,lava:this.rock.rows(near)}
 }
 restore(v){
  if(!v)return
  if(!validFluids(v))throw Error('Invalid planetary fluid record')
  this.banks?.clear()
  this.tick=v.tick;this.remainder=v.remainder;this.input=v.input;this.output=v.output
  this.precipitation=v.precipitation;this.rock.injected=v.injected;this.rock.mined=v.mined
  this.rock.restore(v.lava,this.id===4)
  if(this.id===2&&v.water.some(r=>!!r[9]!==!!this.lookup(r[0],r[1])?.lid))this.lidsChanged++
  this.water.clear();this.restored++
  for(const [x,z,bed,h,pack,wet,foam,e,s,lid,sea,north,west,u,vz] of v.water)
   this.water.set(cell(x,z),{x,z,bed,h,pack,wet,foam,e,s,lid:!!lid,sea:!!sea,north,west,u,v:vz,index:-1})
  this.flowing=true;this.dirty=true;this.revision++
 }
}

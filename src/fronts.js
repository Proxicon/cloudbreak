import {formation} from './storm-structure.js'
import {leaderTime,strokeAt} from '../vendor/allweatherjs/weather/lightning.js'
import {createStormFront} from '../vendor/allweatherjs/storm-front.js'

// Authoritative time in seconds. A cell's identity does not depend on the
// observer, streaming order, sun dial, graphics settings or active preset.
// Keep the same exact contact coordinates as the observer moves within a wrap.
const nearest=(v,x,n)=>v-n*Math.floor((v-x)/n+.5)
const clamp=x=>Math.min(1,Math.max(0,x))
function ramp(x){const u=clamp(x);return u*u*(3-2*u)}
function random(seed){
 let n=Math.imul(seed^(seed>>>16),0x7feb352d)
 n=Math.imul(n^(n>>>15),0x846ca68b)
 return ((n^(n>>>16))>>>0)/4294967296
}
const cache=new Map()
function cell(seed,i,j,t){
 const s=seed^Math.imul(i,238993)^Math.imul(j,708239)
 const period=685+random(s^988)*125
 const offset=(!i&&!j?.19:random(s^887))*period
 const epoch=Math.floor((t+offset)/period)
 const key=seed+'/'+i+'/'+j+'/'+epoch
 let v=cache.get(key)
 if(!v){
  const k=s^Math.imul(epoch,78463)
  const duration=Math.min(period-15,360+360*random(k^3917))
  const front=createStormFront({seed:k,direction:360*random(k^314),duration,span:4900+2000*random(k^46)})
  // Intermediate strikes travel with the mature core. Generate positions
  // once per cell, so late joiners get the same channel and acoustic delay.
  const events=[...front.events]
  for(let n=0;n<3;n++){
   const t=duration*(.37+.067*n+.028*random(k^n^9844)),p=front.sample(t)
   const along=(p.phase-15.6)*front.span/30
   const side=(random(k^n^4341)-.5)*front.span*.31
   events.push({time:t,x:along*p.axisX-side*p.axisZ,z:along*p.axisZ+side*p.axisX,strength:.62+.34*random(k^n^569)})
  }
  v={front,events,seed:k,r:front.span*(.24+.15*random(k^74)),start:epoch*period-offset,key,x:(random(k^78)-.5)*1800,z:(random(k^22)-.5)*1800}
  if(cache.size>=144)cache.delete(cache.keys().next().value)
  cache.set(key,v)
 }
 return v
}

// Whole-planet view, normally evaluated in a weather worker. Sample
// each moving core at its centre instead of carrying an observer's rain
// strength around the world. The local forecast still owns precipitation.
export function* planetFrontRows(seed,radius,time){
 const circ=2*Math.PI*radius,rows=Math.round(circ/4/5260),span=circ/4/rows
 const result=[]
 for(let j=-rows;j<=rows;j++){
   const scale=Math.max(.001,Math.cos(j*span/radius)),count=Math.max(1,Math.round(circ*scale/5380))
   for(let i=0;i<count;i++){
     const v=cell(seed,i,j,time),age=time-v.start
     if(age<0||age>v.front.duration)continue
     const p=v.front.sample(age),distance=(p.phase-15.6)*v.front.span/30
     const dx=distance*p.axisX,dz=distance*p.axisZ
     const q=v.front.sample(age,dx,dz)
     if(q.weight<=.001)continue
     result.push({x:i*circ/count+v.x+dx/scale,z:j*span+v.z+dz,r:v.r,
       strength:q.weight*(.35+.65*q.storm),scale,shape:formation(q,v.seed),key:v.key})
   }
   yield
 }
 return result
}

export function planetFronts(seed,radius,time){
 const rows=planetFrontRows(seed,radius,time)
 let step
 do{step=rows.next()}while(!step.done)
 return step.value
}

export function fronts(seed,radius,x,z,time,wind=1,wide=false){
 const id=seed<0?-seed%10:0
 if(id===7)return {near:[],flow:{x:0,z:0,gust:0},cloud:0,rain:0,snow:0,dust:0,wetness:0,strike:null,thunder:[]}
 const circ=2*Math.PI*radius,rows=Math.round(circ/4/5260),span=circ/4/rows
 const row=Math.round(z/span),near=[],reach=wide?3:1
 const wet=id===0||id===3||id===5||id===6
 let rain=0,gust=0,wetness=0,cloud=0,wx=0,wz=0,strike=null
 const thunder=[]
 const direction=seed*.163+time*.002
 for(let j=Math.max(-rows,row-reach);j<=Math.min(rows,row+reach);j++){
  const scale=Math.max(.001,Math.cos(j*span/radius)),count=Math.max(1,Math.round(circ*scale/5380))
  const col=Math.round(x/circ*count),n=Math.min(count,reach*2+1)
  for(let a=0;a<n;a++){
   const i=(col+a-(n>>1)+count)%count
   const v=cell(seed,i,j,time),age=time-v.start,front=v.front
   if(age<0||age>front.duration)continue
   const ox=nearest(i*circ/count,x,circ)+v.x,oz=j*span+v.z
   const p=front.sample(age,(x-ox)*scale,z-oz)
   const travel=(p.phase-15.6)*front.span/30
   const cx=ox+travel*p.axisX/scale,cz=oz+travel*p.axisZ
   const d=Math.hypot((cx-x)*scale,cz-z)
   const intensity=p.weight*(.35+.65*p.storm)
   const r=v.r
   const coverage=intensity*ramp((r-d)/(.45*r))
   // The core rains even when seen from the dry side. Never use the
   // observer's rain value for an entire storm in the horizon view.
   const rate=intensity*p.band*p.storm
   const local=rate*ramp((.82-d/r)/.4)
   if(d<(wide?14400:9000))near.push({x:cx,z:cz,r,strength:intensity,rate,d,scale,key:v.key,...(wide?{shape:formation(p,v.seed)}:{})})
   cloud=Math.max(cloud,coverage)
   rain=Math.max(rain,local)
   const trail=Math.hypot((cx-x)*scale-840*p.axisX,cz-z-840*p.axisZ)
   wetness=Math.max(wetness,local,ramp((r-trail)/(.6*r))*p.storm)
   if(coverage>0){
    gust=Math.max(gust,p.gust*coverage)
    wx+=coverage*p.windX*.085;wz+=coverage*p.windZ*.085
   }
   if(wet&&d<5600)for(const [index,event] of v.events.entries()){
    const ex=ox+event.x/scale,ez=oz+event.z
    const distance=Math.hypot((ex-x)*scale,ez-z)
    const elapsed=age-event.time
    if(distance>=3400||elapsed< -leaderTime||elapsed>=11)continue
    const hit={id:v.key+'/'+index,x:ex,z:ez,age:elapsed,distance}
    // Old thunder may still be travelling when another channel starts.
    if(elapsed>=0)thunder.push(hit)
    if(elapsed>=2.4||strike&&strike.distance<=distance)continue
    const pulse=strokeAt(elapsed,event.strength,index,{})
    const lean=90+120*random(v.seed^index^726)
    strike={...hit,...pulse,seed:v.seed,index,
     cloudX:ex+lean*p.axisZ,cloudZ:ez-lean*p.axisX}
   }
  }
 }
 near.sort((a,b)=>a.d-b.d)
 const flow={x:(Math.cos(direction)+wx)*wind,z:(Math.sin(direction)+wz)*wind,gust:gust*wind}
 return {near:wide?near:near.slice(0,4),flow,cloud,rain:wet?rain:0,snow:id===2?rain:0,dust:id===1||id===4?rain:0,wetness:wet?wetness:0,strike,thunder}
}

// Crosswind only during manual flight. Ease to zero before touchdown or
// climbing out of the atmosphere. No changes to vertical clearance or aim.
export function drift(seed,radius,x,z,time,wind,clearance,altitude){
 if(clearance<8||altitude>880||wind===0)return {x:0,z:0}
 const {flow,cloud}=fronts(seed,radius,x,z,time,wind)
 const weight=ramp((clearance-8)/27)*ramp((880-altitude)/530)*cloud
 const gain=weight*(.46+.32*flow.gust+.17*Math.sin(time*2.2))
 return {x:Math.max(-1.7,Math.min(1.7,flow.x*gain)),z:Math.max(-1.7,Math.min(1.7,flow.z*gain))}
}

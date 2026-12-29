import {clamp,damZ,damX,riverX,lakeWidth,shore,smooth} from './terrain-data'
import type {createWorld} from './world'
type Ground=ReturnType<ReturnType<typeof createWorld>['snapshot']>
type Point=[number,number,number]
type Memory={ground:Ground,visited:number[],pads:Point[],sites:Point[],damage:Record<string,number>,hour:number}
export const fleetNames=['Anchor • cutter','Bubble • submarine','Sol • base mech','Nova • deck mech']
export const dives=[[42,306],[82,853],[-42,1710]]
export function newSea(){
 return {version:1,generator:6,water:2, views:0,pilot:-1, cockpit:false,afloat:false, journal:[] as number[],mode:0,
  bootSurface:undefined as {id:string,x:number,y:number,z:number,spin?:number,up?:boolean,centre?:{x:number,y:number,z:number}}|undefined,
  craft:[-2,0,0,-2].map((place,i)=>({place,x:i===1?riverX(-2750):65,z:i===1?-2750:58,y:i===1?22:0,yaw:i===1?Math.PI:0})),
  atvs:[0,0,0,0,0,0], worlds:{} as Record<number,Memory>,
  burns:[] as {place:number,x:number,z:number,t:number,origin:number[]}[],
  hydro:{breachWidth:undefined as number|undefined,streams:undefined as import('./headwaters').Streams|undefined,spill:0,gate:0,repair:0,gateTime:0,ticks:0,acc:0,stored:18e6,entered:0,exited:0,pump:-1,wave:Array<number>(50).fill(0),
    lock:{phase:0,sign:1,height:22,pilot:-1,elapsed:0,fromX:0,fromZ:0}}
 }
}
export type Sea=ReturnType<typeof newSea>
export type Dam=Sea['hydro']
export const reservoir=(d:Dam)=>4+d.stored/1e6
export const reach=(z:number)=>clamp(Math.floor((z-damZ)/128),0,49)
function delivery(d:Dam,arrival:number){
 const inflow=Math.min(18e6-d.stored,arrival)
 d.spill=(d.spill??0)+Math.max(0,arrival-inflow)
 d.entered+=inflow;d.stored+=inflow
}
// Controls use the game clock. Route the actual spring arrival and the
// resulting release together, even when the solver publishes a batch.
export function advanceGate(d:Dam){
 d.repair=Math.max(0,d.repair-.1)
 if(d.gateTime>0&&(d.gateTime-=.1)<=0)d.gate=0
 return d.repair>12?63500*clamp((d.breachWidth??104)/104,.04,2):d.gate*4750
}
export function routeWave(d:Dam,rate:number,arrival?:number){
  d.ticks++
  if(arrival!==undefined)delivery(d,arrival)
  const release=Math.min(d.stored,rate*Math.sqrt(d.stored/18e6))
  d.stored-=release;d.wave[0]+=release
  for(let i=d.wave.length-1;i>=0;i--){
   const exit=d.wave[i]*.115
   d.wave[i]-=exit
   if(i===49)d.exited+=exit
   else d.wave[i+1]+=exit
   if(d.pump>=0&&Math.abs(i-d.pump)<3){
    const remove=Math.min(42000,d.wave[i])
    d.wave[i]-=remove;d.exited+=remove
   }
  }
  if(d.pump>=0&&d.wave[d.pump]<100)d.pump=-1
}
export function route(d:Dam,dt:number,feed?:()=>number){
 d.acc+=dt
 while(d.acc>=.1-1e-10){
  d.acc-=.1
  routeWave(d,advanceGate(d),feed?.())
 }
}
export function wave(d:Dam,z:number){
 const i=reach(z),u=clamp((z-damZ)/128-i,0,1)
 return ((1-u)*d.wave[i]+u*(d.wave[i+1]||0))/25000
}
export function lake(d:Dam,z:number){
 return .6+(reservoir(d)-.6)*smooth(-4890,-4470,z)
}
export function level(d:Dam,place:number,x:number,z:number,baseline:number,site?:{distance:number,coast:number,width:number}){
 if(place)return place===6||place===2?.6:-1000
 const a=site?.distance??Math.abs(x-riverX(z))
 if(z>=(site?.coast??shore(x))-26)return .6
 if(Math.abs(x-damX)<13&&Math.abs(z-damZ)<32)return d.lock.height
 if(z<=damZ&&z>=-4890&&a<(site?.width??lakeWidth(z))+32)return lake(d,z)
 if(z>=damZ&&z<damZ+130&&a<110)baseline=Math.max(.6,baseline)
 if(z>=damZ&&z<4250){
  const crest=wave(d,z)
  if(crest>.008&&a<30+Math.min(1000,crest*115))return Math.max(.6+crest,baseline)
 }
 return baseline
}
export function anchored(s:Sea,k:number){
 return s.craft.some(v=>v.place===k)||s.atvs.includes(k)
}
export function breach(d:Dam,width=104){
 d.breachWidth=d.repair>0?Math.max(width,d.breachWidth??104):width
 if(d.repair>0)return
 d.repair=51;d.gate=0;d.gateTime=0
}

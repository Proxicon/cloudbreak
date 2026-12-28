import {fronts} from './fronts.js'
import {radii} from './globe'
import {planet,riverX,shore,key,hash,damZ,habitatAt,type TerrainData} from './terrain-data'
import type {Prospect} from './prospect'

export type Wash={x:number,z:number,radius:number,depth:number,drift:number[],volume:number}
type Guard=(x:number,z:number,r:number)=>boolean
type Point={x:number,z:number}
const round=(v:number)=>Math.round(v/4)*4
const directions=[[4,0],[-4,0],[0,4],[0,-4],[4,4],[4,-4],[-4,4],[-4,-4]]
export function routeGuard(data:TerrainData,x:number,z:number,r:number){
  if(data.protected(x,z)||data.retained(x,z))return true
  const id=planet(data.seed)
  if(Math.hypot(x,z)<260+r)return true
  if(id===6&&Math.abs(x-42)<185+r)return true
  if(!id&&(Math.abs(x-riverX(z))<25+r||Math.abs(z-shore(x))<r+6||
    Math.abs(z-damZ)<100+r||Math.abs(x-155)<60+r||Math.abs(z-65)<62+r))return true
  return false
}

// Run this from the simulation clock, including previously visited planets.
// Eight candidate reaches are tested per pulse at most. Neither the camera
// nor a worker racing ahead can increase the number of committed changes.
export function rainfall(data:TerrainData,time:number,people:Point[],prospect:Pick<Prospect,'feet'|'safeErosion'>,
  blocked:Guard,rainAt?:(x:number,z:number)=>number):Wash|undefined {
  const g=data.geology,id=planet(data.seed),pulse=Math.floor(time/10)
  if(id===1||id===2||id===4||id===7||pulse<=g.last||g.revision>=8192)return
  const elapsed=g.last<0?0:pulse-g.last
  g.last=pulse
  // A brief reconnect cannot refill the allowance for an entire absence.
  if(people.length){
    if(!g.vacant)g.spent=Math.max(0,g.spent-Math.min(32,elapsed*8))
    g.vacant=false
  }else g.vacant=true
  if(g.vacant&&g.spent>=2048)return
  const sites=g.sites
  if(!sites.length){
    if(!id){
      for(const z of [-1400,-880,-400,600,1112,1660,2300,2820])sites.push([round(riverX(z)+Math.sign(Math.sin(z/310))*64),z])
    }else for(let j=0;j<8;j++)sites.push([round(Math.sin(j*2.4)*1440),round(Math.cos(j*2.4)*1440)])
  }
  for(const person of people){
    const x=round(person.x),z=round(person.z)
    if(!Number.isFinite(x+z)||Math.abs(x)>280000||Math.abs(z)>280000||
      sites.some(([u,v])=>Math.abs(x-u)<96&&Math.abs(z-v)<96))continue
    if(sites.length===24)sites.splice(8,1)
    sites.push([x,z])
  }
  const wet=rainAt??((x,z)=>fronts(data.seed,radii[id],x,z,time,1,true).rain)
  function untouched(x:number,z:number){
    const a=Math.floor(x/128),b=Math.floor(z/128)
    const edit=data.edits[key(a,b)]?.[(z/4-32*b)*32+x/4-a*32]
    return !Number.isFinite(edit)||Math.abs(edit-data.raw(x,z)-(g.wear[key(x,z)]??0)/1024)<.0005
  }
  let raining=false
  for(let n=0;n<Math.min(8,sites.length);n++){
    const [u,v]=sites[(pulse+n)%sites.length]
    const rain=wet(u,v)
    if(rain<.22)continue
    raining=true
    g.dry=0
    if(g.shower>=2048)return
    const feet=prospect.feet(u,v,96)
    const choices=[...feet]
    for(let s=0;s<10;s++)choices.push({x:u+round(104*hash(u+s,v,data.seed)-52),z:v+round(104*hash(v-s,u,data.seed+37)-52)})
    for(const [j,at] of choices.entries()){
      const x=round(at.x),z=round(at.z)
      if(Math.abs(x)>=Math.PI*radii[id]-128||Math.abs(z)>=Math.PI*radii[id]/2-128||
         routeGuard(data,x,z,8)||blocked(x,z,12)||!untouched(x,z))continue
      const a=data.vertex(x/4,z/4)
      if(a<3||a>1000)continue
      const src=key(x,z),left=1536+Math.min(0,g.wear[src]??0)
      if(left<16||!prospect.safeErosion(x,z,5))continue
      let bx=x,bz=z,low=a
      for(const [dx,dz] of directions){
        const h=data.vertex((x+dx)/4,(z+dz)/4)
        if(h>1.45&&h<low){low=h;bx=x+dx;bz=z+dz}
      }
      if(a-low<(j<feet.length?.06:.45)||!untouched(bx,bz)||routeGuard(data,bx,bz,6)||blocked(bx,bz,8))continue
      const target=key(bx,bz)
      // Forest litter and sheltered soil shed less sediment. Use the
      // immutable habitat, never a camera's current plant draw distance.
      const cover=habitatAt(x,z,data.seed,a).shade
      const soil=j<feet.length?1:1-.42*cover
      const amount=Math.min(left,2048-g.shower,Math.floor((a-low)*350),1536-Math.max(0,g.wear[target]??0),
        g.vacant?2048-g.spent:256,Math.floor(256*soil*Math.min(1,wet(x,z))*Math.min(1,(a-low)*.6+.2)))
      if(amount<1)continue
      const from=key(x>>7,z>>7),to=key(bx>>7,bz>>7)
      const added=Number(!data.edits[from])+Number(from!==to&&!data.edits[to])
      if(added&&Object.keys(data.edits).length+added>5000)continue
      // Fixed-point transfer in 1/1024 metres over two 4 x 4 m vertex areas.
      // Publish the accounting only when the caller commits the paired heights.
      return {x,z,radius:12,depth:0,drift:[bx,bz,Math.fround(a-amount/1024),Math.fround(low+amount/1024)],volume:amount/64}
    }
  }
  // A storm ends after three consecutive dry observations. A clock
  // jump or server restart cannot replenish the allowance on its own.
  if(!raining&&g.dry<3&&++g.dry===3)g.shower=0
}
export function settle(data:TerrainData,e:Wash){
  const g=data.geology,a=key(e.x,e.z),b=key(e.drift[0],e.drift[1]),q=Math.round(e.volume*64)
  g.wear[a]=(g.wear[a]??0)-q;g.wear[b]=(g.wear[b]??0)+q
  g.shower+=q
  if(g.vacant)g.spent+=q
  g.revision++
}
export const runoffSound=(e:Wash)=>({
  bank:{x:e.x,y:e.drift[2],z:e.z},bar:{x:e.drift[0],y:e.drift[3],z:e.drift[1]},volume:e.volume
})

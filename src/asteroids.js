// All orbital coordinates are in metres. Store only departures from this seeded layout.
// The first cluster is near the starter ascent, with a clear flight lane above Meridian.
const charts=new Map()
export const lifetime={small:300,medium:600,giant:900,rare:1200}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
export function sequence(seed){
  let x=seed>>>0
  return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}
}
const ore=['ironOre','titaniumOre','nickelOre','crystal','tungstenOre','manganeseOre','cobaltOre']
function chart(planet){
  if(charts.has(planet))return charts.get(planet)
  const rand=sequence(273214+planet*9709),fields=[],rocks=[],index=new Map()
  const circumference=[30,20,35,15,25,40,45][planet]*60*185
  const count=Math.ceil(circumference/14000)
  for(let i=0;i<count;i++){
    const id=planet+'.'+i
    const f={id,planet,x:i?Math.round(((i-.5)/count-.5)*circumference*.92):550,
      z:i?Math.round(Math.sin(i*2.4+planet)*circumference*.155):-3450,
      y:i?25800+Math.floor(rand()*13400):26200,r:1200,rocks:[]}
    if(i&&fields.some(o=>distance(o,f)<8500))f.z+=12000
    fields.push(f)
    for(let j=0;j<31;j++){
      const size=!j?'giant':j%4===0?'medium':'small'
      const r=!j?190+Math.floor(rand()*43):size==='medium'?65+rand()*32:18+rand()*24
      const item=j%10===9?(i%2?'vanadium':'iridium'):j%5===4?'titaniumOre':j%5>=2?'copperOre':j%5===1?'ironOre':ore[planet]
      for(let tries=0;tries<50;tries++){
        const theta=rand()*Math.PI*2,rho=j?310+rand()*710:0
        const b={id:id+'.'+j,field:id,planet,item,size,r,x:f.x+Math.cos(theta)*rho,
          y:f.y+(j?(rand()-.5)*750:0),z:f.z+Math.sin(theta)*rho,seed:Math.floor(rand()*1e8)}
        if(f.rocks.some(o=>distance(o,b)<o.r+b.r+65))continue
        f.rocks.push(b);rocks.push(b);index.set(b.id,b);break
      }
    }
  }
  const map={fields,rocks,index};charts.set(planet,map);return map
}
export const fields=planet=>chart(planet).fields
export const rocks=(planet,state)=>state?.extra?.length?chart(planet).rocks.concat(state.extra.filter(b=>b.planet===planet)):chart(planet).rocks
export const findRock=(planet,id,state)=>chart(planet).index.get(id)??state?.extra?.find(b=>b.planet===planet&&b.id===id)
export const present=(b,state)=>!state?.sites?.[b.id]?.until
export function nearby(planet,at,range,state){
  if(at.y+range<24000&&!state?.extra?.length)return []
  const out=[]
  for(const f of fields(planet))if(distance(f,at)<range+f.r)
    for(const b of f.rocks)if(present(b,state)&&distance(b,at)<=range+b.r*1.2)out.push(b)
  if(state?.extra)for(const b of state.extra)if(b.planet===planet&&present(b,state)&&distance(b,at)<=range+b.r*1.2)out.push(b)
  return out
}
// The giant's slot has an open ramp at +X and a covered chamber inboard.
// Heights and widths are normalized to radius so the visible mesh and footing agree.
export const slot={back:.03,lip:.36,entry:.68,half:.092,bed:.31,roof:.404,top:.45}
export function ramp(u){return slot.bed+(.45-slot.bed)*Math.max(0,Math.min(1,(u-slot.lip)/(slot.entry-slot.lip)))}
export function cap(rho){return rho<=.7?.45:Math.max(.08,.45-(rho-.7)*1.22)}
export function bottom(rho){return -.77*Math.sqrt(Math.max(0,1-rho*rho))-.07}
function surfaces(b,x,z){
  const u=(x-b.x)/b.r,v=(z-b.z)/b.r,rho=Math.hypot(u,v)
  if(rho>1)return []
  if(b.size!=='giant'){
    const h=b.r*.86*Math.sqrt(Math.max(0,1-rho*rho))
    return [b.y-h,b.y+h]
  }
  const y=k=>b.y+k*b.r,lo=y(bottom(rho)),hi=y(cap(rho))
  if(Math.abs(v)>slot.half||u<slot.back||u>=slot.entry)return [lo,hi]
  if(u>=slot.lip)return [lo,y(ramp(u))]
  return [lo,y(slot.bed),y(slot.roof),hi]
}
function column(planet,x,y,z,state,side){
  let best=side>0?-Infinity:Infinity
  if(y<23500&&!state?.extra?.length)return side?best:false
  for(const b of nearby(planet,{x,y,z},700,state)){
    const h=surfaces(b,x,z)
    for(let i=0;i<h.length;i+=2){
      if(!side&&y>=h[i]&&y<=h[i+1])return true
      if(side>0&&y>=h[i+1]-.001)best=Math.max(best,h[i+1])
      if(side<0&&y<=h[i]+.001)best=Math.min(best,h[i])
    }
  }
  return side?best:false
}
export const asteroidFloor=(planet,x,y,z,state)=>Number(column(planet,x,y,z,state,1))
export const asteroidRoof=(planet,x,y,z,state)=>Number(column(planet,x,y,z,state,-1))
export const asteroidSolid=(planet,x,y,z,state)=>Boolean(column(planet,x,y,z,state,0))
export function lerpPoint(a,b,t){return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t}}
export function sphereHit(from,to,b,r,aspect=1){
  const x=from.x-b.x,y=(from.y-b.y)/aspect,z=from.z-b.z
  const dx=to.x-from.x,dy=(to.y-from.y)/aspect,dz=to.z-from.z
  const a=dx*dx+dy*dy+dz*dz,d=x*dx+y*dy+z*dz,c=x*x+y*y+z*z-r*r
  if(c<=0)return [0,1]
  if(!a||d>=0||d*d<a*c)return
  const root=Math.sqrt(d*d-a*c)
  const near=(-d-root)/a
  if(near<=1)return [Math.max(0,near),Math.min(1,(-d+root)/a)]
}
export function asteroidHit(planet,from,to,radius=0,state){
  const len=distance(from,to)
  let first=null
  for(const b of nearby(planet,from,len+radius,state)){
    const giant=b.size==='giant'
    const segment=sphereHit(from,to,b,b.r*(giant?1.15:1)+radius,giant?1:.86)
    if(!segment)continue
    let [t,end]=segment
    if(giant){
      const inside=u=>{
        const a=lerpPoint(from,to,u),dx=a.x-b.x,dz=a.z-b.z,mag=Math.hypot(dx,dz)
        const scale=mag>b.r?(b.r-.0001)/mag:1
        if(mag>b.r+radius)return false
        const bounds=surfaces(b,b.x+dx*scale,b.z+dz*scale)
        for(let i=0;i<bounds.length;i+=2)if(a.y>=bounds[i]-radius&&a.y<=bounds[i+1]+radius)return true
        return false
      }
      const dt=1.5/Math.max(len,1)
      while(t<end&&!inside(t))t=Math.min(t+dt,end)
      if(!inside(t))continue
      let low=Math.max(0,t-dt)
      for(let i=0;i<10;i++){const mid=(low+t)/2;if(inside(mid))t=mid;else low=mid}
    }
    if(!first||t<first.t)first={rock:b,t}
  }
  return first
}
export const newBelt=()=>({version:1,time:0,sites:{},extra:[],serial:0})
const numeric=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max
export function validBelt(s){
  if(s===undefined)return true
  if(!s||s.version!==1||!numeric(s.time,1e12)||!Number.isSafeInteger(s.serial)||s.serial<0||!Array.isArray(s.extra)||s.extra.length>150||
      !s.sites||typeof s.sites!=='object'||Array.isArray(s.sites)||Object.keys(s.sites).length>12000)return false
  const ids=new Set()
  for(const b of s.extra){
    if(!b||!/^test[0-9]+$/.test(b.id)||ids.has(b.id)||!Number.isInteger(b.planet)||!numeric(b.planet,6)||
      ![b.x,b.y,b.z].every(v=>numeric(Math.abs(v),260000))||!['small','medium','giant'].includes(b.size)||
      !numeric(b.r,245)||b.r<5||!Number.isInteger(b.seed)||![...ore,'copperOre','vanadium','iridium'].includes(b.item))return false
    ids.add(b.id)
  }
  return Object.entries(s.sites).every(([id,m])=>{
    const b=ids.has(id)?s.extra.find(x=>x.id===id):/^[0-6]\.\d+\.\d+$/.test(id)&&findRock(+id[0],id)
    return !!b&&!!m&&typeof m==='object'&&Number.isInteger(m.hits)&&numeric(m.hits,99)&&Number.isInteger(m.mask)&&numeric(m.mask,127)&&
      [m.open,m.until,m.rare,m.refill??0].every(v=>numeric(v,1e12))&&(!m.face||[m.face.x,m.face.y,m.face.z].every(Number.isFinite)&&distance(m.face,b)<b.r*1.4)
  })
}

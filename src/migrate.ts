import {upgradeGround} from './geology.js'
import {FLOOR,CX,CZ,pad} from './orbital'
import {TerrainData,riverX,shore,damZ,lakeWidth,track,clamp} from './terrain-data'
import {newSea,level} from './tides'
import type {Playground} from './saves'
type Point=number[]
export function migrate(source:Playground,home:Float32Array){
 const result=legacy(source,home)
 const previous=result.game,away=previous.expedition
 if(!(previous.world as {geology?:unknown}).geology||away?.visit&&!away.visit.geology||
    Object.values(away?.sea?.worlds??{}).some(v=>!v.ground?.geology)){
   // Preserve the read-only source and the backup, including remote records.
   if(previous===source)result.game=structuredClone(previous)
 }
 const g=result.game,e=g.expedition
 // Upgrade the original bed first, including stored away worlds. The old
 // record is still available in the write-once backup for recovery.
 const actors=(id:number)=>{
   const group=(e?.visit?-e.visit.seed%10:0)===id
   const sites:unknown[]=group?[g.player,...e?.pads??[],...e?.sites??[]]:id?[]:[...e?.homePads??[]]
   if(!id)sites.push(...g.building as unknown[])
   if((e?.sky?.shipPlace??0)===id)sites.push(e?.ship)
   if((e?.sky?.fortPlace??0)===id)sites.push(g.fortress)
   if(e?.reserve?.place===id)sites.push(e.reserve.hull)
   for(const [i,v] of (g.vehicles as unknown[]).entries())if((e?.sea?.atvs?.[i]??0)===id)sites.push(v)
   for(const v of [...e?.reserve?.atvs??[],...e?.reserve?.machines??[]])if(v.place===id)sites.push(v)
   for(const v of g.garage?.vehicles??[])if(v.place===id)sites.push(v.body)
   if(g.garage?.pending?.place===id)sites.push(g.garage.pending.site)
   return [...sites,...e?.sea?.craft.filter(c=>c.place===id)??[]]
 }
 upgradeGround(g.world,actors(0))
 if(e?.visit)upgradeGround(e.visit,actors(-e.visit.seed%10))
 if(e?.sea)for(const [k,world] of Object.entries(e.sea.worlds)){
   if(world.ground)upgradeGround(world.ground,[...actors(+k),...world.pads,...world.sites])
 }
 return result
}
function legacy(source:Playground,home:Float32Array){
 // Translate only old orbital attachments. Surface saves keep their metre coordinates.
 if(source.version===6&&source.expedition?.sky&&source.expedition.sky.meridian===undefined){
   source=structuredClone(source)
   const e=source.expedition!,a=e.sky,d=FLOOR-1720
   a.meridian=e.visit?-e.visit.seed%10:0
   if(a.fortBay)(source.fortress as {position:number[]}).position[1]+=d
   if(a.shipBay)e.ship=[...pad]
   else if(a.fortBay&&e.dock>=0)e.ship[1]+=d
   const [x,y,z]=source.player
   if(y>1680&&y<1880&&Math.abs(x-CX)<160&&Math.abs(z-CZ)<460)source.player[1]+=d
   if(a.route==='ship'||a.route==='fort'||a.route==='depart'){
     a.route='';a.leg=0;a.goal=null;a.queued=false
   }
 }
 if(source.version>=5){
   if(source.expedition?.sea?.hydro.streams)return {game:source,report:''}
   const game=structuredClone(source),e=game.expedition!
   const edits=(game.world as {edits:TerrainData['edits']}).edits
   const land=new TerrainData(game.seed,home,{version:0,preserved:[],sites:[],revision:0,wear:{},shower:0,dry:0,spent:0,last:-1,vacant:false})
   // Preserve the original bed around occupied sites, edited vertices and stored water.
   const keep=new Map<number,number>()
   function protect([x,,z]:Point,r:number){
     if(x<540-r||x>2190+r||z< -4260-r||z> -2320+r)return
     for(let i=Math.floor((x-r-16)/4);i<=Math.ceil((x+r+16)/4);i++)
     for(let j=Math.floor((z-r-16)/4);j<=Math.ceil((z+r+16)/4);j++){
       const k=i+4096+(j+4096)*8192
       const t=clamp((r+16-Math.hypot(i*4-x,j*4-z))/16,0,1)
       if(t>(keep.get(k)??0))keep.set(k,t)
     }
   }
   for(const [name,tile] of Object.entries(edits)){
     const [cx,cz]=name.split(',').map(Number)
     tile.forEach((y,j)=>{if(Number.isFinite(y))protect([cx*128+j%32*4,y,cz*128+Math.floor(j/32)*4],8)})
   }
   const wet=(game.world as {flood?:{cells:number[]}}).flood?.cells??[]
   for(let i=0;i<wet.length;i+=2)protect([(wet[i]%8192-4096)*4,0,((wet[i]>>13)-4096)*4],8)
   if(!e.visit){protect(game.player,4);protect(e.ship,18)}
   for(const pad of e.visit?e.homePads:e.pads)protect(pad,4)
   protect((game.fortress as {position:Point}).position,74)
   for(const v of game.vehicles as {position:Point}[])protect(v.position,6)
   for(const v of game.building as {x:number,z:number}[])protect([v.x,0,v.z],8)
   for(const v of e.sea!.craft)if(!v.place)protect([v.x,0,v.z],12)
   let count=0
   for(const [k,t] of keep){
     const i=k%8192-4096,j=(k>>13)-4096,cx=Math.floor(i/32),cz=Math.floor(j/32)
     const a=land.raw(i*4,j*4),b=land.raw(i*4,j*4,false,true)
     if(Math.abs(a-b)<.001)continue
     const tile=edits[cx+','+cz]??=new Float32Array(1024).fill(NaN)
     const index=(j-cz*32)*32+i-cx*32
     if(!Number.isFinite(tile[index])){tile[index]=a+(b-a)*t*t*(3-2*t);count++}
   }
   return {game,report:count?'Protected '+count+' heights near saved sites':''}
 }
 const g=structuredClone(source),e=g.expedition,world=g.world as {edits:TerrainData['edits'],flood?:{cells:number[],sources:number[]}}
 const terrain=new TerrainData(g.seed,home,{version:0,preserved:[],sites:[],revision:0,wear:{},shower:0,dry:0,spent:0,last:-1,vacant:false}),d=newSea().hydro
 let adjusted=0,moved=0
 const current=(x:number,z:number)=>level(d,0,x,z,Math.abs(x-riverX(z))<29?.6:-1000)
 const affected=(x:number,z:number)=>z>shore(x)-140||z<damZ+134&&z>-4910&&Math.abs(x-riverX(z))<lakeWidth(z)+110||track(x,z).y>3
 const changed=new Map<number,number>()
 for(const [tile,arr] of Object.entries(world.edits)){
  const [cx,cz]=tile.split(',').map(Number)
  arr.forEach((y,j)=>{
   if(!Number.isFinite(y))return
   const x=cx*128+j%32*4,z=cz*128+Math.floor(j/32)*4
   if(!affected(x,z))return
   const offset=terrain.raw(x,z)-terrain.raw(x,z,true)
   if(Math.abs(offset)<.03)return
   arr[j]=clamp(y+offset,-720,1200);adjusted++
   changed.set(x/4+4096+(z/4+4096)*8192,arr[j])
  })
 }
 terrain.edits=world.edits
 const cells=world.flood?.cells
 if(cells)for(let j=0;j<cells.length;j+=2){
  const y=changed.get(cells[j])
  if(y!==undefined)cells[j+1]=Math.max(0,Math.min(cells[j+1],current(4*(cells[j]%8192-4096),4*((cells[j]>>13)-4096))-y))
 }
 const used:number[][]=[]
 function safe(x:number,z:number,r:number){
  if(Math.abs(x)>9170-r||Math.abs(z)>8390-r||track(x,z).d<r+16||used.some(q=>Math.hypot(x-q[0],z-q[1])<r+q[2]))return false
  const y=terrain.height(x,z)
  for(const t of [0,.56,1])for(let j=0;j<12;j++){
   const a=x+Math.cos(j*.5236)*r*t,b=z+Math.sin(j*.5236)*r*t,f=terrain.height(a,b)
   if(current(a,b)>f-.18||Math.abs(f-y)>Math.max(1,r*.14))return false
  }
  return true
 }
 function place(q:Point,r:number){
  if(!affected(q[0],q[2])&&![1,-1].some(k=>affected(q[0]+k*r,q[2]+k*r)))return
  const [x,y,z]=q
  if(Math.abs(terrain.height(x,z)-y)<.9&&safe(x,z,r))return
  for(let ring=0;ring<122;ring++){
   const radius=ring<30?ring*5:150+Math.pow(ring-30,1.62)*3
   for(let i=0;i<48;i++){
    const a=x+radius*Math.cos(i*.1309),b=z+radius*Math.sin(i*.1309)
    if(!safe(a,b,r))continue
    q[0]=a;q[1]=terrain.height(a,b);q[2]=b;used.push([a,b,r]);moved++;return
   }
  }
  throw Error('No safe shore for the old save. The original remains in Settings.')
 }
 const f=(g.fortress as {position:Point}).position,old=f.slice()
 place(f,68)
 const delta=f.map((n,i)=>n-old[i])
 function carried(q:Point){
  if(Math.hypot(q[0]-old[0],q[2]-old[2])>78||q[1]<old[1]-1)return false
  delta.forEach((n,i)=>q[i]+=n);return true
 }
 for(const [i,v] of (g.vehicles as {attached:boolean,position:Point}[]).entries()){
  if(v.attached||e?.carrier?.slot===i&&(e?.visit||e?.carrier?.stowed))continue
  if(!carried(v.position))place(v.position,3)
 }
 for(const build of g.building as {x:number,y:number,z:number}[]){
  const q=[build.x,build.y,build.z];place(q,6);[build.x,build.y,build.z]=q
 }
 if(e){
  for(const pad of (e.visit?e.homePads:e.pads)||[])place(pad,2)
  if(!e.visit&&e.flight==='park'&&!carried(e.ship))place(e.ship,14)
 }
 if(!e?.visit){
  if(e?.ride==='ship')g.player=e.ship.slice()
  else if(e?.carrier&&e.carrier.rider>=0)g.player=(g.vehicles as {position:Point}[])[e.carrier.rider].position.slice()
  else if(e?.ride!=='train'&&!carried(g.player))place(g.player,1)
 }
 return {game:g,report:'Original backed up • '+adjusted+' coastal heights adjusted • '+moved+' moved to safety'}
}

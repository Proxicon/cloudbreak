import {riverX,damZ,clamp,type TerrainData} from './terrain-data'
// The depth at which each low point first connects to the river. A path may
// bend around a ridge or follow a road, but cannot jump an intact high bank.
export const plain={x:-432,z:damZ,cols:142,rows:396,step:16}
export function spillMap(land:TerrainData){
 const {x,z,cols,rows,step}=plain
 const width=cols+1,n=width*(rows+1),unknown=255,blocked=64
 const spill=new Uint8Array(n),bed=new Uint8Array(n).fill(unknown)
 // Each cell enters one half-metre bucket at most once. Reuse the links
 // across cuts so a new route does not allocate another queue per level.
 const head=new Int32Array(blocked),next=new Int32Array(n)
 const sources:number[]=[]
 for(let j=0;j<=rows;j++){
  const axis=riverX(z+j*step),centre=Math.round((axis-x)/step)
  for(let i=Math.max(0,centre-1);i<=Math.min(cols,centre+1);i++)
   if(Math.abs(x+i*step-axis)<14)sources.push(j*width+i)
 }
 let dirty=true,level=0
 // Keep the same Float32 rounding and sill quantisation as the original
 // full-grid flood. A high bank only needs to be sampled if water gets
 // to its edge or a query asks about it.
 function sill(i:number,j:number){
  const y=Math.fround(land.vertex((x+i*step)/4,(z+j*step)/4))
  return clamp(Math.ceil((y-.6)*2),0,blocked)
 }
 function threshold(k:number){
  if(bed[k]===unknown)bed[k]=sill(k%width,Math.floor(k/width))
  return bed[k]
 }
 function edit(cx:number,cz:number,r:number){
  const start=Math.max(0,Math.ceil((cx-r-x)/step)),end=Math.min(cols,Math.floor((cx+r-x)/step))
  for(let j=Math.max(0,Math.ceil((cz-r-z)/step));j<=Math.min(rows,Math.floor((cz+r-z)/step));j++)
   for(let i=start;i<=end;i++){
    const k=j*width+i
    if(bed[k]===unknown)continue
    const value=sill(i,j)
    if(bed[k]!==value){bed[k]=value;dirty=true}
   }
 }
 function enqueue(k:number,h:number){
  spill[k]=h
  next[k]=head[h]
  head[h]=k
 }
 function reset(){
  dirty=false
  level=0
  spill.fill(unknown)
  head.fill(-1)
  for(const k of sources)enqueue(k,0)
 }
 function visit(k:number){
  if(spill[k]!==unknown)return
  const h=Math.max(level,threshold(k))
  if(h<blocked)enqueue(k,h)
 }
 // Process buckets in ascending order. No later path can lower a cell
 // below both its own sill and this first incoming level. Stop as soon
 // as the queried point is settled, preserving the frontier for later.
 function advance(target:number,allowance:number,budget=n){
  while(level<blocked&&level*.5<=allowance&&budget>0){
   const k=head[level]
   if(k<0){level++;continue}
   head[level]=next[k]
   const i=k%width
   if(k>=width)visit(k-width)
   if(k+width<n)visit(k+width)
   if(i)visit(k-1)
   if(i<cols)visit(k+1)
   if(target>=0&&spill[target]!==unknown)break
   budget--
  }
 }
 // A first release reaches about 2.25 m above the river. Prepare only
 // those low banks, at most 64 expansions (256 probes) per Home tick.
 // A query can always continue immediately, even on the first frame.
 function prepare(){
  if(dirty)reset()
  if(level>4)return
  advance(-1,2,64)
 }
 function reaches(u:number,v:number,water:number){
  if(dirty)reset()
  const i=clamp(Math.round((u-x)/step),0,cols),j=clamp(Math.round((v-z)/step),0,rows)
  const k=i+width*j,allowance=water-.6
  if(spill[k]===unknown&&level*.5<=allowance&&threshold(k)*.5<=allowance)advance(k,allowance)
  return spill[k]*.5<=allowance
 }
 return Object.assign(reaches,{edit,prepare})
}

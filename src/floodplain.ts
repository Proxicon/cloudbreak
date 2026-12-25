import {riverX,damZ,clamp,type TerrainData} from './terrain-data'
// The depth at which each low point first connects to the river. A path may
// bend around a ridge or follow a road, but cannot jump an intact high bank.
export const plain={x:-432,z:damZ,cols:142,rows:396,step:16}
export function spillMap(land:TerrainData){
 const {x,z,cols,rows,step}=plain
 const width=cols+1,n=width*(rows+1), spill=new Uint8Array(n).fill(255),bed=new Float32Array(n)
 const queue:number[][]=Array.from({length:64},()=>[])
 const sources:number[]=[]
 for(let j=0;j<=rows;j++){
  const south=z+j*step,axis=riverX(south)
  for(let i=0;i<=cols;i++){
   const k=j*width+i,east=x+i*step
   bed[k]=land.vertex(east/4,south/4)
   if(Math.abs(east-axis)<14)sources.push(k)
  }
 }
 let dirty=true
 // A crater can raise a lip as well as open a path. Recompute connectivity
 // globally, but resample just the affected terrain, even for overlapping cuts.
 function edit(cx:number,cz:number,r:number){
  const start=Math.max(0,Math.ceil((cx-r-x)/step)),end=Math.min(cols,Math.floor((cx+r-x)/step))
  for(let j=Math.max(0,Math.ceil((cz-r-z)/step));j<=Math.min(rows,Math.floor((cz+r-z)/step));j++)
   for(let i=start;i<=end;i++){
    const k=j*width+i,next=Math.fround(land.vertex((x+i*step)/4,(z+j*step)/4))
    if(bed[k]!==next){bed[k]=next;dirty=true}
   }
 }
 function flood(){
  dirty=false
  spill.fill(255)
  for(const list of queue)list.length=0
  for(const k of sources){spill[k]=0;queue[0].push(k)}
  function visit(idx:number,h:number){
   if(spill[idx]!==255)return
   // Process buckets in ascending order. No later path can lower this
   // cell below both its own sill and the first incoming water height.
   const next=Math.max(h,Math.ceil((bed[idx]-.6)*2))
   if(next>=64)return
   spill[idx]=next;queue[next].push(idx)
  }
  for(let h=0;h<64;h++){
   const todo=queue[h]
   for(let k=0;k<todo.length;k++){
    const idx=todo[k],i=idx%width
    if(idx>=width)visit(idx-width,h)
    if(idx+width<n)visit(idx+width,h)
    if(i)visit(idx-1,h)
    if(i<cols)visit(idx+1,h)
   }
  }
 }
 function reaches(u:number,v:number,water:number){
  if(dirty)flood()
  const i=clamp(Math.round((u-x)/step),0,cols),j=clamp(Math.round((v-z)/step),0,rows)
  return spill[i+width*j]*.5<=water-.6
 }
 return Object.assign(reaches,{edit})
}

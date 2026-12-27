import {surface,type Grade} from './cutter'
import {cellId,waterSurface} from './cave-water'
import type {VoidCell} from './caverns'
import type {TerrainData} from './terrain-data'

type Point={x:number,y:number,z:number}
const grid=(n:number)=>Math.floor(n/4)
export const voidKey=(x:number,y:number,z:number)=>cellId(grid(x),grid(y),grid(z))

// Sweep a rounded charge along the projectile axis. Keep the original
// height field above and below, even on a steep, freshly blasted bank.
export function bore(land:TerrainData,cells:Map<number,VoidCell>,p:Point,dir:Point,power:number){
  // Calibrate against the twin 43-power wing guns. Even the hand weapon
  // reaches past the furthest corner of the 4 m cell it hit.
  const r=Math.max(4.5,Math.min(28,18*(power/43)**.58)),length=r*16/9
  const add:VoidCell[]=[]
  const span=(c:number,d:number)=>[grid(c+Math.min(0,d*length)-r),grid(c+Math.max(0,d*length)+r)]
  const [x0,x1]=span(p.x,dir.x),[y0,y1]=span(p.y,dir.y),[z0,z1]=span(p.z,dir.z)
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
    const wx=x*4+2,wz=z*4+2,u=wx-p.x,w=wz-p.z
    if(land.protected(wx,wz))continue
    // A cliff can cross the hull between the centre and the edge of a voxel.
    const high=Math.max(land.height(wx,wz),land.height(wx-2,wz-2),land.height(wx+2,wz-2),land.height(wx-2,wz+2),land.height(wx+2,wz+2)),low=land.raw(wx,wz)-2112
    for(let y=y0;y<=y1;y++){
      if(y*4>=high||y*4<low||cells.has(cellId(x,y,z)))continue
      const v=y*4+2-p.y,t=Math.min(length,Math.max(0,u*dir.x+v*dir.y+w*dir.z))
      if((u-t*dir.x)**2+(v-t*dir.y)**2+(w-t*dir.z)**2<=r*r)add.push([x,y,z,-10000])
    }
  }
  return add
}

export function passage(cells:Map<number,VoidCell>,land:TerrainData,x:number,y:number,z:number,ramps?:Map<number,Grade>){
  const i=grid(x),k=grid(z),bed=land.height(x,z)
  let a=grid(Math.min(y+.001,bed-.001)),b=a
  // A descending or ascending grade can put the feet just below a seam.
  if(!cells.has(cellId(i,a,k))&&ramps?.has(cellId(i,a+1,k))&&y+.46>=(a+1)*4)a=b=a+1
  const c=cells.get(cellId(i,a,k))
  if(!c)return
  while(cells.has(cellId(i,a-1,k)))a--
  while(cells.has(cellId(i,b+1,k)))b++
  const open=(b+1)*4>=bed
  const water=waterSurface(cells,c)
  return {bottom:Math.min(surface(ramps?.get(cellId(i,a,k)),a,x,z),bed),top:open?Infinity:(b+1)*4,water}
}

// A spring may be flowing into a shaft while the exposed pool is still
// many metres below the old bed. A tunnel with an intact roof has no lip.
export function openDrop(cells:Map<number,VoidCell>,land:TerrainData,x:number,z:number,ramps?:Map<number,Grade>){
  if(!cells.size)return
  const bed=land.height(x,z),i=grid(x),k=grid(z)
  let y=grid(bed-.001),id=cellId(i,y,k)
  const lip=cells.get(id)
  if(!lip||lip[3]>=bed-.001)return
  while(cells.has(id-1)){id--;y--}
  const bottom=surface(ramps?.get(id),y,x,z)
  if(bottom>=bed-.001)return
  return {bed,bottom,water:cells.get(id)![3]}
}

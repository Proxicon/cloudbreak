import * as T from 'three'
import {surface as rampSurface,type Grade} from './cutter'
import {cellId as cell} from './cave-water'
import type {TerrainData} from './terrain-data'

export function caveSkin(get:()=>TerrainData,cells:Map<number,unknown>,ramps:Map<number,Grade>,
  column:(x:number,z:number)=>Iterable<number>|undefined){
  // The two terrain triangles can span several vertical cells on a cliff.
  // Split the original surface at the actual floor and ceiling of every
  // opening. The cell centre alone can hide a tunnel or leave sky cracks.
  function vertex(i:number,j:number){
    const data=get()
    return data.vertex?data.vertex(i,j):data.height(i*4,j*4)
  }
  function corners(x:number,z:number){
    const at=(i:number,j:number)=>new T.Vector3(i*4,vertex(i,j),j*4)
    return [at(x,z),at(x,z+1),at(x+1,z),at(x+1,z+1)]
  }
  function bands(x:number,z:number,col:Iterable<number>){
    const [a,b,c,d]=corners(x,z),min=Math.min(a.y,b.y,c.y,d.y),max=Math.max(a.y,b.y,c.y,d.y)
    const cuts=[...col].filter(y=>y*4<max&&(y+1)*4>=min).sort((i,j)=>i-j)
    return {cuts,min,max,triangles:[[a,b,c],[c,b,d]]}
  }
  function clip(poly:T.Vector3[],distance:(v:T.Vector3)=>number){
    const out:T.Vector3[]=[]
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],u=distance(a),v=distance(b)
      if(u>=0)out.push(a)
      if(u*v<0)out.push(a.clone().lerp(b,u/(u-v)))
    }
    return out
  }
  // Match solidAt across the two vertical bands a sloped floor can occupy.
  function grade(id:number){
    if(!ramps.size)return
    const g=ramps.get(id)
    if(g&&!cells.has(id-1))return g
    if(cells.has(id-1)&&!cells.has(id-2))return ramps.get(id-1)
  }
  // Only this part of the cave shell can support surface rocks. Keep the
  // renderer and the field on the same clipped triangles at each mouth.
  function remainingSkin(x:number,z:number,{cuts,min,max,triangles}:ReturnType<typeof bands>){
    const faces:T.Vector3[][]=[]
    function keep(poly:T.Vector3[]){
      for(let i=2;i<poly.length;i++)faces.push([poly[0],poly[i-1],poly[i]])
    }
    let floor=-Infinity
    for(const cut of [...cuts,Infinity]){
      const ceiling=cut*4
      if(ceiling>floor&&floor<max&&ceiling>=min)
        for(const tri of triangles)keep(clip(clip(tri,p=>p.y-floor),p=>ceiling-p.y))
      // The surface mask removes the entire terrain quad. Restore the
      // skin below a ramp too, including the part above the grid line.
      if(cut!==Infinity){
        const g=grade(cell(x,cut,z))
        if(g)for(const tri of triangles){
          const band=clip(clip(tri,p=>p.y-ceiling),p=>ceiling+4-p.y)
          keep(clip(band,p=>rampSurface(g,cut,p.x,p.z)-p.y))
        }
      }
      floor=ceiling+4
    }
    return faces
  }
  // Grid indices in, world-space triangles out. Undefined keeps the
  // original height field. An empty array means the surface is gone.
  function exterior(x:number,z:number){
    if(!cells.size)return
    const col=column(x,z)
    if(!col)return
    const surface=bands(x,z,col)
    if(surface.cuts.length)return remainingSkin(x,z,surface)
  }
  return {vertex,bands,clip,grade,remainingSkin,exterior}
}

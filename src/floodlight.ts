import * as T from 'three'
import {lensDepth as optics,type Helios} from './helios'

// The emitting surface sits in front of the mounting plate. These are
// metre-scale flood optics, not a high intensity point at the centre.
const capacity=12
export const throwMetres=180,floodIntensity=6.8
export function floodBeam(scene:T.Scene,name:string){
  const spot=new T.SpotLight(0xffeed5,0,throwMetres,1.36,.56,0)
  spot.name=name
  scene.add(spot,spot.target)
  return spot
}
export function createFloodlights(scene:T.Scene,native:boolean){
  // Separate from the eight closest transient light sources. A flash or a
  // passing ship must never switch off a bank of lights in a mine.
  const frame=scene.userData.floodlights=new Float32Array(capacity*8)
  const limit=native?capacity:5
  const spots:T.SpotLight[]=[]
  const weights=new Float64Array(limit)
  const picked:Helios[]=[]
  const previous=new Set<Helios>()
  // Three includes the light count in every lit program's cache key.
  // Register the pool before warm-up so mounting the first light underground
  // doesn't synchronously recompile every visible material.
  if(!native){
    for(let i=0;i<limit;i++){
      spots.push(floodBeam(scene,'Helios floodlight'))
    }
  }
  return (lamps:readonly Helios[],eye:T.Vector3)=>{
    if(!lamps.length&&!picked.length)return
    frame.fill(0)
    picked.length=0
    for(const lamp of lamps){
      const dx=eye.x-lamp.x,dy=eye.y-lamp.y,dz=eye.z-lamp.z
      const distance=dx*dx+dy*dy+dz*dz
      if(distance>540*540)continue
      // Rank by distance to the illuminated volume, with hysteresis to
      // prevent two nearby fixtures from swapping every frame on a seam.
      const forward=Math.max(0,Math.min(90,dx*lamp.nx+dy*lamp.ny+dz*lamp.nz))
      const rank=(distance-forward*forward*.78)*(previous.has(lamp)?.85:1)
      let i=picked.length
      while(i&&weights[i-1]>rank)i--
      if(i===limit)continue
      for(let j=Math.min(limit-1,picked.length);j>i;j--){
        weights[j]=weights[j-1]
        picked[j]=picked[j-1]
      }
      weights[i]=rank
      picked[i]=lamp
    }
    previous.clear()
    for(let i=0;i<picked.length;i++){
      const lamp=picked[i],j=i*8
      const {x,y,z,nx,ny,nz}=lamp
      previous.add(lamp)
      frame[j]=x+optics*nx
      frame[j+1]=y+optics*ny
      frame[j+2]=z+optics*nz
      frame[j+3]=throwMetres
      frame[j+4]=nx
      frame[j+5]=ny
      frame[j+6]=nz
      if(native)continue
      const spot=spots[i]
      spot.position.fromArray(frame,j)
      spot.target.position.set(x+nx,y+ny,z+nz)
      // Three accumulates direct light additively. Compensate for nearby
      // parallel lenses to keep a row of fixtures from bleaching the rock.
      let overlap=0
      for(const other of picked){
        if(other===lamp)continue
        const alignment=nx*other.nx+ny*other.ny+nz*other.nz
        const d=Math.hypot(x-other.x,y-other.y,z-other.z)
        overlap+=Math.max(0,alignment)*(1-T.MathUtils.smoothstep(d,8,120))
      }
      spot.intensity=floodIntensity/(1+.72*overlap)
    }
    for(let i=picked.length;i<spots.length;i++)spots[i].intensity=0
  }
}

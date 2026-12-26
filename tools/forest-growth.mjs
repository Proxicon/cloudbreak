// Analytical probe of the 10 m broadleaf example at
// https://blueprintbin.com/procedural-tree-growth . This lives outside the
// runtime. Species, geometry, leaf shapes and textures come from the bake.
// The example fixes the trunk straight and disables twist and crown response.
import {Vector3} from 'three'

export function pointAt(branch,t){
  const distance=(branch.points.length-1)*t
  const i=Math.min(Math.floor(distance),branch.points.length-2)
  return branch.points[i].clone().lerp(branch.points[i+1],distance-i)
}

export function radiusAt({level,radius},t){
  const taper=.027+.973*(1-t)**(level===0?.76:.86)
  const flare=level===1||level===2?.28*Math.exp(-15*t):0
  return radius*taper*(1+flare)
}

// A local sequence solely for perturbing the example. No claim of matching
// a particular library seed. Omitting the seed centres every draw at 0.5.
function sequence(seed){
  if(seed===undefined)return ()=>.5
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/2**32
  }
}

export function growthProbe({seed,density=1,group=1}={}){
  const wood=sequence(seed),leaf=sequence(seed===undefined?undefined:seed+893)
  const variation=()=>2*wood()-1
  const branches=[],leaves=[]
  function attach(parent,at,direction,reach,rise,bow,width){
    const level=parent===null?0:branches[parent].level+1
    const root=level?pointAt(branches[parent],at):new Vector3()
    const radius=level<2?width:Math.min(width,radiusAt(branches[parent],at)*.9/1.28)
    const offset=new Vector3(reach*Math.cos(direction),rise,reach*Math.sin(direction))
    const steps=[72,12,6,3][level]
    // Averaging the neighbours of a sampled sine scales the sine by the
    // cosine of one angular step. The straight part is invariant.
    const attenuation=level<3?1-.52*(1-Math.cos(Math.PI/steps)):1
    const curvature=bow*offset.length()*attenuation
    const points=Array.from({length:steps+1},(_,i)=>{
      const p=root.clone().addScaledVector(offset,i/steps)
      p.y+=curvature*Math.sin(Math.PI*i/steps)
      return p
    })
    return branches.push({level,parent,at,radius,points})-1
  }

  function spray(parent){
    const count=Math.round(17*density*(.75+.5*leaf()))
    const phase=6.28*leaf()
    for(let i=0;i<count;i++){
      const node=Math.floor(i/group)
      const fraction=group===1?(i+leaf())/count:(node+.5)/Math.ceil(count/group)
      const at=.045+.955*fraction
      const angle=phase+(group===1?2.39996*i+.144*(leaf()-.5):node*Math.PI/2+i%group*2*Math.PI/group)
      leaves.push({parent,at,angle,origin:pointAt(branches[parent],at)})
    }
  }

  const trunk=attach(null,0,0,0,9.7,0,.3)
  const rotation=variation()*Math.PI
  for(let i=0;i<2;i++){
    const rank=(i+.5+.32*variation())/2
    const at=.3+.686*rank
    const angle=rotation+i*2.39996+.44*variation()
    const reach=3*(1-rank)**.47*(.84+.27*Math.sin(rank*Math.PI))*(.87+.11*variation())
    const rise=(10-pointAt(branches[trunk],at).y)*(.355+.285*rank+.115*variation())
    const width=.3*(.48-.405*rank)
    const scaffold=attach(trunk,at,angle,.77*reach,.83*rise,-.012+.087*variation(),width)
    for(let side=0;side<2;side++){
      const f=(side+.6+.31*variation())/2
      const heading=angle+(side?1:-1)*(1.51-1.19*f+.35*variation())
      const length=Math.max(.46,Math.hypot(reach,rise)*(.38-.17*f))*(.98+.28*variation())
      const fork=attach(scaffold,.17+.83*f,heading,.87*length,length*(.745+.52*variation()),
        -.047+.13*variation(),width*(.46-.26*f))
      for(let m=0;m<6;m++){
        const pos=(m+.88+.115*variation())/6
        const azimuth=heading+(m%2?-1:1)*(1.2+.95*variation())
        const span=(.29+.28*length)*(1+.42*variation())
        const tip=attach(fork,pos,azimuth,span,span*(.48+.8*variation()),.16,Math.max(.0011,width*.061))
        spray(tip)
      }
    }
  }
  return {branches,leaves}
}

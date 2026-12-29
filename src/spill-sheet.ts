import type {BufferAttribute} from 'three'

// Each strip spans one 4 m lip. The centre streamline lets the water arc
// clear of a rough edge while the two outer ones meet adjacent strips.
export const segments=7
export type Spill={
  source:number, receiver:number, edge:number[], owner:boolean,
  // An exterior source has no pool vertices. Use its actual surface.
  rim?:number, sea?:boolean,
  left?:boolean, right?:boolean, start?:number
}
export type SeaHeight=(x:number,z:number)=>number|undefined
export const edges=[
  [1,0,1,3,0,2],[-1,0,2,0,3,1],
  [0,1,3,2,1,0],[0,-1,0,1,2,3]
]

// Sample the actual two triangles (b-c diagonal), including sloping
// receivers. Bilinear interpolation can leave the toe hanging above them.
function landing(a:number,b:number,c:number,d:number,s:number,r:number,flip:boolean){
  if(flip){s=1-s;[a,b]=[b,a];[c,d]=[d,c]}
  return s+r<=1?a+(b-a)*s+(c-a)*r:d+(c-d)*(1-s)+(b-d)*(1-r)
}

export function writeSheet(drop:Spill,corners:Uint32Array,pos:BufferAttribute,uv:BufferAttribute,
  floor:BufferAttribute,sea?:SeaHeight){
  const {edge:[dx,dz,a,b,c,d],source,receiver,rim}=drop
  const l=corners[receiver+c],r=corners[receiver+d]
  const x=pos.getX(l),z=pos.getZ(l),ex=pos.getX(r),ez=pos.getZ(r)
  const h=rim??pos.getY(corners[source+a]),end=rim??pos.getY(corners[source+b])
  const front=pos.getY(l),back=pos.getY(r),across=dx?1:2
  const far=pos.getY(corners[receiver+(c^across)]),opposite=pos.getY(corners[receiver+(d^across)])
  for(let k=0;k<=2;k++){
    const s=k*.5,u=x+(ex-x)*s,v=z+(ez-z)*s
    const lip=(drop.sea?sea?.(u,v):undefined)??(h+(end-h)*s)
    const depth=Math.max(0,lip-(front+(back-front)*s))
    // A lone edge ends against the wall. Straight neighbours share the
    // same position, fall height and launch speed even across tile seams.
    const launch=k===1||(k===0?drop.left:drop.right)
    const reach=launch?Math.min(1.85,.57*Math.sqrt(depth)):0
    const toe=landing(front,back,far,opposite,s,reach/4,c===1||c===2)-.13
    for(let i=0;i<=segments;i++){
      const n=drop.start!+3*i+k,t=i/segments
      const px=u+dx*reach*t,pz=v+dz*reach*t
      const y=lip+(toe-lip)*t*t
      pos.setXYZ(n,px,y,pz)
      floor.setX(n,y-1.4)
      // One shared material and draw call. The reserved UV band carries
      // flight time separately from world-aligned surface coordinates.
      uv.setXY(n,(px+.81*pz)/11,-8192+t)
    }
  }
}

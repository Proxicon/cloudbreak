import * as T from 'three'
import type {Drive,RoadProfile} from './driving'

type Shape={geometry:T.BufferGeometry,matrix:T.Matrix4,points?:T.Vector3[],groups:T.Box3[]}
const batch=3*16
export type TyreStone={
  base:number,top:number,box:T.Box3,
  shoulder?:{x:number,z:number,c:number,s:number,u:number,v:number},
  shape:Shape
}

export function boulder(geometry:T.BufferGeometry,matrix:T.Matrix4,base:number):TyreStone{
  if(!geometry.boundingBox)geometry.computeBoundingBox()
  const box=geometry.boundingBox!.clone().applyMatrix4(matrix)
  return {base,top:box.max.y,box,shape:{geometry,matrix:matrix.clone(),groups:[]}}
}

// Transform vertices only when approaching a boulder. The upper corner of
// a rotated bounding box can be much higher than the actual highest vertex.
function vertices(q:TyreStone){
  const shape=q.shape
  if(!shape.points){
    const attr=shape.geometry.getAttribute('position')
    shape.points=Array.from({length:attr.count},(_,i)=>
      new T.Vector3().fromBufferAttribute(attr,i).applyMatrix4(shape.matrix))
    // Stone faces are grouped in mesh order. Skip whole patches outside
    // the tread or bumper, especially on dense basalt and moss.
    const index=shape.geometry.index!.array
    for(let i=0;i<index.length;i+=batch){
      const bounds=new T.Box3()
      for(let j=i;j<Math.min(i+batch,index.length);j++)bounds.expandByPoint(shape.points[index[j]])
      shape.groups.push(bounds)
    }
    q.box.setFromPoints(shape.points)
    q.top=q.box.max.y
  }
  return shape.points
}

function near(q:TyreStone,x:number,z:number,r:number){
  const {min,max}=q.box
  return x+r>=min.x&&x-r<=max.x&&z+r>=min.z&&z-r<=max.z
}

// Narrow steps can be hauled over by a tyre and the extra articulation
// available at full extension. A broad, gently rising cap can be taller.
function climbable(q:TyreStone,radius:number){
  const {min,max}=q.box
  return q.top-q.base<=Math.max(2.5*radius,Math.min(3*radius,.45*Math.min(max.x-min.x,max.z-min.z)))
}

// Roll a rounded tread across every triangle in the scaled, pitched stone.
// Over the contact patch a parabola approximates the lower arc of a tyre.
// Extending it continuously at steep faces avoids an instantaneous axle
// jump when a square shoulder rises above the hub. The highest contact on
// a planar face is either the tangent point or a point on one of its edges.
function edge(a:T.Vector3,b:T.Vector3,x:number,z:number,r:number){
  const u=b.x-a.x,v=b.z-a.z,h=b.y-a.y,dx=x-a.x,dz=z-a.z
  const length=u*u+v*v
  const t=length?Math.min(1,Math.max(0,(dx*u+dz*v+r*h)/length)):h>0?1:0
  return a.y+t*h-((dx-t*u)**2+(dz-t*v)**2)/(2*r)
}

function tread(q:TyreStone,x:number,z:number,floor:number,r:number){
  const points=vertices(q),index=q.shape.geometry.index!.array
  let top=floor
  for(let i=0;i<index.length;i+=3){
    if(i%batch===0){
      const {min,max}=q.shape.groups[i/batch]
      const dx=Math.max(0,min.x-x,x-max.x),dz=Math.max(0,min.z-z,z-max.z)
      if(max.y<=top||dx*dx+dz*dz>2*r*(max.y-top)){i+=batch-3;continue}
    }
    const a=points[index[i]],b=points[index[i+1]],c=points[index[i+2]]
    if(Math.max(a.y,b.y,c.y)<=top)continue
    const u=b.x-a.x,v=b.z-a.z,w=c.x-a.x,t=c.z-a.z,det=u*t-w*v
    if(Math.abs(det)>1e-12){
      const gx=((b.y-a.y)*t-(c.y-a.y)*v)/det,gz=((c.y-a.y)*u-(b.y-a.y)*w)/det
      const dx=x-a.x+r*gx,dz=z-a.z+r*gz
      const p=(dx*t-dz*w)/det,s=(dz*u-dx*v)/det
      if(p>=0&&s>=0&&p+s<=1){
        top=Math.max(top,a.y+gx*dx+gz*dz-.5*r*(gx*gx+gz*gz))
        continue
      }
    }
    // Zero radius is the vertical surface under the skid plate.
    if(r)top=Math.max(top,edge(a,b,x,z,r),edge(b,c,x,z,r),edge(c,a,x,z,r))
  }
  return top-floor
}

export function stoneSupport(q:TyreStone,x:number,z:number,floor:number,radius:number,belly:boolean,undersideY=-Infinity){
  if(q.top<=floor||!near(q,x,z,belly?0:2*radius))return 0
  if(!q.shoulder||q.top-q.base>radius){
    vertices(q)
    const wall=!climbable(q,radius)
    if(wall&&undersideY<floor+.5*radius)return 0
    const lift=tread(q,x,z,floor,belly?0:.75*radius)
    // A jump can place the tread or skid plate over an otherwise
    // impassable face. Accept a landing from above the local contact,
    // allowing for suspension motion as the chassis tilts in a step.
    return wall&&undersideY+.2*radius<floor+lift?0:lift
  }
  // Preserve the light suspension stroke on loose field stones.
  const a=q.shoulder!,dx=x-a.x,dz=z-a.z,pad=belly?0:.75*radius
  const u=(dx*a.c-dz*a.s)/(a.u+pad),v=(dx*a.s+dz*a.c)/(a.v+pad)
  const t=1-u*u-v*v
  return t>0?(q.top-floor)*t*t*(3-2*t):0
}

const hull=new T.Box3(),tri=new T.Triangle()
function intersects(q:TyreStone,x:number,y:number,z:number,yaw:number,p:RoadProfile){
  const c=Math.cos(yaw),s=Math.sin(yaw),points=vertices(q),index=q.shape.geometry.index!.array
  hull.min.set(-p.halfWidth,y+.1,-p.halfLength)
  hull.max.set(p.halfWidth,y+p.height,p.halfLength)
  function local(v:T.Vector3,out:T.Vector3){
    const dx=v.x-x,dz=v.z-z
    out.set(c*dx-s*dz,v.y,s*dx+c*dz)
  }
  const rx=Math.abs(c)*p.halfWidth+Math.abs(s)*p.halfLength
  const rz=Math.abs(s)*p.halfWidth+Math.abs(c)*p.halfLength
  for(let i=0;i<index.length;i+=3){
    if(i%batch===0){
      const {min,max}=q.shape.groups[i/batch]
      if(max.y<hull.min.y||min.y>hull.max.y||x+rx<min.x||x-rx>max.x||z+rz<min.z||z-rz>max.z){
        i+=batch-3;continue
      }
    }
    local(points[index[i]],tri.a);local(points[index[i+1]],tri.b);local(points[index[i+2]],tri.c)
    if(hull.intersectsTriangle(tri))return true
  }
  return tread(q,x,z,y+.1,0)>0
}

export function stoneBlocks(q:TyreStone,x:number,y:number,z:number,yaw:number,p:RoadProfile,previous?:Drive){
  if(q.top<=y+.1||q.base>y+p.height||q.top-q.base<=2.5*p.radius||
     !near(q,x,z,p.halfLength+p.halfWidth))return false
  vertices(q)
  if(climbable(q,p.radius)||!intersects(q,x,y,z,yaw,p))return false
  if(!previous)return true
  // Let a pre-existing vehicle leave the stone it was saved inside.
  const e=q.shape.matrix.elements,dx=e[12],dz=e[14]
  return (x-dx)**2+(z-dz)**2<=(previous.x-dx)**2+(previous.z-dz)**2||
    !intersects(q,previous.x,previous.y,previous.z,previous.yaw,p)
}

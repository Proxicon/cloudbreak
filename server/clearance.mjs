// Ship-local contact strips. Use the same footprint for automated landing,
// powered descent and the swept path. Offsets are measured above the gear.
const probes=[]
for(let side=-18;side<=18;side+=3){
  const length=Math.abs(side)<=6?9:3
  for(let z=-length;z<=length;z+=3)probes.push([side,z,side||z?1.8:0,Math.abs(side)<=6?8:6])
}

export function landingFloor(w,v,base){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  for(const [side,z,min] of probes){
    const x=v.x+side*c+z*s,k=v.z+z*c-side*s
    const y=v.y+min,space=w.passage(x,y,k)
    const floor=space?.bottom??w.terrain.height(x,k)
    base=Math.max(base,floor-min)
  }
  return base
}

export function clearPath(w,v,q,dx,dz){
  const angle=Math.atan2(Math.sin(q.yaw-v.yaw),Math.cos(q.yaw-v.yaw))
  const n=Math.max(1,Math.ceil((Math.hypot(dx,dz,q.y-v.y)+20*Math.abs(angle))/1.8))
  // Old centre-only landings could leave an outer wing buried. Let that
  // exact contact withdraw vertically, never let a clear point enter rock.
  const lift=q.y>v.y&&!dx&&!dz&&!angle
  for(let i=1;i<=n;i++){
    const f=i/n,a=v.yaw+f*angle,c=Math.cos(a),s=Math.sin(a)
    for(const [side,z,low,high] of probes){
      const x=v.x+dx*f+side*c+z*s,k=v.z+dz*f+z*c-side*s
      for(const h of [low,(low+high)/2,high]){
        const y=v.y+h+.02
        if(w.solid(x,y+f*(q.y-v.y),k)&&
           !(lift&&(side||z)&&w.solid(x,y+(i-1)/n*(q.y-v.y),k)))return false
      }
    }
  }
  return true
}

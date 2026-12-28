// Normalised local coordinates. The cave and its approach keep the same
// position on every body so old drill cells and mineral locations line up.
export const slot={back:.03,lip:.36,entry:.68,half:.092,bed:.31,roof:.404,top:.45}
export function ramp(u){
  return slot.bed+(slot.top-slot.bed)*Math.max(0,Math.min(1,(u-slot.lip)/(slot.entry-slot.lip)))
}
const {top,bed,back,lip,entry,half,roof}=slot
// The fissure narrows and bends as it reaches daylight. Use these same
// cross sections for the walkable ramp, side walls and mineral flecks.
const mouth=[[-half,half],[-.064,.089],[-.082,.052],[-.046,.067],
  [-.058,.04],[-.071,.054],[-.04,.06],[-.033,.034]]
export function rampEdge(u,side){
  const t=Math.max(0,Math.min(1,(u-lip)/(entry-lip)))*(mouth.length-1)
  const i=Math.min(mouth.length-2,Math.floor(t)),k=side<0?0:1
  return mouth[i][k]+(mouth[i+1][k]-mouth[i][k])*(t-i)
}
export const clearings=[[0,0],[-.32,0],[-.48,0],[.21,.44],[-.084,-.47]]
const smooth=(a,b,t)=>{
  const k=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return k*k*(3-2*k)
}
const bin=v=>Math.floor((v+1.25)*20)
const cache=new Map()

// Both halves share a ragged outline. Jitter the interior samples and
// change the diagonal of each cell to avoid latitude rings and long
// radial triangles. Keep vertices on the four edges of the cave mouth.
function build(seed){
  const phase=seed*1.73+.41
  const wave=(x,z,t)=>Math.sin(6*x+3*z+t)*Math.cos(7*z-2*x-t)+
    .56*Math.cos(12*x-9*z+t)+.31*Math.sin(27*z+16*x-t)+.19*Math.cos(39*x-31*z+t)
  function vertex(i,j){
    const edge=Math.max(Math.abs(i),Math.abs(j))===1
    const fixed=edge||i>=lip&&i<=entry&&Math.abs(j)<=half
    const x=fixed?i:i+.009*Math.sin(291*i-173*j+phase)
    const z=edge?j:fixed?Math.abs(j)/half*rampEdge(i,j):j+.009*Math.cos(237*j+142*i-phase)
    const a=Math.atan2(z,x),r=Math.hypot(x,z)
    const reach=1+.046*Math.sin(3*a+phase)+.034*Math.cos(5*a-phase)+
      .021*Math.sin(8*a+phase)+.012*Math.sin(15*a-phase)
    // Map the outer part of the square onto a continuous lobed contour.
    const t=r>.7?(r-.7)/(r/Math.max(Math.abs(x),Math.abs(z))-.7):0
    const scale=r>.7?(.7+t*(reach-.7))/r:1
    const u=Math.fround(x*scale),v=Math.fround(z*scale)
    const h=edge?0:Math.sqrt(Math.max(0,1-(r*scale/reach)**2))
    const centre=-.072+.059*wave(u,v,phase)
    const lo=centre-h*(.742+.055*wave(u,v,phase+2))
    const hi=centre+h*(.629+.055*wave(u,v,phase-1))
    // A few low ridges have enough level ground for the skids. Blend
    // them into the surrounding outcrop, leaving the skyline untouched.
    const ridge=Math.min(...clearings.map(([cx,cz])=>Math.hypot(x-cx,z-cz)),Math.hypot(x+.17,z))
    const opening=Math.hypot(Math.max(0,back-x,x-entry),Math.max(0,Math.abs(z)-half))
    const shoulder=smooth(.055,.22,opening+.022*wave(x,z,phase+1))
    const scree=.011*wave(x,z,phase+4)*smooth(0,.07,opening)
    const trail=top+scree*smooth(.052,.12,Math.abs(z)+Math.max(0,lip-x))
    const blend=smooth(.182,.35,ridge)
    const surface=fixed?top:top+blend*(trail-top+(hi-trail)*shoulder)
    return {x:u,z:v,low:Math.fround(lo),high:Math.fround(edge?lo:surface)}
  }
  function axis(knots){
    const values=[]
    let prev=-1
    for(const end of knots){
      // Match each segment of the ramp exactly, independent of grid spacing.
      const count=prev===lip&&end===entry?mouth.length-1:Math.ceil((end-prev)/.048)
      for(let i=0;i<count;i++)values.push(prev+(end-prev)*i/count)
      prev=end
    }
    return [...values,1]
  }
  const xs=axis([lip,entry,1]),zs=axis([-half,half,1])
  const grid=zs.map(z=>xs.map(x=>vertex(x,z)))
  const buckets=Array.from({length:50*50},()=>[])
  const points=[]
  function face(a,b,c,aperture){
    const det=(b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z)
    const tri={a,b,c,det,level:[a,b,c].every(p=>p.high===Math.fround(top))}
    const minX=bin(Math.min(a.x,b.x,c.x)),maxX=bin(Math.max(a.x,b.x,c.x))
    const minZ=bin(Math.min(a.z,b.z,c.z)),maxZ=bin(Math.max(a.z,b.z,c.z))
    for(let i=minX;i<=maxX;i++)for(let j=minZ;j<=maxZ;j++)buckets[i+50*j].push(tri)
    if(!aperture)points.push(a.x,a.high,a.z,c.x,c.high,c.z,b.x,b.high,b.z)
    points.push(a.x,a.low,a.z,b.x,b.low,b.z,c.x,c.low,c.z)
  }
  for(let j=1;j<zs.length;j++)for(let i=1;i<xs.length;i++){
    const a=grid[j-1][i-1],b=grid[j-1][i],c=grid[j][i],d=grid[j][i-1]
    const hole=xs[i-1]>=lip&&xs[i]<=entry&&zs[j-1]>=-half&&zs[j]<=half
    if((a.x-c.x)**2+(a.z-c.z)**2<(b.x-d.x)**2+(b.z-d.z)**2){
      face(a,b,c,hole);face(a,c,d,hole)
    }else{
      face(a,b,d,hole);face(b,c,d,hole)
    }
  }
  const tri=(a,b,c)=>points.push(...a,...b,...c)
  const quad=(a,b,c,d)=>{tri(a,b,c);tri(a,c,d)}
  const span=(x,y,u,v)=>quad([x,y,-half],[x,y,half],[u,v,half],[u,v,-half])
  span(back,bed,lip,bed)
  span(lip,roof,back,roof);span(back,roof,back,bed);span(lip,top,lip,roof)
  quad([back,bed,-half],[lip,bed,-half],[lip,roof,-half],[back,roof,-half])
  quad([back,roof,half],[lip,roof,half],[lip,bed,half],[back,bed,half])
  for(let i=1;i<mouth.length;i++){
    const x=lip+(entry-lip)*(i-1)/(mouth.length-1),u=lip+(entry-lip)*i/(mouth.length-1)
    const [a,b]=mouth[i-1],[c,d]=mouth[i],y=ramp(x),v=ramp(u)
    quad([x,y,a],[x,y,b],[u,v,d],[u,v,c])
    tri([x,y,a],[u,v,c],[x,top,a])
    tri([x,top,b],[u,v,d],[x,y,b])
    if(i<mouth.length-1){
      tri([x,top,a],[u,v,c],[u,top,c])
      tri([u,top,d],[u,v,d],[x,top,b])
    }
  }
  return {vertices:new Float32Array(points),buckets}
}

export function giantShape(seed){
  const key=seed%4
  if(!cache.has(key))cache.set(key,build(key))
  return cache.get(key)
}

// Interpolate the drawn triangles instead of evaluating another noise
// function per physics step. The cave is handled separately by the caller.
export function giantHeights(b,x,z){
  if(Math.abs(x)>1.13||Math.abs(z)>1.13)return []
  for(const {a,b:q,c,det,level} of giantShape(b.seed).buckets[bin(x)+50*bin(z)]){
    const u=((x-a.x)*(c.z-a.z)-(z-a.z)*(c.x-a.x))/det
    const v=((z-a.z)*(q.x-a.x)-(x-a.x)*(q.z-a.z))/det
    if(u< -1e-8||v< -1e-8||u+v>1.00000001)continue
    return [(1-u-v)*a.low+u*q.low+v*c.low,level?top:(1-u-v)*a.high+u*q.high+v*c.high]
  }
  return []
}

// If any non-level facet crosses the landing circle, a wing or skid
// might clip it. The ramp and any player excavations are checked separately.
export function giantSupport(b,x,z,radius){
  if(giantHeights(b,x,z)[1]!==top)return false
  function touches(a,c){
    const dx=c.x-a.x,dz=c.z-a.z
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)))
    return (x-a.x-t*dx)**2+(z-a.z-t*dz)**2<=radius*radius
  }
  const {buckets}=giantShape(b.seed)
  for(let i=bin(x-radius);i<=bin(x+radius);i++)for(let j=bin(z-radius);j<=bin(z+radius);j++){
    for(const {a,b,c,level} of buckets[i+50*j]??[]){
      if(!level&&(touches(a,b)||touches(b,c)||touches(c,a)))return false
    }
  }
  return true
}

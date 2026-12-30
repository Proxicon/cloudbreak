// Build a front in downwind and crosswind coordinates, once per weather
// update. Each updraft has a life cycle. Neighbours mature in sequence and
// leave a broader, sheared outflow after their rain core has weakened.
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=t=>(t=clamp(t),t*t*(3-2*t))
const wave=t=>.5+.5*Math.sin(t)
export function formation(p,seed){
  const {axisX,axisZ,progress:t,twist}=p
  const hand=seed&1?-1:1
  const spread=.76+.34*wave(twist*3.7)
  const shear=hand*(.14+.19*wave(twist+4*t))
  const mature=ease((t-.08)/.26),breakup=ease((t-.55)/.38)
  const arc=hand*(.17+.29*wave(twist*2.3))
  const lobes=[]
  function add(u,v,width,length,gain){
    lobes.push({u,v,sx:1/(width*width),sz:1/(length*length),gain})
  }
  // Persistent feeder over the rain band. The leading line bows out and
  // the trailing towers shrink at different speeds instead of translating
  // together like a decal. All phases are derived from server seconds.
  add(0,0,.71,.64*spread,.92)
  const count=5+((seed>>>1)%4)
  for(let i=0;i<count;i++){
    const side=i/(count-1)*2-1
    const phase=twist*3.1+i*2.39996
    const pulse=wave(phase+t*(14+4*wave(phase*2)))
    const grow=ease((t-.04-.13*side*hand)/.24)
    const strength=grow*(1.-breakup*(.35+.59*wave(phase)))
    const reach=(.51+.49*mature)*spread
    const v=side*reach+.105*Math.sin(phase+5*t)
    const u=.08-arc*side*side+.22*Math.sin(phase+3*t)+.13*pulse
    add(u,v,.26+.24*pulse+.1*strength,.29+.22*wave(phase*2+4*t),strength*(.69+.34*pulse))
    // Downwind anvil with torn edges. Its shadow lingers after the tower.
    const flow=mature*(.36+.39*wave(phase*.41)+.27*breakup)
    add(u+flow,v+shear*flow,.41+.31*flow,.24+.18*pulse,
      mature*(.39+.28*wave(phase+7*t))*(1.-.55*breakup))
  }
  return {axisX,axisZ,shear,lobes,extent:2.65}
}

// A smooth union preserves scalloped edges and avoids bright intersections.
// x and z are already wrapped and compensated for the latitude of the cell.
export function stormCover(shape,x,z){
  if(!shape)return ease((1-Math.sqrt(x*x+z*z))/.45)
  const {axisX,axisZ,shear,lobes,extent}=shape
  if(x*x+z*z>extent*extent)return 0
  const u=x*axisX+z*axisZ,v=z*axisX-x*axisZ-shear*u
  let cover=0
  for(const lobe of lobes){
    const a=u-lobe.u,b=v-lobe.v,q=a*a*lobe.sx+b*b*lobe.sz
    if(q>=1)continue
    const weight=ease((1-q)*1.3)*lobe.gain
    cover+=(1-cover)*weight
  }
  return Math.min(1,cover)
}

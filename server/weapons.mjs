import {relative,fort,mech} from './fleet-pose.mjs'

// Muzzle positions are in the vehicle's own frame. The pilot supplies aim
// only. All barrels, charge time, limits, travel and contacts live here.
// x=0 is the midpoint between both emitters. The cockpit and chase
// camera use the same physical mount, independent of the aim correction.
export function kestrelMount(v,tick,x=0){
  const spin=Math.max(0,Math.min(1,(tick-(v.rollStart??-100))/21))
  const bank=(v.bank||0)+spin*spin*(3-2*spin)*Math.PI*2*(v.rollDirection||1)
  const a=v.pitch||0
  const u=x*Math.cos(bank)+1.82*Math.sin(bank),h=x*Math.sin(bank)-1.82*Math.cos(bank)
  return relative(v,u,4+h*Math.cos(a)+3.18*Math.sin(a),h*Math.sin(a)-3.18*Math.cos(a))
}
export function volley(s,p,v,yaw,pitch,held,focus=26000){
  const k=v?.kind,t=v||p,tool=v?.tool||0
  let origins=[relative(t,0,v?3:1.6,0)]
  if(!v&&p.bootSurface){
    const n=p.bootSurface
    origins=[{...origins[0],x:p.x+n.x*1.6,y:p.y+n.y*1.6,z:p.z+n.z*1.6}]
  }
  let power=v?18:4,depth=power*.62,velocity=v?420:220,size=.64,family='wingorb'
  let cooldown=v?12:7,remaining=v?26000:300,arc=false
  if(k==='Kestrel'){
    origins=[-15.06,15.06].map(x=>kestrelMount(v,s.tick,x))
    power=43;depth=28;velocity=930;size=1.56;cooldown=16
  }else if(mech(k)){
    arc=tool===2
    const heavy=tool===1
    origins=(arc?[1,1,1,1,1,1]:heavy?[1]:[-1,1]).map(n=>relative({...t,yaw},n*3.55,6.2,-3))
    family='titanorb';velocity=arc?64:heavy?255:360;size=arc?.42:heavy?1.38:.8
    power=heavy?46:9;depth=heavy?28:5;remaining=arc?41:26000;cooldown=arc?9:16
  }else if(k==='Anchor'){
    origins=[relative(t,0,3.19,-7.54)]
    family='anchororb';velocity=330;size=.84;power=12;depth=5
  }else if(v&&(fort(k)||k==='Rail'||k==='Base')){
    v.aim=yaw;v.elevation=pitch;v.fired=s.tick
    const fixed=k==='Base',rail=k==='Rail',wide=tool===1,twin=tool===2
    const pivot=rail?relative(t,0,7,-2.6):fixed?relative(t,33.4,16.37,-12.25):relative(t,33.4*.84,32.37,-12.25)
    const barrel=rail?0:62.4024
    origins=(twin?[-1.54,1.54]:[0]).map(x=>relative({...pivot,yaw},x,barrel*Math.sin(pitch),-barrel*Math.cos(pitch)))
    family=rail?'railorb':'fortorb'
    velocity=rail?415:twin?460:205+held*230;size=twin?1.42:1.7+held*1.8
    power=rail?[43,95,9][tool]:twin?9:wide?145*(.65+.35*held):36+16*held
    depth=rail?twin?4:28:twin?4:30+held*(wide?130:50)
    cooldown=twin?16:8
  }
  // Converge the actual barrels at the reticle. Focus only sets direction.
  // The sweep remains authoritative even if cover blocks one wing.
  const range=Number.isFinite(focus)?Math.max(k==='Kestrel'?1:12,Math.min(26000,focus)):26000
  const centre=origins.reduce((c,o)=>({x:c.x+o.x/origins.length,y:c.y+o.y/origins.length,z:c.z+o.z/origins.length}),{x:0,y:0,z:0})
  const salvo=s.nextId
  for(const [i,origin] of origins.entries()){
    const launch=s.tick+(arc?Math.round(i*1.28):0)
    const angle=arc?(i-2.5)*.019:0
    const x=centre.x-origin.x-range*Math.cos(pitch)*Math.sin(yaw)
    const z=centre.z-origin.z-range*Math.cos(pitch)*Math.cos(yaw)
    const y=centre.y-origin.y+range*Math.sin(pitch)
    const twin=origins.length===2
    s.bombs.push({...origin,mode:'plasma',id:s.nextId++,salvo,power,depth,sub:false,
      origin,launch,family,size,arc,source:k,tool,remaining,velocity,yaw:twin?Math.atan2(-x,-z):yaw+angle,pitch:twin?Math.atan2(y,Math.hypot(x,z)):pitch})
  }
  p.cooldown=s.tick+cooldown
}

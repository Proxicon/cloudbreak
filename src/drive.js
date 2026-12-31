// Metres per 50 ms family step. The browser only integrates into a
// temporary pose. Collision, drag, tools and world changes stay on the host.
const dt=1/20
const speed={Kestrel:62,Bubble:13,Sol:10,Meridian:80,Anchor:21,Nova:12}
// Aim forward and reverse along the visor. Strafing stays horizontal, and
// an explicit lift command takes priority even while looking straight down.
export function jetMotion(drive,dt){
  const {yaw=0,pitch=0,move=0,strafe=0,lift=0,boost=false}=drive
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const forward=move*Math.cos(pitch),rise=lift||move*Math.sin(pitch)
  const rate=dt*(boost?43:20)/Math.max(1,Math.hypot(forward,strafe,rise))
  return {dx:rate*(c*strafe-s*forward),dz:-rate*(s*strafe+c*forward),climb:rate*rise}
}
export function displacement(t,drive,steering=false,track){
  const air=t.kind==='Kestrel'||t.kind==='Meridian'
  const yaw=t.kind==='Meridian'?t.yaw:steering?t.yaw-drive.strafe*.04*(track?.grip??1):drive.yaw??t.yaw
  const c=Math.cos(yaw),sn=Math.sin(yaw)
  if(!t.kind&&t.jet)return {yaw,c,sn,...jetMotion({...drive,yaw},dt)}
  const base=steering?9:t.kind?speed[t.kind]:t.vy< -7?15:5
  const rate=dt*base*(drive.boost?(air?3:1.65):1)/Math.max(1,Math.hypot(drive.move,drive.strafe))
  const side=steering?0:drive.strafe
  const travel=track?track.speed*dt:drive.move*rate
  return {yaw,c,sn,dx:rate*c*side-sn*travel,dz:-rate*sn*side-c*travel,climb:drive.lift*rate}
}

// The sight remains free while an extractor holds a target. Only hover
// decouples travel from the sight, and only for the duration of the cut.
export function flightPitch(pitch,cruise,excavating){
  return !cruise&&excavating?0:pitch??0
}

const approach=(from,to,step)=>from+Math.max(-step,Math.min(step,to-from))
export function thrust(v,drive,cruise,excavating=false){
  const start=cruise||drive.move||drive.strafe||drive.lift>0
  if(v.air||start)v.shield=false
  // Keep the skids planted as the doors close and the lift fans spin up.
  v.spool=v.air?1:start?Math.min(1,(v.spool||0)+dt):0
  v.pitch=v.spool===1?flightPitch(drive.pitch,cruise,excavating):0
  v.lifting=drive.lift>0
  v.boost=drive.boost&&!!(cruise||drive.move||drive.strafe||drive.lift)
  if(v.spool<1){
    v.velocity=v.vertical=v.side=0
    return 0
  }
  // A lowered intake is for precise hovering over a small pond. Keep the
  // thrust envelope identical for pilot prediction and authoritative flight.
  const pumping=!!(v.pipe?.open||v.pipe?.length)
  const speed=cruise?(drive.boost?390:185)*(1+.8*drive.move):(pumping?5:drive.boost?147:64)*drive.move
  v.velocity=approach(v.velocity||0,speed,dt*(cruise?88:speed?52:132))
  v.side=approach(v.side||0,cruise?0:drive.strafe*(pumping?5:60),dt*(drive.strafe?42:96))
  const target=drive.lift*(pumping?4:drive.boost?24:12)
  v.vertical=approach(v.vertical||0,target,dt*(target&&target*(v.vertical||0)>=0?12:42))
  return dt*((cruise&&drive.lift?0:v.velocity*Math.sin(v.pitch))+v.vertical)
}

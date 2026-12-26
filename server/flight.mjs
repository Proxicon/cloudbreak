// All quantities in seconds and metres, on the family world's fixed clock.
const dt=1/20
const ramp=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}

export {thrust} from '../src/drive.js'

export function ascent(v,drive,base,deck,underground){
  // Only the forward engine compresses orbital travel. Both vertical
  // controls, neutral pitch and tunnels always disengage the acceleration.
  const enabled=!underground&&v.cruise&&v.pitch>0&&!drive.lift&&v.y>1000
  const envelope=enabled?ramp(v.velocity/140)*ramp((v.y-1000)/1700)*ramp((v.y-base)/400)*
    ramp((Math.sin(v.pitch)-.24)/.56)*ramp((Math.abs(v.y-deck)-65)/1150):0
  v.orbit=enabled?Math.min(envelope,(v.orbit||0)+dt*.35):0
  return dt*v.orbit*2150
}

// Brake at a height determined by closing speed. Lift cancels the landing.
// A step or ordinary jump must never start the automatic pack.
export function flare(p,q,drive,floor,water){
  const wet=water>floor+1.1,base=wet?water:floor,h=p.y-base
  const speed=p.jet?(drive.lift<0?(drive.boost?43:20):0):-(p.vy||0)
  if(drive.lift>0&&p.flare){p.jet=true;p.flare=0;p.vy=0;return false}
  if(!p.flare){
    if(speed<9||h>1.5+speed*speed/150)return false
    p.flare=1
  }
  p.jet=true
  if(p.flare===1){
    p.vy=-Math.min(Math.max(3,speed,-(p.vy||0)),Math.sqrt(150*Math.max(0,h-.85)))
    q.y=Math.max(base+Math.min(h,.85),p.y+dt*p.vy)
    if(q.y<=base+.88){p.flare=2;p.vy=0}
  }else if(p.flare<9){
    p.flare++
    q.y=Math.max(base,p.y)
  }else{
    p.vy=Math.max(-4,(p.vy||0)-dt*12)
    q.y=p.y+dt*p.vy
  }
  if(q.y<=base+.01){
    q.y=wet?base-.85:base
    p.flare=0;p.jet=false;p.swim=wet;p.vy=0
  }
  return true
}

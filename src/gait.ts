// One distance clock for the boots, knee flex and contact sounds. Only the
// small Stride sample crosses the wire. Neither it nor Gait belongs in a save.
type Surface='steel'|'grass'|'step'|'powder'|'paddle'
export type Support=Surface|'air'|'swim'|'jet'
export type Stride={support:Support,steps:number,bearing:number,speed:number}

// These are temporary presentation samples, sent for each pilot at 20 Hz.
// Measure bearing in milliradians, speed in cm/s and progress in ten-thousandths
// of a step. Quantise only the transmitted copy, never the distance clock.
type Packet=[epoch:number,support:Support,steps:number,bearing:number,speed:number,drop?:number]
export function packStride(epoch:number,s:Stride,drop=0):Packet{
  const sample:Packet=[epoch,s.support,Math.round(s.steps*10000),Math.round(s.bearing*1000),Math.round(s.speed*100)]
  if(drop>.001)sample.push(Math.round(drop*1000))
  return sample
}

export function unpackStride([epoch,support,steps,bearing,speed,drop=0]:Packet){
  return {epoch,support,steps:steps/10000,bearing:bearing/1000,speed:speed/100,drop:drop/1000}
}

export function bootSurface(deck:boolean,wet:boolean,snow:boolean,rock:boolean,region:string):Surface{
  if(wet)return 'paddle'
  if(deck)return 'steel'
  if(snow)return 'powder'
  return !rock&&(region==='Grasslands'||region==='Woodland')?'grass':'step'
}

// Count only accepted movement relative to the support. A faster pilot takes
// a longer stride as well as more frequent steps. Angles are in suit space
// (+Z forward, +X to the pilot's left). Water uses a separate stroke cycle.
export function stride(previous:Stride|undefined,support:Support,dx:number,dz:number,yaw:number,dt:number,dy=0):Stride{
  if(previous?.support===support&&!previous.speed&&!dx&&!dz&&!dy)return previous
  if(support==='jet'||support==='air')return {support,steps:.5,speed:0,bearing:0}
  const swim=support==='swim'
  const distance=Math.hypot(dx,dz,swim?dy:0)
  const speed=dt>0?distance/dt:0
  const same=previous&&(previous.support==='swim')===swim
  const length=swim?2.9:Math.min(2.52,.84+.165*speed)
  const steps=(same?previous.steps:.5)+distance/length
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const bearing=dx||dz?Math.atan2(-dx*c+dz*s,-dx*s-dz*c):previous?.bearing??0
  return {support,steps,speed,bearing}
}

export function createGait(){
  return {
    phase:.5,weight:0,speed:0,forward:1,side:0,grounded:false,swim:false,drop:0,
    step:0,impact:0,jump:false,stroke:false,splash:false,compression:0,
    surface:'step' as Surface,
    last:undefined as Support|undefined,steps:.5,vertical:0,load:0,age:0
  }
}

export type Gait=ReturnType<typeof createGait>

// Sample each displayed frame, even in first person. Repeated frames and
// duplicate packets cannot repeat a step. A new timeline starts silently.
export function sampleGait(g:Gait,dt:number,s:Stride,vertical:number,steps=s.steps,direction=s){
  const support=s.support,swim=support==='swim'
  const grounded=support!=='jet'&&support!=='air'&&!swim
  const moving=steps>g.steps&&g.last!==undefined
  const crossed=moving&&Math.floor(steps)>Math.floor(g.steps)
  g.step=grounded&&g.grounded&&crossed?(Math.floor(steps)%2?-1:1):0
  g.stroke=swim&&g.swim&&crossed
  g.splash=swim&&!g.swim&&g.last!==undefined
  g.jump=g.grounded&&support==='air'&&vertical>0
  g.impact=grounded&&(g.last==='air'||g.last==='jet')&&g.vertical<-.95?
    Math.min(1,-g.vertical/8):0
  if(g.impact){g.load=g.impact;g.age=0}
  if(!grounded)g.load=0
  g.age+=dt
  const u=Math.min(1,g.age/.34)
  g.compression=g.load*Math.min(1,u*4)*(1-u*u)*(1-u*u)
  g.phase=steps%2
  g.speed=moving?direction.speed:0
  // Slow excavation already shortens the stride. Keep the support pose
  // strong enough to cancel ground motion even at a walking pace.
  const target=grounded?Math.min(1,g.speed/.9):0
  g.weight+=(target-g.weight)*(1-Math.exp(-dt*22))
  g.forward=Math.cos(direction.bearing)
  g.side=Math.sin(direction.bearing)
  g.grounded=grounded
  g.swim=swim
  if(grounded)g.surface=support
  g.steps=steps
  g.last=support
  g.vertical=vertical
}

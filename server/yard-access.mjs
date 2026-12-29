import {hangar} from './fleet-pose.mjs'

export const atDock=(v,ark)=>v?.kind==='Kestrel'&&v.docked===ark.id&&v.planet===ark.planet&&!v.task&&!v.lock
export const onDeck=(p,ark)=>!p.seat&&!p.jet&&!p.swim&&!p.transit&&hangar(ark,p)&&Math.abs(p.y-ark.y-20)<1
export const present=(g,p)=>onDeck(p,g.s.fleet.meridian)||atDock(g.s.fleet[p.seat],g.s.fleet.meridian)||
  p.seat===g.s.fleet.meridian.id

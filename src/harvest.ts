import type {Hit} from './prospect'

// Capture the face before it is removed. Peers still need its shape during
// the last pull, including a camera that did not see the preceding strike.
export type Harvest=Hit & {progress:number,finished:boolean}
export const harvestTicks=8
export const pulseSeconds=harvestTicks/20
export type Pull={hit:Harvest,scale:number,x:number,y:number,z:number}
export function harvestPulse(hit:Hit):Harvest{
  return {...hit,progress:1-(hit.health-1)/hit.max,finished:hit.health===1}
}

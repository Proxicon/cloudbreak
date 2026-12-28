import {deckFloor} from './deck.ts'
import {fort,local} from '../server/fleet-pose.mjs'

// Resolve on the authoritative poses, before either body moves. Keeping
// the contact local also works across a reload without a saved parent ID.
export function berth(deck,ship){
  if(ship.kind!=='Kestrel'||ship.air||ship.task||ship.docked||ship.carrier||
    ship.lock||ship.planet!==deck.planet)return
  const {x,z}=local(deck,ship),feet=ship.y-deck.y
  const y=deckFloor(x/.84,z,feet)
  if(Math.abs(y-feet)<=.85)return {x,y,z,yaw:ship.yaw-deck.yaw}
}

export function findBerth(fleet,ship){
  if(ship.kind!=='Kestrel'||ship.air)return
  for(const deck of fleet)if(fort(deck.kind)){
    const pad=berth(deck,ship)
    if(pad)return {...pad,deck:deck.id}
  }
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {relative,local} from '../server/fleet-pose.mjs'
import {recordPose,samplePose,deckLinks,sampleDeck} from '../src/crew-motion.js'
import {findBerth} from '../src/deck-berths.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≠ ${b}`)
const berth=(deck,x=22.68,z=34)=>({...relative(deck,x,16,z),yaw:deck.yaw-.62})
const assertOnDeck=(deck,ship)=>{
  const {x,z}=local(deck,ship)
  close(x,22.68)
  close(z,34)
  close(ship.y-deck.y,16)
  close(ship.yaw-deck.yaw,-.62)
}
test('occupied and empty Kestrels stay fixed to the flight deck through reversals until departure',()=>{
  const game=new Game(firstWorld()),deck=game.s.fleet.alpha
  const driver=game.create('Bridge','#6699ae',0),pilot=game.create('Passenger','#aa9988',0)
  const ship=game.s.fleet[pilot.id+'-Kestrel'],quad=game.s.fleet[pilot.id+'-ATV']
  Object.assign(deck,{x:2102,z:1054,y:450,yaw:0,air:true,ramp:false})
  Object.assign(ship,berth(deck),{air:false,afloat:true})
  game.carry(ship)
  function board(p,v){
    game.connect(p.id)
    Object.assign(p,v===deck?relative(v,1,16,33):relative(v,0,0,4))
    game.board(p,v)
    let seq=0
    const act=(op,data)=>game.action(p.id,{seat:v.id,epoch:v.epoch,planet:0,seq:++seq,op,...data})
    act('resume')
    return (lift,strafe=0)=>act('input',{move:0,lift,strafe,yaw:0,pitch:0})
  }
  const fly=board(driver,deck)
  let sit
  for(let i=0;i<80;i++){
    if(i===40)sit=board(pilot,ship)
    const sign=i%20<10?1:-1
    fly(sign,sign)
    sit?.(0)
    game.step()
    assertOnDeck(deck,ship)
    assertOnDeck(deck,quad)
    if(sit)assertOnDeck(deck,pilot)
    assert.equal(ship.afloat,false)
    if(i%20===9)assert.ok(deck.y>470)
  }
  for(let i=0;i<33;i++){fly(0);sit(1);game.step()}
  assert.equal(ship.air,true)
  assert.ok(ship.y>deck.y+17)
  assert.equal(findBerth([deck],ship),undefined)
  const y=ship.y
  fly(-1);sit(1);game.step()
  assert.ok(ship.y>y)
})

test('missing, delayed and repeated frames preserve the same deck pose for hull, pilot and passenger',()=>{
  const deck={id:'delta',kind:'Delta',planet:0,x:85,z:102}
  const ship={id:'K',kind:'Kestrel'},p={id:'p',seat:'K'},r={id:'r',seat:'K'}
  const moving=new Map(),f={fleet:[deck,ship],pilots:[p,r]}
  for(const tick of [1,2,3,3,4,6,7]){
    Object.assign(deck,{y:45+tick*2.4,yaw:tick*.04})
    Object.assign(ship,berth(deck))
    for(const o of [deck,ship,p,r]){
      if(o.seat)Object.assign(o,berth(deck))
      moving.set(o.id,recordPose(moving.get(o.id),o,o.seat?ship:null,tick))
    }
    const links=deckLinks(f,moving)
    assert.equal(links.length,1)
    for(const delta of [-58,-36,-11,0,25,65,115]){
      for(const m of moving.values())samplePose(m,tick*50+delta,.016)
      sampleDeck(links)
      const [a,b]=moving.values()
      assertOnDeck({...a.pos,yaw:a.yaw},{...b.pos,yaw:b.yaw})
      for(const o of f.pilots)close(moving.get(o.id).pos.distanceTo(b.pos),0)
    }
  }
  for(const patch of [{air:true},{task:{kind:'recall'}},{docked:true},{planet:3},{y:deck.y+18}]){
    const free={...ship,...patch}
    assert.equal(deckLinks({...f,fleet:[deck,free]},moving).length,0)
    assert.equal(moving.get(ship.id).moored,false)
  }
})

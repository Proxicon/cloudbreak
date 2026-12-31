// Replay real family commands against a fresh in-memory world. Snapshots
// include the whole fleet, every visited planet and outstanding charges.
import './fixture.mjs'
import assert from 'node:assert/strict'
const {Game,firstWorld}=await import('../server/game.mjs')
const {planet}=await import('../server/land.mjs')

export function flightReplay(){
  const state=firstWorld()
  state.planets[2]=planet(2,-40005532)
  let game=new Game(state)
  const {id}=game.create('Scout','#66aaee',0),shipId=id+'-Kestrel'
  const pilot=()=>game.s.players[id],ship=()=>game.s.fleet[shipId]
  const send=(op,args={})=>game.action(id,{op,seq:game.active.get(id).seq+1,
    seat:pilot().seat,epoch:game.s.fleet[pilot().seat]?.epoch,...args})
  game.connect(id)
  Object.assign(pilot(),{x:ship().x,y:ship().y,z:ship().z+12})
  send('board',{target:shipId})
  send('resume')
  function travel(planet){
    ship().y=1700
    send('warp',{planet})
    assert.equal(ship().planet,planet)
    assert.equal(pilot().planet,planet)
  }
  function reload(){
    const snapshot=structuredClone(game.snapshot())
    game=new Game(snapshot)
    game.connect(id)
    send('resume')
    assert.equal(ship().driver,id)
    assert.equal(pilot().seat,shipId)
  }
  function advance(until,limit){
    for(let i=0;i<limit&&!until();i++)game.step()
    assert.ok(until(),'Timed out waiting for '+until.name)
  }
  return {send,travel,reload,advance,ship,get game(){return game}}
}

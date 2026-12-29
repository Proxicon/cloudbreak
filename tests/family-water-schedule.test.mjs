import test from 'node:test'
import assert from 'node:assert/strict'
import {waterSchedule} from '../server/water-schedule.mjs'

function sample(){
  const game={
    active:new Map([['pilot',{lastCut:80,strike:[60,-4,420]}],['walker',{}],['away',{}]]),
    s:{tick:100,fleet:{craft:{x:15,z:340}},players:{
      pilot:{planet:0,x:0,z:0,y:25,seat:'craft'},
      walker:{planet:0,x:1400,y:15,z:2100},
      away:{planet:2,x:5000,z:4000,y:60}
    }}
  }
  return {game,p:{id:0},flow:{wetCount:950000}}
}

test('an overloaded basin covers both pilots and the tool, reserving regular global pressure solves',()=>{
  const land=sample(),schedule=waterSchedule(land)
  assert.equal(schedule(0,true),undefined)
  for(let i=1;i<=16;i++){
    const result=schedule(4,true)
    if(i%4===0)assert.equal(result,undefined)
    else assert.deepEqual(result,[[15,340],[60,420],[1400,2100]])
  }
  land.game.s.tick+=45
  land.game.s.fleet.craft.z+=20
  assert.deepEqual(schedule(2,false),[[15,360],[1400,2100]])
  for(let i=0;i<20;i++)schedule(0,i%2===1)
  assert.equal(schedule(0,true),undefined)
})

test('other planets, small basins, orbital pilots and an empty server keep full steps',()=>{
  for(const setup of [
    l=>l.p.id=6,l=>l.flow.wetCount=128,l=>l.game.active.clear(),
    l=>{for(const p of Object.values(l.game.s.players))p.y=6500}
  ]){
    const land=sample()
    setup(land)
    assert.equal(waterSchedule(land)(6,true),undefined)
  }
})

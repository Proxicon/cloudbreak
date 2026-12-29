// A reference check, independent of the live server and browser.
import assert from 'node:assert/strict'
import {createSpatialWorld,createCharacterController} from '@gelatin/engine/sim'
import {upperDeck,stairs,bridge,tower,deckFloor} from '../src/deck.ts'

for(const [x,y] of [[0,0],[118000,20000]]){
  const sim=createSpatialWorld({fixedDt:.05,floatingOrigin:true,sectorSize:1024})
  sim.rebaseOrigin([x,y,0])
  const probes=[]
  for(const [id,f] of Object.entries({upperDeck,stairs,bridge,tower})){
    const {minX:l,maxX:r,minZ:b,maxZ:t}=f
    const lo=16+f.y,hi=16+(f.yEnd??f.y)
    const positions=[l,lo,b, r,f.axis==='x'?hi:lo,b, r,hi,t, l,f.axis==='z'?hi:lo,t]
    sim.addBody({id,type:'static',shape:'trimesh',positions,indices:[0,2,1,0,3,2],pos:[x,y,0]})
    for(const u of [.1,.5,.9])for(const v of [.1,.5,.9])probes.push([l+u*(r-l),b+v*(t-b)])
  }
  const hits=sim.raycastBatch(new Float64Array(probes.flatMap(([a,b])=>[x+a,y+32,b])),
    new Float32Array(probes.flatMap(()=>[0,-1,0])),32)
  assert.equal(hits.hitCount,probes.length)
  for(const [i,[a,b]] of probes.entries()){
    assert(Math.abs(32-hits.distances[i]-deckFloor(a,b,32))<.001,'fortress floor at '+[x+a,y,b])
  }

  // Add a thin temporary barrier on the gallery. A 4 m step would tunnel
  // through it if the character controller tested only its final position.
  const top=y+deckFloor(0,0,32)
  sim.addBody({id:'barrier',type:'static',shape:'box',halfExtents:[.1,2,4],pos:[x+4,top+2,0]})
  const pilot=createCharacterController(sim,{pos:[x,top+.05,0],radius:.35,height:1.8})
  const start=sim.snapshot()
  function cross(){
    for(let i=0;i<10;i++){
      pilot.move([80,0,0],.05)
      sim.step(.05)
    }
    assert(Math.abs(pilot.position[0]-x-3.545)<.001)
    return sim.snapshot()
  }
  const end=cross()
  sim.restore(start)
  assert.deepEqual(cross(),end)
  sim.dispose()
  console.log('Fortress',x,y,hits.hitCount,'height probes, swept collision and replay passed')
}

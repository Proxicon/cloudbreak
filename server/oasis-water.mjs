import {network} from '../src/cave-water.ts'
import {tendBank} from './oasis-grove.mjs'

// The server accounts in whole litres. The hydraulic stores use cubic metres.
// A dry ceiling and the planet's default sea height are not pumpable surfaces.
function sample(w,x,z){
  const room=w.passage(x,w.terrain.height(x,z)-.01,z)
  if(room?.top===Infinity&&room.water>room.bottom)return room.water
  const top=w.water(x,z)
  if(!Number.isFinite(top)||top<=-9999||w.ice(x,z)>=top)return -Infinity
  const bed=w.local.lookup(x,z)?.bed??w.terrain.height(x,z)
  return top>bed?top:-Infinity
}
export const water={
  busy(g,id){return !!g.land.get(id)?.solver?.busy},
  level(g,id,x,z){
    const w=g.land.get(id)
    return w&&Number.isFinite(x)&&Number.isFinite(z)?sample(w,x,z):-Infinity
  },
  transfer(g,id,x,y,z,litres,kind){
    const w=g.land.get(id)
    if(!w||![x,y,z,litres].every(Number.isFinite)||Math.abs(litres)>65000)return 0
    const deposit=litres>0,local=w.local
    let requested=Math.floor(Math.abs(litres))
    if(!requested)return 0
    const surface=w.terrain.height(x,z),top=sample(w,x,z)
    if(!deposit&&(!Number.isFinite(top)||kind==='pipe'&&y>top+.001))return 0
    if(deposit&&(w.ice(x,z)>surface||local.rock.floor(x,z)>surface))return 0
    const room=w.passage(x,surface-.01,z)
    const cave=room?.top===Infinity&&room.bottom<surface-.001&&
      (deposit?room.water<surface:room.water>room.bottom)
    if(kind==='valve'){
      const height=Math.max(top,cave?room.bottom:local.lookup(x,z)?.bed??surface)
      requested=Math.min(requested,Math.max(0,Math.floor((y-height)*16000+1e-6)))
      if(!requested)return 0
    }
    // Take the current ordered mirror at a batch boundary. Never overwrite a
    // transfer with a reply to an older sample. Send surface deltas to the
    // coordinator before the next solve. Topology changes need a fresh graph.
    if(w.solver&&!w.solver.acquire())return 0
    let actual=0
    if(cave){
      if(!w.takeGraph())return 0
      w.graph??=network(w.p.caves.slice(),w.terrain,w.p.modules??[],i=>w.noteHead(i),w.ramps)
      const py=Math.min(surface-.01,Math.max(room.bottom+.01,room.water-.001))
      // transfer() samples at y + 0.2. Keep the inlet within its column.
      const at=Math.min(py,Math.floor((surface-.001)/4)*4+3.98)-.2
      const q=deposit?-requested/1000:requested/1000
      const amount=w.graph.transfer(x,at,z,q)??0
      actual=-amount
      if(actual){w.hasWetCaves=true;w.wetRevision++}
    }else{
      const q=(deposit?-requested:requested)/1000
      const before=local.lookup(x,z)
      // Untouched ocean cells are prescribed sources. Finite pools always
      // exchange with the local solver, including below datum on dry worlds.
      if(!before&&!local.inland&&local.owns(x,z)&&!deposit&&surface<.6)return -requested
      actual=-w.exchange(x,z,q)
      if(actual)w.solver?.pour(x,z,-actual)
    }
    if(!actual)return 0
    // Return fractions under a litre to the same cell, never to a rounded tank.
    const whole=Math.sign(actual)*Math.floor(Math.abs(actual)*1000+1e-7)
    const tail=actual-whole/1000
    if(Math.abs(tail)>1e-10){
      if(cave)w.graph.transfer(x,Math.max(room.bottom+.01,room.water-.001)-.2,z,tail)
      else {w.exchange(x,z,tail);w.solver?.pour(x,z,tail)}
    }
    if(!whole)return 0
    w.p.poolRev=(w.p.poolRev??0)+1
    if(whole>0)tendBank(g,id,x,z)
    return whole
  }
}

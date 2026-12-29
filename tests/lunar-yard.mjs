// Optional populated approach for the disposable flight fixtures. The
// plateau coordinates use the stock lunar seed, with space for both hulls.
import {newOutposts,postPlace,padTerrain} from '../src/outpost.ts'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

export const outpost=process.env.LUNAR_OUTPOST
assert(!outpost||['near','far'].includes(outpost),'Use LUNAR_OUTPOST=near or far')

export function flightYard(game,pilot){
  const family=!!game,actor=pilot??'solo'
  const far=outpost==='far',x=far?32520:48,y=far?176.75:64.5
  const w=game?.world(7),modules=[],state=newOutposts()
  function add(k,x,y,z,r=0){
    const uid=family?'part-'+game.s.nextId++:randomUUID()
    const m={x,y,z,k,r,hp:170,open:false,lunar:true,material:k===14?'titanium':'stone',uid}
    if(family){
      const id='base-'+game.s.nextId++
      game.s.industry.bases[id]={id,owner:pilot,planet:7,shared:false,build:false}
      Object.assign(m,{owner:pilot,base:id})
      if(k===12)game.s.industry.stores[uid]={stock:{},shared:false}
    }
    modules.push(m)
    postPlace({actor,modules,state,planet:7,pos:m},m)
    return m
  }
  const beacon=add(13,x-96,far?179:64.5,0)
  const site=state.sites[0]
  site.name=far?'Horizon Foundry':'Rille Foundry'
  site.tier=2
  const pad=add(14,x,y,0)
  const shop=far?177:65
  for(let col=0;col<5;col++)for(let row=0;row<2;row++){
    const a=x-84+12*col,b=-48+12*row
    add(0,a,shop,b)
    if(!row){add(1,a,shop,b);add(2,a,shop,b);add(3,a,shop,b)}
    if(!col||col===4)add(1,a,shop,b,!col?1:3)
  }
  site.mill=add(11,x-60,shop+.2,-48).uid
  site.intake={ilmenite:1800}
  for(let n=0;n<5;n++)add(12,x-84+n*12,shop+.2,-36)
  assert.equal(site.members.length,modules.length)
  if(family){
    assert(padTerrain(pad,(a,b)=>w.floor(a,b)),'Fixture pad needs level rock')
    game.s.schema=8
    w.p.modules=modules
    game.s.industry.outposts=state
  }
  return {modules,state,pad,beacon,far}
}

// Run synchronously before the first frame at the belt. Put the modules in
// the remembered world, leaving first presentation and upload for approach.
export function rememberYard(yard){
  const q=window.cloudbreakQA,t=q.trip
  t.travel(7,false,false,true)
  t.travel(0,false,false,true)
  t.state.sea.worlds[7].ground.modules=yard.modules
  q.industry.markChanged()
  const supply=q.industry.snapshot()
  supply.outposts=yard.state
  q.industry.restore(supply)
  if(q.industry.outpostFlight()?.id!==yard.beacon.uid)throw Error('Missing outpost selection')
}


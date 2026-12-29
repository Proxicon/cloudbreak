// Optional populated approach for the disposable flight fixtures. The
// plateau coordinates use the stock lunar seed, with space for both hulls.
import {newOutposts,postPlace,padTerrain} from '../src/outpost.ts'
import assert from 'node:assert/strict'

export const outpost=process.env.LUNAR_OUTPOST
assert(!outpost||['near','far'].includes(outpost),'Use LUNAR_OUTPOST=near or far')

export function flightYard(game,pilot){
  const far=outpost==='far',x=far?32520:48,y=far?176.75:64.5
  const w=game.world(7),modules=[],state=newOutposts()
  function add(k,x,y,z,r=0){
    const uid='part-'+game.s.nextId++,base='base-'+game.s.nextId++
    const m={x,y,z,k,r,hp:170,open:false,lunar:true,material:k===14?'titanium':'stone',uid,owner:pilot,base}
    game.s.industry.bases[base]={id:base,owner:pilot,planet:7,shared:false,build:false}
    if(k===12)game.s.industry.stores[uid]={stock:{},shared:false}
    modules.push(m)
    postPlace({actor:pilot,modules,state,planet:7,pos:m},m)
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
  assert(padTerrain(pad,(a,b)=>w.floor(a,b)),'Fixture pad needs level rock')
  game.s.schema=9
  w.p.modules=modules
  game.s.industry.outposts=state
  return {modules,state,pad,beacon,far}
}

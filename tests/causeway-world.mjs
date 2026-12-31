// Synthetic geometry only. This never opens a player database. Use the
// measured totals from #136 without needing the original terrain or pilots.
import assert from 'node:assert/strict'
import {cell} from '../src/flow.ts'
import {packCaves} from '../server/cave-runs.mjs'

export function causewayState(state){
  // Seed before Game assigns module identities. Habitats exercise the
  // coordinator's door / pressure path even when nobody edits the habitat.
  state.planets[0].modules=Array.from({length:25},(_,i)=>({
    k:1,r:0,x:500+(i%5)*12,z:1070+Math.floor(i/5)*12,y:12,hp:100,open:false
  }))
  state.planets[2]={id:2,seed:-84477232,changes:[],buildings:[],
    ice:structuredClone(state.planets[0].ice),revision:0}
  return state
}

// As in family-load-server, a 20 m wide blind gallery runs 200 m inland
// from the seabed. Leave its roof intact. Only the network pilot can open
// it. Gauges at the floor of each shaft are stable journal indices.
export function gallery(home){
  const rows=[],gauges=[]
  for(let i=0;i<=50;i++)for(let k=-2;k<=2;k++){
    const x=160+k,z=946-i
    if(!k&&i%10===0)gauges.push(rows.length)
    const high=i&&i%10===0&&!k?Math.ceil(home.terrain.height(4*x+2,4*z+2)/4):-1
    for(let y=-3;y<high;y++)rows.push([x,y,z,-10000])
  }
  return {rows,gauges}
}

function shore(world,count,wet,maxDepth){
  const side=Math.floor(Math.sqrt(count))
  for(let i=0;i<count;i++){
    const x=10002+4*(i%side),z=9002+4*Math.floor(i/side)
    const c=world.local.ensure(x,z)
    if(i<wet){
      const h=maxDepth*(.54+.45*Math.cos(x*.072)*Math.cos(z*.13))
      Object.assign(c,{bed:.6-h,h:h+.04*Math.sin(x*.1+z*.16),wet:1,lid:false})
    }else if(!c.lid)Object.assign(c,{bed:Math.max(3,c.bed),h:0,wet:0})
  }
}

export function causewayWorld(game,small){
  const home=game.world(0),cold=game.world(2),{rows,gauges}=gallery(home)
  shore(home,small?420:43222,small?100:9980,161)
  shore(cold,small?530:53223,small?320:32169,368)
  const state=game.snapshot(),p=state.planets[0]
  // Write the existing run format directly. The seed process need not
  // materialise another 4.7 million objects before booting the real game.
  const runs=packCaves(rows),ramps=[]
  const columns=(small?4096:795714)-255
  const target=small?24000:4725762,wet=small?4096:809365
  let remaining=target-rows.length,water=wet
  for(let i=0;i<columns;i++){
    const x=2000+Math.floor(i/900),z=1000+i%900,y=-130
    const n=Math.ceil(remaining/(columns-i)),count=Math.min(n,water)
    if(count)runs.push(x,y,z,(y+count)*4-.25,count)
    if(!count&&i>=columns-(small?128:63539)){
      // A second blind cut in the same column, separated by intact rock.
      runs.push(x,y,z,-10000,n-2,x,y+10,z,-10000,2)
    }else if(count<n)runs.push(x,y+count,z,-10000,n-count)
    if(i<(small?256:75959))ramps.push([x,y,z,y*4+.25,.025,0])
    remaining-=n;water-=count
  }
  assert.equal(remaining,0)
  assert.equal(water,0)
  p.caves={runs};p.gradeVersion=1;p.ramps=ramps
  // A distant surface basin and a second offshore patch keep real surface
  // work in flight during the pressure test, as in tests/large-world.mjs.
  const cells=[],sources=[],total=small?6000:928680,coast=small?70:7771
  for(let i=0;i<total;i++){
    const ocean=i>=total-coast
    const x=ocean?1100+i%71:-15+i%580,z=ocean?960+Math.floor((i-total+coast)/71):-1150+Math.floor(i/580)
    const h=home.terrain.vertex(x,z)
    cells.push(cell(x*4,z*4),Math.max(.04,(ocean?.6:20)-h+.005*Math.sin(x+z)))
  }
  for(let i=0;i<(small?120:13667);i++)sources.push(cell((1100+i%144)*4,(1070+Math.floor(i/144))*4))
  p.flood={ticks:1,version:1,cells,sources}
  return {state,gauges,target,wet,columns:columns+255,runs:runs.length/5,ramps:ramps.length,
    inland:total,sources:sources.length,modules:p.modules.length}
}

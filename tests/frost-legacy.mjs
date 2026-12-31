import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {TerrainData}=await import('./qa-terrain-data.mjs')
q.reset(2841)
const t=q.trip,v=q.valley
t.board()
t.travel(2)
const s=q.snapshot(),e=s.expedition,g=e.visit,z=650
delete g.waterVersion
const land=new TerrainData(g.seed,v.homeData())
let x=0
while(x<8000&&land.height(x,z)>-40)x+=20
assert(x<8000)
const before=land.height(x,z)
land.raw=(raw=>(x,z)=>raw(x,z,false,false,true))(land.raw.bind(land))
const original=land.height(x,z)
e.pads.push([x,original,z])
assert.equal(q.checkpointIssue(s),'')
q.restore(s)
assert(Math.abs(v.bedAt(x,z)-original)<.001)
assert.equal(g.waterVersion,undefined)
const after=q.snapshot()
assert.equal(after.expedition.visit.waterVersion,1)
assert.equal(q.checkpointIssue(after),'')
q.restore(after)
assert(Math.abs(v.bedAt(x,z)-original)<.001)
t.travel(0)
const away=q.snapshot()
delete away.expedition.sea.worlds[2].ground.waterVersion
away.expedition.sea.worlds[2].ground.edits={}
q.restore(away)
t.travel(2)
assert(Math.abs(v.bedAt(x,z)-original)<.001)
console.log('Active and departed legacy Frostfall pad restored, no re-migration',x,original,before)

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localPacket,receiveLocal} from '../server/local-water.mjs'
import {cell} from '../src/planet-fluids.js'

const make=(x,h)=>({x,z:2,bed:-2,h,pack:0,wet:1,foam:.2,e:0,s:0,lid:false,sea:false,north:0,west:0,u:0,v:1})
const grid=(...cells)=>({water:new Map(cells.map(c=>[cell(c.x,c.z),c])),tick:1,restored:0,revision:0})

test('recycling the worker mirror does not detach or overwrite a save',()=>{
  const src=grid(make(2,1),make(6,2)),dest=grid()
  const first=localPacket(src),save=localPacket(src)
  receiveLocal(dest,first,false)
  const data=structuredClone(first.rows,{transfer:[first.rows.buffer]})
  assert.equal(first.rows.byteLength,0)
  src.water.get(cell(6,2)).h=0
  const next=localPacket(src,data)
  assert.equal(next.rows,data)
  receiveLocal(dest,next,false)
  assert.equal(dest.water.get(cell(6,2)).h,0)
  assert.equal(save.rows[18],2)
  src.water.set(cell(10,2),make(10,3))
  assert.equal(localPacket(src,data).rows.length,45)
})

test('cache follows row order, later ground edits and save replacement',()=>{
  const dest=grid(make(2,0),make(6,0))
  receiveLocal(dest,localPacket(grid(make(2,2),make(6,1))),false)
  const newer=dest.water.get(cell(6,2))
  newer.bed=-7
  receiveLocal(dest,localPacket(grid(make(6,3),make(2,4))),true)
  assert.equal(newer.bed,-7)
  assert.equal(newer.h,3)
  assert.equal(dest.water.get(cell(2,2)).h,4)
  dest.water.clear()
  dest.restored++
  receiveLocal(dest,localPacket(grid(make(6,5),make(2,0))),false)
  assert.equal(newer.h,3)
  assert.equal(dest.water.get(cell(6,2)).h,5)
  assert.equal(dest.water.get(cell(2,2)).h,0)
})

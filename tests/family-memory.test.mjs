import {test} from 'node:test'
import assert from 'node:assert/strict'
import {excavationMemory} from '../server/excavation-memory.mjs'
import {waterLink} from '../server/water-link.mjs'
import {network} from '../src/cave-water.ts'
import {Game,firstWorld,cutterPose} from '../dist-server/index.mjs'

const MiB=1024*1024

test('cave faces keep insertion order across a page boundary and a repeated legacy row',()=>{
  const rows=Array.from({length:1023},(_,i)=>[100+i,0,0,-10000])
  rows.push([0,0,0,-10000])
  const land={height:()=>32}
  const graph=network(rows,land,[])
  const faces=(g,i)=>Array.from({length:g.degree(i)},(_,j)=>g.faceAt(i,j))
  for(const p of [[1,0,0],[0,0,-1],[0,-1,0],[-1,0,0],[0,0,1],[0,1,0]])graph.append([...p,-10000])
  const ring=[1024,1025,1026,1027,1028,1029]
  assert.deepEqual(faces(graph,1023),ring)
  for(const i of ring)assert.deepEqual(faces(graph,i),[1023])
  const restored=network([...rows,[1,0,0,-10000]],land,[])
  assert.deepEqual(faces(restored,1023),[...ring,1030])
  for(const i of ring)assert.deepEqual(faces(restored,i),[1023])
})

test('pressure readers retain sparse, appended and dried rows through bitmap growth',()=>{
  const land=new Game(firstWorld()).world(0)
  const fast=waterLink(),slow=waterLink()
  const frame=(tick,send=fast)=>{
    const f={tick}
    send(f,land,{x:0,z:0})
    return f
  }
  const publish=(i,head)=>{
    land.p.caves[i][3]=head
    land.noteHead(i)
    land.wetRevision++
  }
  land.append(Array.from({length:1024},(_,i)=>[i%32,-3,i>>5,-10000]))
  assert.deepEqual(frame(0),{tick:0})
  publish(1023,-9)
  publish(31,-10)
  const first={tick:2,waterRuns:[31,1,0,1023,1,1],waterHeads:[-10,-9]}
  assert.deepEqual(frame(2),first)
  assert.deepEqual(frame(2,slow),first)
  land.append([[32,-3,0,-10000],[32,-3,1,-10000]])
  publish(1024,-9)
  assert.deepEqual(frame(4),{tick:4,waterRuns:[31,1,0,1023,2,1],waterHeads:[-10,-9]})
  publish(31,-10000)
  const latest={tick:6,waterHeads:[-10000,-9]}
  assert.deepEqual(frame(6),latest)
  assert.deepEqual(frame(6,slow),{...latest,waterRuns:[31,1,0,1023,2,1]})
  assert.deepEqual(frame(8),{tick:8})
  const restored=new Game(structuredClone(land.game.snapshot())).world(0)
  assert.equal(restored.knownHeads.length,0)
  assert.deepEqual(restored.p.caves,land.p.caves)
})

test('excavation checks allocatable heap and guest RAM independently',()=>{
  // A checkpoint peak on a disposable two-million-row Home occupied 67%
  // of the heap while leaving room for another cut.
  const peak={used_heap_size:628*MiB,heap_size_limit:932*MiB,total_available_size:247*MiB}
  assert.equal(excavationMemory(peak,3072*MiB).blockedBy,null)
  const large={heap_size_limit:4096*MiB,total_available_size:750*MiB}
  const {reserve,blockedBy}=excavationMemory(large,3072*MiB)
  assert.equal(blockedBy,null)
  assert.equal(reserve,512*MiB)
  assert.equal(excavationMemory({...large,total_available_size:reserve-1},3072*MiB).blockedBy,'heap')
  assert.equal(excavationMemory(large,reserve-1).blockedBy,'ram')
  assert.equal(excavationMemory(large,0).blockedBy,'ram')
})

test('a refused bore or cutter clears without a retry and water keeps advancing',t=>{
  const game=new Game(firstWorld()),land=game.world(0)
  const pilot=game.create('Survey','#6699ae',0)
  game.connect(pilot.id)
  const at={x:1102,y:-204,z:354}
  const cut=()=>land.excavate(cutterPose('Pilot',at,0,0))
  const drill=()=>land.drill({...at,yaw:0,pitch:0,power:4})
  const paused=()=>game.frame(pilot.id).excavationFull
  let ram=0
  t.mock.method(process,'availableMemory',()=>ram)
  assert.equal(drill(),false)
  assert.equal(paused(),true)
  assert.equal(cut(),'Drilling paused to protect saves')
  assert.equal(land.cells.size,0)
  const start=land.p.hydro.ticks
  for(let i=0;i<20;i++)game.step()
  assert.equal(paused(),true)
  ram=3072*MiB
  for(let i=0;i<20;i++)game.step()
  assert.equal(paused(),false)
  assert.equal(land.p.hydro.ticks,start+20)
  assert.equal(cut(),'cut')
  assert.ok(land.cells.size>0)
  ram=0
  assert.equal(cut(),'Drilling paused to protect saves')
  ram=3072*MiB
  assert.equal(drill(),true)
  assert.equal(paused(),false)
})

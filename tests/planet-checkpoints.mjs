// Disposable solo checkpoint, alternating between a frozen and a hot world.
import {q} from './fixture.mjs'
import assert from 'node:assert/strict'

q.reset(2841)
const t=q.trip
t.board()
t.travel(2)
const snow=q.fluids().ensure(2,2)
snow.pack=.01
q.fluids().precipitation=.16
q.fluids().thaw(snow,.005)
t.travel(4)
q.fluids().rock.add(2,2,4,12,false,.8,1,.59)
q.fluids().rock.injected=1.8*16
const save=structuredClone(q.snapshot())
assert.equal(save.version,8)
assert.equal(q.checkpointIssue(save),'')
const broken=structuredClone(save)
broken.expedition.sea.worlds[2].ground.fluids.water[0][3]=Infinity
assert.ok(q.checkpointIssue(broken))
const overlap=structuredClone(save)
overlap.expedition.visit.fluids.lava.push([2,2,8,12,0,0,0,0])
assert.ok(q.checkpointIssue(overlap))
q.restore(save)
assert.equal(q.fluids().rock.layers[0].heat,.59)
assert.ok(q.fluids().rock.solid(2,4.3,2))
t.travel(2)
const cell=q.fluids().lookup(2,2)
assert.equal(cell.pack,.005)
q.fluids().thaw(cell,.005)
assert.equal(cell.h*16000,160)
t.travel(4)
assert.ok(q.fluids().rock.mine(2,4,2,1))
q.restore(structuredClone(q.snapshot()))
assert.equal(q.fluids().rock.layers[0].rock,0)
assert.equal(q.fluids().rock.mined,16)
assert.equal(q.checkpointIssue(q.snapshot()),'')
console.log('Active and away fluid records survived travel, thaw, excavation and two restores')

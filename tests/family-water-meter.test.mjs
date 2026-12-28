import {test} from 'node:test'
import assert from 'node:assert/strict'
import {waterMeter} from '../src/metrics.js'

test('water rate counts received solves over wall time, including stalls and planet changes',()=>{
  const sample=waterMeter()
  let reading
  for(let i=0;i<=60;i++)reading=sample(1000,i*20,0,{seconds:i,steps:10*i})
  assert.equal(reading,'Water 600/min · 0.0 s behind')
  for(let i=61;i<=90;i++)reading=sample(1000,i*20,0,{seconds:60,steps:600})
  assert.equal(reading,'Water 300/min · 30.0 s behind')
  assert.match(sample(1000,1820,2,{seconds:90,steps:900}),/sampling/)
  assert.match(sample(1000,0,2,{seconds:0,steps:0}),/sampling/)
  assert.equal(sample(1000,20,2,undefined),'')
})

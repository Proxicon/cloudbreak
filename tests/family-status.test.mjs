import {test} from 'node:test'
import assert from 'node:assert/strict'
import {replaceStatus} from '../server/status-file.mjs'

test('a Windows status reader can release the file without stopping the family clock',async()=>{
  let attempts=0
  await replaceStatus('status.json',async(from,to)=>{
    assert.equal(from,'status.json.tmp')
    assert.equal(to,'status.json')
    if(++attempts<3)throw Object.assign(new Error('busy'),{code:'EPERM'})
  },'win32')
  assert.equal(attempts,3)
})

test('status replacement retries are bounded and other errors propagate immediately',async()=>{
  for(const [platform,code,limit] of [['win32','EBUSY',5],['win32','ENOENT',1],['linux','EPERM',1]]){
    const error=Object.assign(new Error(code),{code})
    let attempts=0
    await assert.rejects(replaceStatus('status.json',async()=>{attempts++;throw error},platform),e=>e===error)
    assert.equal(attempts,limit)
  }
})

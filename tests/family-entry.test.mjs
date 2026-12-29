import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:net'
import {request} from 'node:http'
import {once} from 'node:events'
import {firstWorld,run,store} from '../dist-server/index.mjs'

test('one crew page, isolated preview mount and a bounded HTTP drain before checkpoint',async t=>{
  assert.ok(!existsSync('dist/index.html'))
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-entry-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const probe=createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  await new Promise(done=>probe.close(done))
  const world=firstWorld()
  store(dir,{admin:'unused',world}).close()
  const host='127.0.0.1:'+port,base='http://'+host,preview='/__flood-preview/'
  const server=await run(dir,port,'https://'+host,{preview:true})
  let closed=false
  try{
    const page=await (await fetch(base+preview)).text()
    assert.match(page,/Cloudbreak · Flood preview/)
    assert.match(page,/\.\/assets\/crew-/)
    for(const alias of ['index.html','crew.html'])assert.equal(await (await fetch(base+preview+alias)).text(),page)
    assert.equal((await fetch(base+'/')).status,400)
    assert.equal((await fetch(base+'/health')).status,400)
    const pending=request(base+preview+'api/status',{method:'POST',
      headers:{Origin:'https://'+host,'Content-Type':'application/json'}})
    pending.on('error',()=>{})
    t.after(()=>pending.destroy())
    await new Promise((resolve,reject)=>pending.write('{',err=>err?reject(err):resolve()))
    const tick=(await (await fetch(base+preview+'health')).json()).tick
    let timedOut=false
    const timeout=setTimeout(()=>{timedOut=true;pending.destroy()},6000)
    try{
      await server.close()
      closed=true
      assert.equal(timedOut,false,'HTTP drain required intervention by the client')
    }finally{clearTimeout(timeout)}
    const db=store(dir)
    try{
      const saved=db.read()
      assert.equal(saved.id,world.id)
      assert.ok(saved.tick>=tick)
    }finally{db.close()}
  }finally{if(!closed)await server.close()}
})

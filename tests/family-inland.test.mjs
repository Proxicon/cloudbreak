import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {inlandKernel} from '../server/inland.mjs'
import {basin,cell} from '../src/flow.ts'

test('a deep Home bank cut admits an early surge without creating water',()=>{
  const land=new Game(firstWorld()).world(0)
  const x=808,z=480,key=cell(x,z)
  assert.ok(land.dig(x,z,44,36))
  const flow=land.flow
  const volume=()=>[...flow.wet.values()].reduce((total,d)=>{
    assert.ok(d>=0)
    return total+16*d
  },0)
  const start=volume()
  assert.ok(start>0&&!flow.wet.has(key),'the cut retains the river but starts dry at its centre')
  for(let tick=1;tick<=20;tick++){
    flow.step()
    assert.ok(Math.abs(volume()-start-16*flow.supplied)<1e-6)
    const d=flow.depthAt(key)??0
    if(tick===1)assert.equal(d,0)
    if(tick===6)assert.ok(d>.003,'the front should arrive within 600 ms')
    if(tick===10)assert.ok(d>1.3&&d<2,'depth after one second')
    if(tick===20)assert.ok(d>4.5&&d<6,'depth after two seconds')
  }
})

test('bundled inland flow preserves journal, budget and spill order across a moving fringe and reload',()=>{
  assert.equal(inlandKernel(),undefined)
  const kernel=new Game(firstWorld()).world(0).flow.kernel
  assert.ok(kernel)
  let recorded=false,fringes=0,ran=0,tail=false
  const monitor={
    ...kernel,
    run(wet,interior,neighbors,edge,keys,spills,limit){
      const before=spills?.length
      const end=kernel.run(wet,interior,neighbors,(i,s)=>{
        fringes++
        edge(i,s)
      },keys,spills,limit)
      if(end>0){
        ran++
        if(spills&&before<limit&&spills.length>=limit)recorded=true
        if(end<wet.length)tail=true
      }
      return end
    }
  }
  let open=false
  const bed=(x,z)=>{
    if(x>=2400&&x<2528&&z>=4100&&z<=4200)return -3
    if(x>=1400&&x<1920&&z>=-800&&z< -260)return ((x-z)%17)/16
    if(open&&x>=1376&&x<1400&&z>=-788&&z< -700)return -1
    return 8
  }
  const swell=(x,z,t)=>Math.sin(x+z+t)*.32
  const a=basin(bed,undefined,swell),b=basin(bed,undefined,swell,monitor)
  const restore=s=>{a.restore(s);b.restore(s)}
  function compare(t,limit){
    const x=[],y=[]
    a.step(x,t/10,limit);b.step(y,t/10,limit)
    assert.deepEqual(y,x)
    assert.deepEqual(b.packet(),a.packet())
    assert.equal(b.supplied,a.supplied)
  }

  const inland=[],coast=[],sources=[]
  for(let x=2400;x<2528;x+=4){
    sources.push(cell(x,4100))
    for(let z=4104;z<=4200;z+=4)coast.push(cell(x,z),1.65)
  }
  // Three passes scramble the physical neighbours while preserving the
  // same logical inputs. Include donors immediately below the cutoff.
  for(let pass=0;pass<3;pass++)for(let i=pass;i<76*76;i+=3){
    const k=cell(1400+4*(i%76),-800+4*Math.floor(i/76))
    inland.push(k,[0,.000003,.000005,.7,1.8,4][i%6])
  }
  restore({version:1,ticks:1,cells:[...inland,...coast],sources})
  for(let t=0;t<12;t++){
    if(t===3){
      open=true
      for(const s of [a,b])s.breach(1400,-744,56)
    }
    if(t===5)for(const s of [a,b]){
      s.push(1440,-724,.2,.17)
      s.exchange(1456,-740,1.4)
      s.exchange(1876,-308,-23)
    }
    if(t===8){
      const p=a.snapshot()
      const reversed=[]
      for(let j=p.cells.length-2;j>=0;j-=2)reversed.push(p.cells[j],p.cells[j+1])
      restore({...p,cells:reversed})
    }
    compare(t,[0,7,1280,undefined][t%4])
  }
  assert.ok(ran>5&&fringes>0&&tail&&recorded,JSON.stringify({ran,fringes,tail,recorded}))
  // Force a larger memory layout and then reuse it for a shorter journal.
  const large=[]
  for(let x=1400;x<1920;x+=4)for(let z=-800;z< -260;z+=4)large.push(cell(x,z),1+(x+z)%7)
  for(const cells of [large,inland]){
    restore({version:1,ticks:2,cells,sources:[]})
    for(let t=0;t<4;t++)compare(t,1280)
  }
})

test('native views preserve live cave discharges and source credits through growth',()=>{
  const kernel=new Game(firstWorld()).world(0).flow.kernel
  let resized=0,committed=0
  const monitor={
    ...kernel,
    bind(target,used,depth,bed,delta){
      if(depth instanceof Float64Array)resized++
      return kernel.bind(target,used,depth,bed,delta)
    },
    commit(n){committed++;return kernel.commit(n)}
  }
  const bed=(x,z)=>x>=1200&&x<1600&&z>=0&&z<=320?0:3
  const source=(x,z)=>x===1200&&z===120
  const js=basin(bed,source),fast=basin(bed,source,undefined,monitor)
  const cells=[]
  for(let i=0;i<5000;i++)cells.push(cell(1204+4*(i%80),4*Math.floor(i/80)),.03+(i%5)/16)
  for(const s of [js,fast])s.restore({version:1,ticks:0,cells,sources:[cell(1200,120)]})
  for(let t=0;t<10;t++){
    if(t===2)for(const s of [js,fast]){
      // Append while the old field is live. Each isolated discharge
      // also creates four new dry slots the first time it is linked.
      for(let i=0;i<3100;i++)s.exchange(-5000+12*(i%100),12*Math.floor(i/100),-3)
    }
    for(const s of [js,fast])s.step([],t*.1,1280)
    assert.deepEqual(fast.packet(),js.packet())
  }
  assert.ok(resized>=2&&committed>5,JSON.stringify({resized,committed}))
})

test('shared inland lanes keep ordered debits through spill cutoff, growth and reseeding',async t=>{
  const kernel=new Game(firstWorld()).world(0).flow.kernel
  kernel.parallel()
  t.after(()=>kernel.close())
  let cut=false
  const width=368,count=width*width
  const bed=(x,z)=>x<1200&&!cut?12:((x+z)%13)/16
  const ref=basin(bed),actual=basin(bed,undefined,undefined,kernel)
  const cells=[]
  // Stride the journal to place adjoining faces in opposite lanes.
  // Include zero and near-cutoff donors, dry slots and a coastal fringe.
  for(let n=0;n<count;n++){
    const i=n*1117%count
    cells.push(cell(1200+4*(i%width),1920+4*Math.floor(i/width)),i%23===1?.000003:(i%19)/7)
  }
  const seed={version:1,ticks:0,cells,sources:[]}
  for(const flow of [ref,actual])flow.restore(seed)
  for(let k=0;k<7;k++){
    cut=k>=2
    for(const flow of [ref,actual]){
      if(k===2)flow.breach(1200,2500,65)
      if(k===3){
        for(let i=0;i<9000;i++)flow.exchange(-5000+12*(i%100),12*Math.floor(i/100),-3)
      }
      if(k===5)flow.restore(seed)
    }
    const expected=[],observed=[],limit=[0,11,1280,4,0,13,1280][k]
    ref.step(expected,k*.1,limit)
    actual.step(observed,k*.1,limit)
    assert.deepEqual(observed,expected)
    const a=actual.packet(),b=ref.packet()
    assert.equal(Buffer.compare(Buffer.from(a.cells.buffer),Buffer.from(b.cells.buffer)),0,'step '+k)
    assert.equal(a.inflow,b.inflow)
    assert.equal(a.outflow,b.outflow)
  }
  // No new work should be required to let a parked helper exit. A
  // forced worker termination reports a nonzero exit and fails close.
  await kernel.close()
})

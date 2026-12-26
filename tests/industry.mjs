import {test} from 'node:test'
import {moduleFloor} from '../src/modules.ts'
import assert from 'node:assert/strict'
import {craft,transfer,addStock,validSupplies,validStock,buildCost,spanParts,materials,hitModule,missing,spend,MAX_STACK} from '../src/industry.ts'

test('personal stock is spent first, a missing ingredient rolls back all deductions',()=>{
  const pack={ironOre:1},store={ironOre:3}
  assert.equal(craft([pack,store],'iron',false),false)
  assert.equal(craft([pack,store],'iron',true),true)
  assert.deepEqual(pack,{iron:1})
  assert.deepEqual(store,{ironOre:2})
  const cost=buildCost(4,'iron')
  assert.deepEqual(cost,{iron:3})
  assert.deepEqual(missing([pack,pack,store],cost),{iron:2})
  assert.equal(spend([pack,pack,store],cost),false)
  assert.deepEqual(pack,{iron:1})
  assert.deepEqual(store,{ironOre:2})
  assert.equal(transfer(store,pack,'ironOre',2),true)
  assert.deepEqual(store,{})
  assert.deepEqual(pack,{iron:1,ironOre:2})
})
test('crafting and storage reject invalid counts, full stacks and invented IDs',()=>{
  const full={iron:MAX_STACK},bag={ironOre:2}
  assert.equal(craft([full,bag],'iron',true),false)
  assert.equal(craft([bag],'constructor',true),false)
  for(const n of [NaN,Infinity,-1,0,.5,3,MAX_STACK+1]){
    assert.equal(transfer(bag,full,'ironOre',n),false)
    assert.equal(validStock({stone:n}),n===3)
  }
  assert.equal(addStock(bag,'__proto__',1),false)
  assert.equal(addStock(full,'iron',1),false)
  assert.deepEqual(bag,{ironOre:2})
  assert.deepEqual(full,{iron:MAX_STACK})
  const save={stock:bag,stores:{'locker-Alpha':full},time:70}
  assert.ok(validSupplies(save))
  assert.ok(!validSupplies({...save,time:-1}))
  assert.ok(!validSupplies({...save,stores:{'invalid':full}}))
  assert.ok(!validSupplies({...save,stock:{coal:1}}))
})
test('star alloy needs all four worlds, each missing input prevents a charge',()=>{
  const stock={titanium:1,cobalt:1,tungsten:1,crystal:1}
  for(const ingredient in stock){
    const bag={...stock}
    delete bag[ingredient]
    const original={...bag}
    assert.equal(craft([bag],'alloy',true),false)
    assert.deepEqual(bag,original)
  }
  assert.ok(craft([stock],'alloy',true))
  assert.deepEqual(stock,{alloy:2})
})
test('walls follow every orientation, pay by length and retain partial health until repaired',()=>{
  for(let r=0;r<4;r++){
    const selection={x:12,y:-17,z:-12,k:1,r,width:5,material:'timber'}
    const walls=spanParts(selection)
    assert.equal(new Set(walls.map(({x,z})=>[x,z].join())).size,5)
    assert.equal(spanParts({...selection,k:2,length:5}).length,25)
    const floors=spanParts({...selection,k:0,length:5})
    assert.equal(moduleFloor(floors,12,-12,-17),-16.82)
    assert.equal(moduleFloor([{...floors[0],material:undefined}],12,-12,-17),-17)
    assert.throws(()=>spanParts({...selection,k:11}))
    assert.throws(()=>spanParts({...selection,length:2}))
    assert.throws(()=>spanParts({...selection,width:6}))
    assert.throws(()=>spanParts({...selection,x:5}))
    const m=walls[0]
    assert.throws(()=>buildCost(1,'timber',m))
    assert.ok(hitModule(m,2))
    assert.deepEqual(buildCost(1,'timber',m),{timber:1})
    assert.deepEqual(buildCost(1,'alloy',m),{alloy:2})
  }
})
test('wood grades increase in strength and siege resistance cannot be bypassed by repeated small shots',()=>{
  const endurance=[]
  for(const material of Object.keys(materials)){
    const [m]=spanParts({x:0,y:0,z:0,r:0,k:1,material})
    if(material==='alloy'){
      for(let i=0;i<100;i++)assert.equal(hitModule(m,11),false)
      assert.equal(m.hp,900)
    }
    let n=0
    while(m.hp&&n<200){hitModule(m,material==='alloy'?12:Math.max(1,materials[material].armor));n++}
    assert.equal(m.hp,0)
    endurance.push(n)
  }
  assert.ok(endurance[0]<endurance[1]&&endurance[1]<endurance[2])
})

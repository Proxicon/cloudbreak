import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import './fixture.mjs'
const {caverns}=await import('../src/caverns.ts')
const {trappedAir}=await import('../src/cave-water.ts')

const air=-10000
function opening(rows,{seed=-28436,bed=(x,z)=>x<8&&z>=0&&z<4?-2:17,water=()=>.6,parts=[],inlets}={}){
  const scene=new Scene()
  const caves=caverns(scene,()=>({seed,height:bed}),water,()=>parts,true,undefined,inlets)
  caves.restore(rows)
  function falls(){
    const strips=[]
    for(const mesh of scene.children){
      if(!mesh.visible||mesh.name!=='Flooded passages')continue
      const {index,drawRange,attributes:{position:p,uv},userData}=mesh.geometry
      const ids=new Set()
      for(let i=0;i<drawRange.count;i++){
        const j=index.getX(i)
        if(Math.abs(uv.getY(j)+8191.5)<=.5)ids.add(j)
      }
      const points=[...ids].sort((a,b)=>a-b).map(i=>[p.getX(i),p.getY(i),p.getZ(i)])
      assert.ok(points.flat().every(Number.isFinite))
      assert.equal(points.length,userData.fallSheets*24)
      while(points.length)strips.push(points.splice(0,24))
    }
    return strips
  }
  return {falls,caves}
}

test('a real sea edge reaches the first landing even before the first wet packet',()=>{
  const rows=[[1,0,0,air],[1,-1,0,air],[1,-2,0,air],[1,-3,0,air]]
  const {falls,caves}=opening(rows)
  assert.equal(falls().length,1)
  assert.ok(Math.abs(falls()[0].at(-1)[1]+12.13)<.001)
  caves.levels(rows,[3,-9]);caves.stream(4,0)
  caves.seaLips(4,0,(x,z)=>.6+z*.1)
  const [sheet]=falls()
  assert.ok(Math.abs(sheet[1][1]-.8)<.001,'midpoint follows the rendered swell')
  assert.ok(Math.abs(sheet.at(-1)[1]+9.13)<.001)
  caves.levels(rows,[3,.6,2,.6,1,.6,0,.6]);caves.stream(4,0)
  assert.equal(falls().length,0,'no remaining air gap')
})

test('a dry shore, trapped interface, solid ledge and closed hatch cannot feed a phantom drop',()=>{
  const rows=[[1,0,0,air],[1,-1,0,air],[1,-2,0,air],[1,-3,0,-10]]
  assert.equal(opening(rows,{water:()=>air}).falls().length,0)
  assert.equal(opening(rows,{bed:()=>12}).falls().length,0)
  assert.equal(opening(rows,{bed:x=>x<4?-2:17}).falls().length,0,'a buried shaft is not an ocean inlet')
  assert.equal(opening(rows,{water:x=>x<4?.6:air}).falls().length,0,'the intake itself is dry')
  assert.equal(opening([rows[0],[1,-1,0,trappedAir],...rows.slice(2)]).falls().length,0)
  assert.equal(opening(rows,{parts:[{hp:1,k:0,r:0,x:6,y:0,z:2,open:false}]}).falls().length,0)
  const [ledge]=opening([rows[0],rows[1],rows[3]]).falls()
  assert.ok(ledge.every(p=>p[1]>-4.14))
})

test('an existing spill respects a closed panel even before pressure changes',()=>{
  const parts=[],rows=[[1,0,0,air],[1,-1,0,air],[1,-2,0,-7]]
  const {falls,caves}=opening(rows,{parts})
  assert.equal(falls().length,1)
  parts.push({hp:1,k:0,r:0,x:6,y:0,z:2,open:false})
  caves.panelsChanged();caves.stream(0,0)
  assert.equal(falls().length,0)
  parts.pop()
  caves.panelsChanged();caves.stream(0,0)
  assert.equal(falls().length,1)
})

test('unequal adjacent cave drops share every flight sample across the 64 m patch seam',()=>{
  const rows=[]
  for(const z of [15,16]){
    rows.push([0,0,z,z===15?1:3.9],[1,0,z,air],[1,-1,z,air],[1,-2,z,z===15?-4.1:-7.8],
      [2,-2,z,-7.9])
  }
  for(const order of [rows,rows.toReversed()]){
    const sheets=opening(order,{seed:1,water:()=>air,bed:()=>20}).falls()
    assert.equal(sheets.length,2)
    const seam=strip=>strip.filter(p=>p[2]===64)
    const path=seam(sheets[0])
    assert.equal(path.length,8)
    assert.deepEqual(path,seam(sheets[1]))
    const [x,y]=path.at(-1)
    assert.ok(x>4)
    const front=(-4.1-7.8)/2,back=(-4.1-7.8-7.9*2)/4
    assert.ok(Math.abs(y-(front+(back-front)*(x-4)/4-.13))<.001,'toe meets the sloped receiver')
  }
})

test('a deep river inlet uses the exterior head and leaves a roofed tunnel alone',()=>{
  const inlets={start(){},join(){return false},finish(){},riverLip(){return true}}
  const rows=[[1,-1,0,air],[1,-2,0,air],[1,-3,0,-10]]
  const opts={seed:1,inlets}
  assert.equal(opening(rows.slice(1),opts).falls().length,0)
  const sheets=opening(rows,opts).falls()
  assert.equal(sheets.length,1)
  assert.ok(Math.abs(sheets[0][0][1]-.6)<.001)
  const {caves,falls}=opening(rows.map(([x,y,z])=>[x,y,z,air]),opts)
  inlets.dryLip(4,0)
  caves.stream(0,0)
  assert.equal(falls().length,1,'the dry cut registers the rim before the first pressure packet')
})

test('two lips bending into a shared open cell have a single rounded trajectory',()=>{
  const rows=[[0,0,1,3],[1,0,0,3],[1,0,1,air],[1,-1,1,air],[1,-2,1,-7]]
  const [left,right]=opening(rows,{seed:1,bed:()=>20,water:()=>air}).falls()
  const diagonal=strip=>strip.filter(([x,,z])=>x===z)
  assert.equal(diagonal(left).length,8)
  assert.deepEqual(diagonal(left),diagonal(right))
  assert.ok(diagonal(left).at(-1)[0]>5)
})

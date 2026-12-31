import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const {TerrainData,track}=await import('../src/terrain-data.ts')
const {caverns,distantFlood}=await import('../src/caverns.ts')


const {direction,patch}=await import('../src/globe-patch.ts')
const {network}=await import('../src/cave-water.ts')
const {floodRooms,habitat,moduleBlocked}=await import('../src/habitat.ts')
const {basin,cell}=await import('../src/flow.ts')
const edges=new Map()
for(let i=0;i<96;i++)for(let j=0;j<=24;j++)for(const [u,v] of [[0,j/24],[1,j/24],[j/24,0],[j/24,1]]){
 const key=direction(i,u,v).map(k=>k.toFixed(7)).join(',')
 edges.set(key,(edges.get(key)||0)+1)
}
assert.ok([...edges.values()].every(n=>n>=2))
const terrain=new TerrainData(2841,new Float32Array(289*265))
for(let i=0;i<96;i++){
 const a=patch(terrain,i,24),b=patch(terrain,i,96)
 for(let j=0;j<=24;j++)for(const [u,v] of [[0,j],[24,j],[j,0],[j,24]]){
   const lo=3*(u+v*25),hi=12*(u+v*97)
   for(let k=0;k<3;k++)assert.equal(a.positions[lo+k],b.positions[hi+k])
 }
}
console.log('96 roots, 6 faces and shared edge samples passed')
const parts=[0,2,1,1,1,6].map((k,i)=>({k,r:Math.max(0,i-2),x:0,y:0,z:0,hp:100,open:false,fill:0}))
const scene=new T.Scene(),hab=habitat(scene),at=new T.Vector3(3,1,0)
hab.restore(parts)
const pass=()=>hab.use(at,()=>{})
const hit=x=>moduleBlocked(parts,x,1,0,.35,1.7)
assert.ok(hit(4.35)&&hit(7.65))
assert.ok(pass()&&!hit(4.35)&&hit(7.65))
at.x=6;assert.ok(pass()&&hit(4.35)&&hit(7.65))
for(let i=0;i<3;i++)hab.flow(()=>10)
const remote=structuredClone(hab.save())
assert.equal(hab.waterLevel(6,1,0,-10000),3)
for(let i=0;i<3;i++)floodRooms(remote,()=>10)
assert.equal(remote.at(-1).leaf,1)
assert.equal(remote.at(-1).fill,6)
hab.restore(structuredClone(hab.save()))
for(let i=0;i<3;i++)hab.flow(()=>10)
assert.equal(hab.save().at(-1).leaf,1)
assert.ok(hab.blocked(4.35,1,0,.4,1.7)&&!hab.blocked(7.65,1,0,.4,1.7))
assert.equal(hab.save()[0].fill,0)
console.log('two-leaf interlock, save during cycle, dry interior passed')
const pool=basin(()=>0)
pool.restore({version:1,ticks:0,cells:[cell(8,0),2],sources:[]})
const source=()=>pool.wet.get(cell(8,0))
// This scenario starts with an empty closed airlock. The previous one
// left an open outer leaf and a full chamber, which is a separate store.
Object.assign(parts.at(-1),{hp:0,leaf:0,cycle:0,fill:0})
for(let i=0;i<12;i++)floodRooms(parts,source,undefined,(x,y,z,q)=>pool.exchange(8,0,q))
assert.ok(Math.abs(parts[0].fill*144+16*source()-32)<1e-6&&Math.abs(source()-.2)<1e-6)
parts.at(-1).hp=100
for(let i=0;i<15;i++)floodRooms(parts,source,undefined,(x,y,z,q)=>pool.exchange(8,0,q))
assert.ok(!parts[0].fill&&Math.abs(source()-2)<1e-6)
const list=[[0,-1,0,-10000]],g=network(list,{height:()=>0},[])
for(let i=0;i<10;i++)g.tick(source,(x,z,q)=>pool.exchange(8,0,q))
assert.ok(Math.abs(Math.max(0,4+list[0][3])*16+source()*16-32)<1e-6)
console.log('finite surface, room, pump and cave volume conserved')

const full=network([[0,-2,0,1],[0,-1,0,1]],{height:()=>0},[])
let returned=0
full.tick(()=>1,(x,z,q)=>{returned-=q;return q})
assert.equal(full.transfer(2,-6,2,-12),-12)
assert.equal(returned,12)
const closed=network([[0,-2,0,1]],{height:()=>0},[])
assert.equal(closed.transfer(2,-6,2,-12),0)
console.log('remote cycle, saturated outlet and sealed pressure pocket passed')

const {frontier}=await import('../src/frontier.ts')
const ridge=frontier(),tile=new T.Group()
const ridgeData=new TerrainData(-11,new Float32Array())
ridgeData.height=ridgeData.raw=()=>10
ridge.populate(tile,160,170,true,ridgeData,new Set())
const rock=tile.getObjectByName('Mineral ridge').userData.positions[0]
assert.ok(ridge.obstructs(rock.x,10,rock.z,1,2))
assert.ok(!ridge.obstructs(rock.x,250,rock.z,1,2))
ridge.unload('160,170')
assert.ok(!ridge.obstructs(rock.x,10,rock.z,1,2))
ridge.populate(new T.Group(),160,170,true,ridgeData,new Set(),(x,z)=>x===rock.x&&z===rock.z)
assert.ok(!ridge.obstructs(rock.x,10,rock.z,1,2))
ridge.dispose()
console.log('ridge footprint, vertical clearance and unload passed')

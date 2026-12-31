import {stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const src=stripTypeScriptTypes(readFileSync('src/flow.ts','utf8'))
const {basin,cell}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
let opened=false
// A river flows between identical blasted bowls. A third edit opens the east bank.
const bed=(x,z)=>{
 if(x===0&&Math.abs(z)<=32)return -1
 if(opened&&Math.abs(z)<=4&&x>0&&x<=60)return -3
 const r=Math.hypot(Math.abs(x)-60,z)
 return r<25?-7+r*r*.019:6
}
const make=()=>basin(bed,(x,z)=>x===0&&Math.abs(z)<=32)
const original=make()
for(const x of [-60,60])original.breach(x,0,28)
original.breach(0,0,28)
for(let tick=0;tick<30;tick++)original.step()
assert(!original.wet.has(cell(60,0))&&!original.wet.has(cell(-60,0)))
opened=true
original.breach(30,0,36)
for(let tick=0;tick<11;tick++)original.step()
const restored=make()
restored.restore(structuredClone(original.snapshot()))
for(let tick=0;tick<480;tick++){original.step();restored.step()}
assert.deepEqual(restored.snapshot(),original.snapshot())
assert(!restored.wet.has(cell(-60,0)))
assert(restored.wet.get(cell(60,0))>0)
console.log('Connected bowl depth',restored.wet.get(cell(60,0)),'isolated bowl dry, mid-flood checkpoint replay exact PASS')


// Ocean-fed test using the stock source boundary. The three identical
// floors differ only at the sill. Confirm discharge, cooldown and replay.
function inlet(width){
 let aperture=width
 const floor=(x,z)=>{
   if(Math.abs(x)>24||z<3552||z>3752)return 16
   if(z===3648&&Math.abs(x)>aperture)return 12
   return -60
 }
 const b=basin(floor)
 b.breach(0,3656,110)
 const clone=()=>{const c=basin(floor);c.restore(structuredClone(b.snapshot()));return c}
 return {b,clone,shut(){aperture=-1;b.breach(0,3648,32)}}
}
const open=inlet(24),slot=inlet(0),sealed=inlet(-1)
for(const test of [open,slot,sealed]){
 test.b.step()
 assert(test.b.snapshot().inflow>0)
 for(let i=1;i<39;i++)test.b.step()
}
function volume(b){
 let sum=0
 for(const [k,d] of b.wet)if(k<cell(-100,3648))sum+=16*d
 return sum
}
const amounts=[open,slot,sealed].map(t=>volume(t.b))
assert(amounts[0]>amounts[1]&&amounts[1]>0&&amounts[2]===0)
const saved=open.clone()
for(let i=0;i<10;i++){open.b.step();saved.step()}
assert.deepEqual(open.b.snapshot(),saved.snapshot())
slot.shut()
for(let i=0;i<30;i++)slot.b.step()
// Water already on the sill when raised can drain to either side.
const residual=()=>[...slot.b.wet].reduce((v,[k,d])=>v+(Math.abs(k-cell(0,3648))<=6?d*16:0),0)
const stopped=volume(slot.b),onSill=residual()
for(let i=0;i<80;i++)slot.b.step()
console.log({stopped,onSill,now:volume(slot.b),remaining:residual()})
assert(volume(slot.b)+residual()<=stopped+onSill+1e-6)
console.log('Coastal retained volumes, wide, slot and sealed in m3',amounts,'closure and restart PASS')

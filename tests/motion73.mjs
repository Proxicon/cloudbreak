// Use the game code, including its generated terrain and real scene graph.
import './replay.mjs'
import assert from 'node:assert/strict'
import * as T from 'three'
const {sweep,afloat,trail}=await import('./qa-swell.mjs')
const {riverX}=await import('./qa-terrain-data.mjs')
const q=globalThis.cloudbreakQA,t=q.trip,o=q.ocean
const tap=k=>t.key(k),sea=k=>o.action(k,'explore',0)
const fly=(n,dt,...keys)=>{const k=new Set(keys);while(n--)t.step(dt,k)}
q.reset(2841)
t.board()
Object.assign(t.state,{flight:'cruise',view:0,yaw:0,dock:-1,velocity:185})
t.ship.y=1520
fly(15,.04,'Space')
assert(t.ship.y>1550&&t.state.velocity===185&&t.state.flight==='cruise'&&!t.menu)
for(const k of ['KeyM','Escape','Digit1']){
 tap('KeyT');assert.equal(t.menu,'space');const at=t.ship.clone()
 tap(k);assert(!t.menu&&at.equals(t.ship)&&t.state.velocity===185&&t.state.flight==='cruise')
}
tap('KeyT')
q.restore(structuredClone(q.snapshot()))
assert.equal(t.menu,'space');tap('Escape')
for(const dt of [1/60,.08]){
 Object.assign(t.state,{yaw:Math.PI-.01,view:-Math.PI+.01})
 fly(1,dt);assert(t.bank>0)
 fly(35,dt,'KeyA');assert(t.bank>.32)
 fly(35,dt,'KeyD');assert(t.bank<-.32)
 for(let n=0;n<34;n++){t.look(-.05,0);fly(1,dt)}
 assert(t.bank>.16)
 for(let n=0;n<34;n++){t.look(.05,0);fly(1,dt)}
 assert(t.bank<-.16)
 fly(60,dt);assert(Math.abs(t.bank)<.002)
}
fly(15,.04,'KeyQ')
assert(t.ship.y<1550&&t.ship.y>1500&&!t.menu&&t.state.velocity===185)
tap('KeyF')
const yaw=t.state.yaw
fly(12,.04,'KeyD');assert.equal(t.state.yaw,yaw);assert(t.bank<0&&t.bank>=-.16)
console.log('North wrap, low fps, reversals, hover, legacy open chart and unbroken cruise PASS')
t.state.sea.craft[0].place=-1
Object.assign(t.state.carrier,{slot:0,stowed:true})
tap('KeyT');t.key('Digit7',true);assert(t.warping)
fly(17,.04);assert(!t.warping&&t.planet===6)
q.restore(structuredClone(q.snapshot()))
assert.equal(t.ship.y,18600);assert.equal(t.planet,6)
assert(t.state.carrier.stowed&&t.state.sea.craft[0].place===-1&&!t.bank)
console.log('Animated arrival and immediate reload in orbit + heavy cargo PASS')
tap('KeyT');t.key('Digit2',true);t.key('KeyL');fly(17,.04)
assert.equal(t.planet,1);assert(t.descending&&t.ship.y<18600)
console.log('Queued landing on arrival PASS')
q.reset(2841)
const boat=t.state.sea.craft[0]
q.relocateFortress(riverX(650)+98,620,0);q.park()
q.jumpTo(...q.deckPoint(-41,16,31).toArray())
sea('KeyH');assert(o.transfer)
for(let i=0;i<10;i++)o.step(.04,new Set())
sea('KeyX');o.render(.04,true,false,false)
assert(!o.transfer&&boat.place===-2&&t.state.sea.pilot===-1)
console.log('Cancelled hoist restores cradle PASS')
for(const [i,x,z] of [[0,7,18],[1,7.5,14.61]]){
 const obj=o.machines[i].pose.children[0].clone()
 const s=new T.Box3().setFromObject(obj,true).getSize(new T.Vector3())
 console.log('Measured hull',i,s.toArray())
 assert(Math.abs(s.x-x)<.03&&Math.abs(s.z-z)<.03)
}
const p=new T.Vector3(),g=new T.Group()
assert(!sweep(0,p,0,0,0,Math.PI,(x,z)=>Math.abs(x+9)>.45||Math.abs(z)>.95))
assert(!sweep(1,p,0,0,20,0,(x,z)=>Math.abs(z-9)>.8))
let peak=[0,0,0]
for(let i=0;i<120;i++){
 afloat(g,p,0,0,6,i*.04,.04,0,false)
 peak=peak.map((v,j)=>Math.max(v,Math.abs([g.position.y,g.rotation.x,g.rotation.z][j])))
}
assert(peak.every(n=>n>.005))
afloat(g,p,0,0,6,5,.04,0,true);assert.equal(Math.abs(g.position.y)+Math.abs(g.rotation.x)+Math.abs(g.rotation.z),0)
const wake=trail(new T.Scene(),()=>0,()=>-23)
for(let i=0;i<200;i++){
 p.set(Math.cos(i*.04)*27,0,Math.sin(i*.04)*27)
 wake.step(6,0,p,i*.04,28,i*.05,.05,false)
}
assert(wake.foam.count>64&&wake.foam.count<=432)
wake.step(6,0,p,0,0,13,.05,false);assert.equal(wake.foam.count,0)
p.x+=5;wake.step(6,0,p,0,28,14,.05,false);assert(wake.foam.count)
wake.step(0,0,p,0,0,14,.05,false);assert.equal(wake.foam.count,0)
console.log('Swept outlines, heave/pitch/roll, bounded foam, decay and transfer PASS',peak)
q.reset(2841);t.board();t.ship.y=1650;t.state.flight='hover';tap('KeyT');tap('Digit7')
const x=83,z=472,b=q.sample(x,z)
const sub=t.state.sea.craft[1]
console.log('arch floor',b,'approach',q.sample(x,z+23))
Object.assign(sub,{x,z:z+23,y:b+6,place:6,yaw:0})
sea('Tab');sea('Digit2')
const step=(n,...keys)=>{const down=new Set(keys);while(n--){o.step(.04,down);o.render(.04,true,false,true)}}
step(1);assert.equal(t.state.sea.pilot,1)
step(78,'KeyW')
console.log('arch exit',q.state().at)
assert(sub.z<z-17)
console.log('Under-arch crossing PASS')

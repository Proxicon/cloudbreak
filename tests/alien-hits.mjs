if (!process.env.USE_COMPILED_QA) await import('./frontier.mjs');
import assert from 'node:assert/strict';
import * as T from 'three';
const { guardians } = await import('./qa-guardians.mjs');
for (let k=1;k<=5;k++) {
  const scene=new T.Scene(), wild=guardians(scene,()=>0,()=>{});
  const p=new T.Vector3(), ship=new T.Vector3(200,0,0), damage={};
  const step=()=>wild.step(.03,-100-k,p,ship,true,false,false,[new T.Group()],false,damage);
  step();
  const bodies=scene.children.filter(a=>a.name && a.visible);
  assert.equal(bodies.length,3);
  for(const a of bodies) {
    const center=a.children[1].getWorldPosition(new T.Vector3());
    const origin=center.clone().add(new T.Vector3(0,0,7));
    const dir=new T.Vector3(0,0,-1);
    assert(!wild.strike(origin,dir,1,damage));
    assert(!wild.strike(origin,new T.Vector3(0,1,0),900,damage));
    assert.equal(wild.strike(origin,dir,900,damage).gone,false);
    assert(a.visible);
    assert(wild.strike(origin,dir,900,damage).gone);
    step();
    assert(!a.visible);
  }
  p.x=150;step();p.x=0;step();
  for(let i=0;i<180;i++)step();
  assert(!wild.held && bodies.every(a=>!a.visible));
  assert.equal(wild.status,'Area clear!');
  console.log('Two hits, occlusion, miss, cleared zone',k,'PASS');
}
